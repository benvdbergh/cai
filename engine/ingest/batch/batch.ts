// Applied ingest batches (FEAT-026; 01 · Items, batches and undo).
// One batch is one Git commit of file moves and front matter. The trailer is `CAI-Batch: <id>`.
// Records live in `.state/ingest-batches.json`. Items stay derived. There is no batch table.
// Revert undoes that commit and updates the record. It does not run the ingest pipeline.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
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

const GIT_ENV = {
  ...process.env,
  GIT_LITERAL_PATHSPECS: "1",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_TERMINAL_PROMPT: "0",
  LC_ALL: "C",
};

function git(repo: string, args: string[]): string {
  try {
    return execFileSync("git", ["-C", repo, "-c", "core.quotepath=false", "-c", "commit.gpgsign=false", ...args], {
      encoding: "utf8",
      env: GIT_ENV,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (e) {
    const stderr = (e as { stderr?: string }).stderr ?? "";
    const text = stderr.trim();
    throw new GitFailure(text === "" ? "Git failed." : text);
  }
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

function assertWorkspaceRepo(workspaceDir: string): string {
  const asked = resolve(workspaceDir);
  if (isPlatformRepo(asked)) throw new IngestBatchError("conflict", "The CAI platform repository is not a workspace.");
  let top: string;
  try {
    top = git(asked, ["rev-parse", "--show-toplevel"]);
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
  return {
    id: row.id,
    files: row.files as string[],
    commit: row.commit === null ? null : (row.commit as string),
    createdAt: row.createdAt,
    ...(typeof row.revertedAt === "string" ? { revertedAt: row.revertedAt } : {}),
  };
}

/** Read `.state/ingest-batches.json` when it exists. No file returns an empty list. */
export function listIngestBatches(workspaceDir: string): IngestBatchRecord[] {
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
  const slash = file.replaceAll("\\", "/").replace(/^\.\//, "");
  if (slash === "" || slash.startsWith("/") || /^[A-Za-z]:/.test(slash) || slash.split("/").includes("..")) {
    throw new IngestBatchError("bad-param", `The file path "${file}" must stay inside the workspace.`);
  }
  if (slash === ".state" || slash.startsWith(".state/")) {
    throw new IngestBatchError("bad-param", "A batch does not commit files under .state.");
  }
  return slash;
}

function checkId(id: string): void {
  if (id.trim() === "" || id.includes("\n") || id.includes("\r")) {
    throw new IngestBatchError("bad-param", "A batch id must be a single non-empty line.");
  }
}

function headCommit(repo: string): string | undefined {
  try {
    return git(repo, ["rev-parse", "HEAD"]);
  } catch {
    return undefined;
  }
}

function unstage(repo: string, files: string[]): void {
  try {
    git(repo, ["restore", "--staged", "--", ...files]);
  } catch {
    try {
      git(repo, ["reset", "-q", "--", ...files]);
    } catch {
      // The commit did not run. The index may still hold the staged paths.
    }
  }
}

function resetTo(repo: string, before: string | undefined, mode: "mixed" | "hard"): void {
  const head = headCommit(repo);
  if (head === undefined || head === before) return;
  if (before === undefined) git(repo, ["update-ref", "-d", "HEAD"]);
  else git(repo, ["reset", `--${mode}`, before]);
}

/** A missing path is staged only when Git already tracks it. An untracked move has no old path. */
function pathsToStage(repo: string, files: string[]): string[] {
  const present: string[] = [];
  for (const file of files) {
    if (existsSync(join(repo, ...file.split("/")))) {
      present.push(file);
      continue;
    }
    try {
      if (git(repo, ["ls-files", "--", file]) !== "") present.push(file);
    } catch {
      // The path is not in the index. The commit records the path that remains.
    }
  }
  return present;
}

function commitBatch(repo: string, id: string, files: string[]): string {
  const staged = git(repo, ["diff", "--cached", "--name-only"]);
  if (staged !== "") throw new IngestBatchError("conflict", "The index has staged changes. The batch changes nothing.");
  const before = headCommit(repo);
  const messageFile = join(tmpdir(), `cai-batch-${randomBytes(4).toString("hex")}.txt`);
  const present = pathsToStage(repo, files);
  let committed = false;
  try {
    writeFileSync(messageFile, `Record ingest batch ${id}.\n\nCAI-Batch: ${id}\n`);
    if (present.length === 0) throw new IngestBatchError("bad-param", "The batch has no file changes to commit.");
    git(repo, ["add", "-A", "--", ...present]);
    const added = git(repo, ["diff", "--cached", "--name-only", "--", ...present]);
    if (added === "") throw new IngestBatchError("bad-param", "The batch has no file changes to commit.");
    git(repo, ["commit", "-F", messageFile, "--", ...present]);
    committed = true;
    const sha = headCommit(repo);
    if (!sha) throw new IngestBatchError("bad-param", "The batch commit failed. The batch file was not written.");
    return sha;
  } catch (e) {
    if (committed) resetTo(repo, before, "mixed");
    else unstage(repo, present);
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
    files: files.map((file) => file.replaceAll("\\", "/")),
    commit: null,
    createdAt: now.toISOString(),
  };
  writeBatches(root, [...batches, record]);
  return record;
}

/** Commit the given paths and append one batch record. */
export function recordIngestBatch(workspaceDir: string, input: { id: string; files: string[] }, now = new Date()): IngestBatchRecord & { commit: string } {
  checkId(input.id);
  if (!Array.isArray(input.files) || input.files.length === 0) {
    throw new IngestBatchError("bad-param", "A batch needs at least one file.");
  }
  const files: string[] = [];
  for (const file of input.files) {
    const path = normalizeFile(file);
    if (!files.includes(path)) files.push(path);
  }
  const repo = assertWorkspaceRepo(workspaceDir);
  const batches = listIngestBatches(repo);
  if (batches.some((batch) => batch.id === input.id)) {
    throw new IngestBatchError("conflict", `Batch ${input.id} already exists.`);
  }
  const parent = headCommit(repo);
  const commit = commitBatch(repo, input.id, files);
  const record = { id: input.id, files, commit, createdAt: now.toISOString() };
  try {
    writeBatches(repo, [...batches, record]);
  } catch (e) {
    resetTo(repo, parent, "mixed");
    throw e;
  }
  return record;
}

function sharesFile(left: string[], right: string[]): string | undefined {
  const known = new Set(left);
  return right.find((file) => known.has(file));
}

function vaultDirty(repo: string): boolean {
  const out = git(repo, ["status", "--porcelain", "--untracked-files=all"]);
  return out.split("\n").some((line) => {
    if (line.length < 4) return false;
    const path = line.slice(3).trim().replaceAll("\\", "/").replace(/^"|"$/g, "");
    const name = path.includes(" -> ") ? (path.split(" -> ").pop() ?? path) : path;
    return name !== ".state" && !name.startsWith(".state/");
  });
}

function revertCommit(repo: string, sha: string): void {
  try {
    // Rename detection stays off. A later file with similar text is not a rename.
    git(repo, ["revert", "-X", "no-renames", "--no-edit", sha]);
  } catch {
    try {
      git(repo, ["revert", "--abort"]);
    } catch {
      // Revert did not start. The work tree stays as it was.
    }
    throw new IngestBatchError("conflict", "Git cannot revert that batch. Nothing changed.");
  }
}

/**
 * Revert one batch commit when no later record lists the same file.
 * Update that record with `revertedAt`. Do not run the ingest pipeline.
 */
export function revertIngestBatch(workspaceDir: string, id: string, now = new Date()): IngestBatchRecord {
  const repo = assertWorkspaceRepo(workspaceDir);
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
  if (vaultDirty(repo)) throw new IngestBatchError("conflict", "The workspace has uncommitted changes. Revert changes nothing.");
  const before = headCommit(repo);
  revertCommit(repo, record.commit);
  const updated: IngestBatchRecord = { ...record, revertedAt: now.toISOString() };
  const next = batches.map((batch) => (batch.id === id ? updated : batch));
  try {
    writeBatches(repo, next);
  } catch (e) {
    resetTo(repo, before, "hard");
    throw e;
  }
  return updated;
}
