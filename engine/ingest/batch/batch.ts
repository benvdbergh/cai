// Applied ingest batches (FEAT-026; 01 · Items, batches and undo).
// One batch is one Git commit of file moves and front matter. The trailer is `CAI-Batch: <id>`.
// Records live in `.state/ingest-batches.json`. Items stay derived. There is no batch table.
// Revert undoes that commit and updates the record. It does not run the ingest pipeline.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { readVaultConfig } from "../../../connectors/vault/index.ts";
import { mintId } from "../../graph/ids.ts";

export const INGEST_BATCHES_FILE = ".state/ingest-batches.json";

export interface IngestBatchRecord {
  id: string;
  files: string[];
  /** A Git commit, or null when apply stored the batch and did not commit. */
  commit: string | null;
  createdAt: string;
  revertedAt?: string;
}

export class IngestBatchError extends Error {
  readonly code: "not-found" | "conflict" | "bad-param";
  constructor(code: "not-found" | "conflict" | "bad-param", message: string) {
    super(message);
    this.name = "IngestBatchError";
    this.code = code;
  }
}

class GitFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitFailure";
  }
}

// These point Git at another repository or index. `-C repo` must decide the repository alone.
const REPO_OVERRIDES = new Set(["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]);
const GIT_TIMEOUT_MS = 120_000;

function gitEnv(): NodeJS.ProcessEnv {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !REPO_OVERRIDES.has(key.toUpperCase())));
  return { ...inherited, GIT_LITERAL_PATHSPECS: "1", GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" };
}

let noHooks: string | undefined;

/** An empty folder for `core.hooksPath`. A workspace hook such as post-commit `cai ingest run` must not call back into caid. */
function noHooksDir(): string {
  if (noHooks === undefined || !existsSync(noHooks)) noHooks = mkdtempSync(join(tmpdir(), "cai-no-hooks-"));
  return noHooks;
}

/**
 * Run Git without blocking caid's event loop (searches and reads go on while a batch commits).
 * The child gets `CAI_INGEST_BATCH=1`, so a hook that runs anyway can tell it was started by a batch.
 */
function git(repo: string, args: string[]): Promise<string> {
  const config = ["-c", "core.quotepath=false", "-c", "commit.gpgsign=false", "-c", `core.hooksPath=${noHooksDir()}`];
  return new Promise((done, fail) => {
    const child = execFile(
      "git",
      ["-C", repo, ...config, ...args],
      { encoding: "utf8", env: { ...gitEnv(), [BATCH_MARKER]: "1" }, timeout: GIT_TIMEOUT_MS, windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) return done(stdout.trimEnd()); // Only the end: `status --porcelain` lines start with a status column that may be a space.
        const text = (stderr ?? "").trim();
        fail(new GitFailure(text === "" ? "Git failed." : text));
      },
    );
    child.stdin?.end();
  });
}

/** Set in the environment of every Git process a batch starts (re-entrancy marker for hooks). */
export const BATCH_MARKER = "CAI_INGEST_BATCH";

/** One batch commit or revert at a time per repository: they read HEAD and the index, then change them. */
const repoLocks = new Map<string, Promise<unknown>>();

function exclusive<T>(repo: string, fn: () => Promise<T>): Promise<T> {
  const key = canonicalDir(repo);
  const run = (repoLocks.get(key) ?? Promise.resolve()).then(fn, fn);
  const tail = run.catch(() => undefined);
  repoLocks.set(key, tail);
  void tail.then(() => {
    if (repoLocks.get(key) === tail) repoLocks.delete(key);
  });
  return run;
}

function canonicalDir(p: string): string {
  const resolved = resolve(p);
  let full = resolved;
  try {
    // Windows CI can hand back the 8.3 temp path. realpath makes both sides the long path.
    full = realpathSync.native(resolved);
  } catch {
    // A missing path keeps the resolved form.
  }
  const text = full.replaceAll("\\", "/").replace(/\/$/, "");
  return process.platform === "win32" ? text.toLowerCase() : text;
}

function sameDir(a: string, b: string): boolean {
  return canonicalDir(a) === canonicalDir(b);
}

/** The engine repository holds these two files. A workspace does not. */
function isPlatformRepo(repo: string): boolean {
  return existsSync(join(repo, "blueprint", "00-product-core.md")) && existsSync(join(repo, "engine", "caid", "service.ts"));
}

async function assertWorkspaceRepo(workspaceDir: string): Promise<string> {
  const asked = resolve(workspaceDir);
  if (isPlatformRepo(asked)) throw new IngestBatchError("conflict", "The CAI platform repository is not a workspace.");
  let top: string;
  try {
    top = await git(asked, ["rev-parse", "--show-toplevel"]);
  } catch {
    throw new IngestBatchError("bad-param", "The workspace is not a Git repository.");
  }
  const root = resolve(top);
  if (!sameDir(root, asked)) throw new IngestBatchError("bad-param", "The workspace path must be the Git repository root.");
  if (isPlatformRepo(root)) throw new IngestBatchError("conflict", "The CAI platform repository is not a workspace.");
  return root;
}

function batchPath(repo: string): string {
  return join(repo, ...INGEST_BATCHES_FILE.split("/"));
}

function parseRecord(value: unknown, index: number): IngestBatchRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new IngestBatchError("conflict", `Batch record ${index} is not an object.`);
  }
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || row.id === "") throw new IngestBatchError("conflict", `Batch record ${index} has no id.`);
  if (!Array.isArray(row.files) || row.files.some((file) => typeof file !== "string" || file === "")) {
    throw new IngestBatchError("conflict", `Batch record ${index} has no file list.`);
  }
  if (row.commit !== null && (typeof row.commit !== "string" || row.commit === "")) {
    throw new IngestBatchError("conflict", `Batch record ${index} has no commit.`);
  }
  if (typeof row.createdAt !== "string" || row.createdAt === "") throw new IngestBatchError("conflict", `Batch record ${index} has no createdAt.`);
  if (row.revertedAt !== undefined && typeof row.revertedAt !== "string") {
    throw new IngestBatchError("conflict", `Batch record ${index} has a bad revertedAt.`);
  }
  let files: string[];
  try {
    files = (row.files as string[]).map(normalizeFile);
  } catch (e) {
    throw new IngestBatchError("conflict", `Batch record ${index}: ${(e as Error).message}`);
  }
  return {
    id: row.id,
    files,
    commit: row.commit === null ? null : (row.commit as string),
    createdAt: row.createdAt,
    ...(typeof row.revertedAt === "string" ? { revertedAt: row.revertedAt } : {}),
  };
}

/** Read `.state/ingest-batches.json` when it exists. No file returns an empty list. */
export function listIngestBatches(workspaceDir: string): IngestBatchRecord[] {
  if (isPlatformRepo(resolve(workspaceDir))) throw new IngestBatchError("conflict", "The CAI platform repository is not a workspace.");
  const file = batchPath(resolve(workspaceDir));
  if (!existsSync(file)) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new IngestBatchError("conflict", "The batch file is not valid JSON.");
  }
  if (!Array.isArray(parsed)) throw new IngestBatchError("conflict", "The batch file is not an array.");
  return parsed.map((row, index) => parseRecord(row, index));
}

function writeBatches(repo: string, batches: IngestBatchRecord[]): void {
  const file = batchPath(repo);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(batches, null, 2)}\n`);
  renameSync(tmp, file);
}

function normalizeFile(file: string): string {
  const slash = file.replaceAll("\\", "/");
  const parts = slash.split("/").filter((part) => part !== "" && part !== ".");
  if (parts.length === 0 || slash.startsWith("/") || /^[A-Za-z]:/.test(slash) || parts.includes("..")) {
    throw new IngestBatchError("bad-param", `The file path "${file}" must stay inside the workspace.`);
  }
  if (parts[0] === ".state") {
    throw new IngestBatchError("bad-param", "A batch does not commit files under .state.");
  }
  return parts.join("/");
}

function checkId(id: string): void {
  if (id.trim() === "" || id.includes("\n") || id.includes("\r")) {
    throw new IngestBatchError("bad-param", "A batch id must be a single non-empty line.");
  }
}

async function headCommit(repo: string): Promise<string | undefined> {
  try {
    return await git(repo, ["rev-parse", "HEAD"]);
  } catch {
    return undefined;
  }
}

async function unstage(repo: string, files: string[]): Promise<void> {
  try {
    await git(repo, ["restore", "--staged", "--", ...files]);
  } catch {
    try {
      await git(repo, ["reset", "-q", "--", ...files]);
    } catch {
      // The commit did not run. The index may still hold the staged paths.
    }
  }
}

async function resetTo(repo: string, before: string | undefined): Promise<void> {
  const head = await headCommit(repo);
  if (head === undefined || head === before) return;
  if (before === undefined) await git(repo, ["update-ref", "-d", "HEAD"]);
  else await git(repo, ["reset", "--mixed", before]);
}

/** A missing path is staged only when Git already tracks it. An untracked move has no old path. */
async function pathsToStage(repo: string, files: string[]): Promise<string[]> {
  const present: string[] = [];
  for (const file of files) {
    if (existsSync(join(repo, ...file.split("/")))) {
      present.push(file);
      continue;
    }
    try {
      if ((await git(repo, ["ls-files", "--", file])) !== "") present.push(file);
    } catch {
      // The path is not in the index. The commit records the path that remains.
    }
  }
  return present;
}

async function commitBatch(repo: string, id: string, files: string[]): Promise<string> {
  const staged = await git(repo, ["diff", "--cached", "--name-only"]);
  if (staged !== "") throw new IngestBatchError("conflict", "The index has staged changes. The batch changes nothing.");
  const before = await headCommit(repo);
  const messageFile = join(tmpdir(), `cai-batch-${randomBytes(4).toString("hex")}.txt`);
  const present = await pathsToStage(repo, files);
  let committed = false;
  try {
    writeFileSync(messageFile, `Record ingest batch ${id}.\n\nCAI-Batch: ${id}\n`);
    if (present.length === 0) throw new IngestBatchError("bad-param", "The batch has no file changes to commit.");
    await git(repo, ["add", "-A", "--", ...present]);
    const added = await git(repo, ["diff", "--cached", "--name-only", "--", ...present]);
    if (added === "") throw new IngestBatchError("bad-param", "The batch has no file changes to commit.");
    await git(repo, ["commit", "-F", messageFile, "--", ...present]);
    committed = true;
    const sha = await headCommit(repo);
    if (!sha) throw new IngestBatchError("bad-param", "The batch commit failed. The batch file was not written.");
    return sha;
  } catch (e) {
    if (committed) await resetTo(repo, before);
    else await unstage(repo, present);
    if (e instanceof IngestBatchError) throw e;
    throw new IngestBatchError("bad-param", "The batch commit failed. The batch file was not written.");
  } finally {
    rmSync(messageFile, { force: true });
  }
}

/**
 * Append `{ id, files, commit: null, createdAt }` to `.state/ingest-batches.json`.
 * Do not commit Git. Apply uses `recordIngestBatch`. Revert of a null commit refuses.
 */
export function appendPendingBatch(workspaceDir: string, files: readonly string[], now = new Date()): IngestBatchRecord {
  if (files.length === 0) throw new IngestBatchError("bad-param", "A batch needs at least one file.");
  const root = resolve(workspaceDir);
  const batches = listIngestBatches(root);
  const record: IngestBatchRecord = {
    id: mintId("BATCH"),
    files: [...new Set(files.map(normalizeFile))],
    commit: null,
    createdAt: now.toISOString(),
  };
  writeBatches(root, [...batches, record]);
  return record;
}

/** Commit the given paths and append one batch record. */
export async function recordIngestBatch(workspaceDir: string, input: { id: string; files: string[] }, now = new Date()): Promise<IngestBatchRecord & { commit: string }> {
  checkId(input.id);
  if (!Array.isArray(input.files) || input.files.length === 0) {
    throw new IngestBatchError("bad-param", "A batch needs at least one file.");
  }
  const files: string[] = [];
  for (const file of input.files) {
    const path = normalizeFile(file);
    if (!files.includes(path)) files.push(path);
  }
  // Take the repository's turn before any await, so batches commit in the order they were asked for.
  return exclusive(workspaceDir, async () => {
    const repo = await assertWorkspaceRepo(workspaceDir);
    const batches = listIngestBatches(repo);
    if (batches.some((batch) => batch.id === input.id)) {
      throw new IngestBatchError("conflict", `Batch ${input.id} already exists.`);
    }
    const commit = await commitBatch(repo, input.id, files);
    const record = { id: input.id, files, commit, createdAt: now.toISOString() };
    try {
      writeBatches(repo, [...batches, record]);
    } catch (e) {
      throw new IngestBatchError("conflict", `Commit ${commit} holds batch ${input.id}. The batch file was not written: ${(e as Error).message}`);
    }
    return record;
  });
}

/** A directory entry such as `vault/ops` shares every file under it. */
function sameOrUnder(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

function sharesFile(left: string[], right: string[]): string | undefined {
  return right.find((file) => left.some((other) => sameOrUnder(file, other)));
}

/** The vault folder relative to the repository. An empty string means that every path counts. */
function vaultFolder(repo: string): string {
  let root: string;
  try {
    root = readVaultConfig(repo).root;
  } catch {
    return "";
  }
  const base = canonicalDir(repo);
  const vault = canonicalDir(root);
  return vault.startsWith(`${base}/`) ? vault.slice(base.length + 1) : "";
}

/** True when a vault file, or a file of the batch, has uncommitted changes. `.state` and other workspace files do not count. */
async function vaultDirty(repo: string, files: readonly string[]): Promise<boolean> {
  const vault = vaultFolder(repo);
  const out = await git(repo, ["status", "--porcelain", "--untracked-files=all"]);
  return out.split("\n").some((line) => {
    if (line.length < 4) return false;
    const path = line.slice(3).trim().replaceAll("\\", "/").replace(/^"|"$/g, "");
    const name = path.includes(" -> ") ? (path.split(" -> ").pop() ?? path) : path;
    if (name === ".state" || name.startsWith(".state/")) return false;
    if (files.some((file) => sameOrUnder(name, file))) return true;
    const key = process.platform === "win32" ? name.toLowerCase() : name;
    return vault === "" || key === vault || key.startsWith(`${vault}/`);
  });
}

async function revertCommit(repo: string, sha: string, before: string | undefined, files: readonly string[]): Promise<void> {
  try {
    // Rename detection stays off. A later file with similar text is not a rename. Directory rename
    // detection is a separate switch: without it, a batch that moved every file out of a folder makes
    // Git move a later batch's new file in that folder back with it, and the revert conflicts.
    await git(repo, ["-c", "merge.directoryRenames=false", "revert", "-X", "no-renames", "--no-edit", sha]);
  } catch {
    let clean: boolean;
    try {
      await git(repo, ["revert", "--abort"]);
      clean = true;
    } catch {
      // No revert in progress also fails --abort. Then HEAD and the vault are unchanged.
      clean = (await headCommit(repo)) === before && !(await vaultDirty(repo, files));
    }
    if (!clean) throw new IngestBatchError("conflict", "Git cannot revert that batch, and git revert --abort failed. Check the workspace with git status.");
    throw new IngestBatchError("conflict", "Git cannot revert that batch. Nothing changed.");
  }
}

/**
 * Revert one batch commit when no later record lists the same file.
 * Update that record with `revertedAt`. Do not run the ingest pipeline.
 */
export async function revertIngestBatch(workspaceDir: string, id: string, now = new Date()): Promise<IngestBatchRecord> {
  return exclusive(workspaceDir, async () => {
    const repo = await assertWorkspaceRepo(workspaceDir);
    const batches = listIngestBatches(repo);
    const index = batches.findIndex((batch) => batch.id === id);
    const record = index < 0 ? undefined : batches[index];
    if (!record) throw new IngestBatchError("not-found", `Batch ${id} does not exist.`);
    if (record.revertedAt !== undefined) throw new IngestBatchError("conflict", `Batch ${id} is already reverted.`);
    if (record.commit === null) throw new IngestBatchError("conflict", `Batch ${id} has no commit. Revert changes nothing.`);
    const later = batches.slice(index + 1).find((batch) => sharesFile(batch.files, record.files));
    if (later) {
      const file = sharesFile(later.files, record.files);
      throw new IngestBatchError("conflict", `Batch ${id} shares ${file} with later batch ${later.id}.`);
    }
    if (await vaultDirty(repo, record.files)) throw new IngestBatchError("conflict", "The vault has uncommitted changes. Revert changes nothing.");
    const before = await headCommit(repo);
    await revertCommit(repo, record.commit, before, record.files);
    const updated: IngestBatchRecord = { ...record, revertedAt: now.toISOString() };
    const next = batches.map((batch) => (batch.id === id ? updated : batch));
    try {
      writeBatches(repo, next);
    } catch (e) {
      const head = (await headCommit(repo)) ?? "HEAD";
      throw new IngestBatchError(
        "conflict",
        `Commit ${head} reverts batch ${id}. The batch file was not written: ${(e as Error).message} Set revertedAt on that record by hand.`,
      );
    }
    return updated;
  });
}
