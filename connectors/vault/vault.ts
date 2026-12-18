// Vault connector: change detection (FEAT-007; 04 · Change detection, 05 · Connector catalog).
// Git first: for a vault inside a Git repository, the last indexed commit plus the working tree.
// Otherwise a content-hash scan. Both report the same change list and save their cursor only
// when the caller says the changes were handled.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { isSkipped, readVaultConfig, type VaultConfig, VaultError } from "./config.ts";
import { EngineError } from "../../engine/errors.ts";
import { posixRelative, relativeInside, toPosix } from "../../engine/paths.ts";

export type ChangeKind = "added" | "modified" | "deleted" | "renamed";

export interface VaultChange {
  kind: ChangeKind;
  /** Path relative to the vault root, with `/` separators. For a rename, the new path. */
  path: string;
  /** For a rename, the old path. */
  from?: string;
  /** SHA-256 of the file's bytes, hex; absent for a deletion. */
  content_hash?: string;
}

export type CheckMode = "git" | "hash";

export interface VaultCheck {
  mode: CheckMode;
  /** No usable cursor, or `excluded_folders` changed since the last save: every file is listed as added. */
  full: boolean;
  /** Changes sorted by path. */
  changes: VaultChange[];
  /**
   * Files the listing found but could not read (locked, permission denied), sorted by path.
   * They are not listed as changes and are not deletions: the caller keeps what it has for them
   * and does not save the cursor, so they are checked again (FEAT-013 behaviour 14).
   */
  unreadable: string[];
  /** A paths check only: listed paths that are not a regular file in the vault (missing, a folder or a symbolic link), sorted. */
  missing?: string[];
  /** Git mode: the commit the check indexed up to (HEAD), or null for a repository without commits. */
  commit: string | null;
  /** Save the cursor, so the next check reports only what changed after this one. */
  save(): Promise<void>;
}

export interface CheckOptions {
  /** `hash` forces the content-hash scan even inside a Git repository. Default `auto`. */
  mode?: "auto" | "hash";
  /** Ignore the saved cursor and list every file as added, for example after `excluded_folders` changed. */
  full?: boolean;
  /**
   * Check only these vault-relative paths (FEAT-075). As in a full check, each listed file is reported
   * as added; nothing is reported as deleted, and `save()` leaves the cursor where it was.
   */
  paths?: readonly string[];
}

/** A listed path that the change check does not read: outside the vault, or in an excluded or dot folder (FEAT-075). */
export class VaultPathError extends EngineError<"bad-path"> {
  constructor(message: string) {
    super("bad-path", message, "bad-param");
    this.name = "VaultPathError";
  }
}

export interface VaultFile {
  path: string;
  content: Buffer;
  content_hash: string;
}

const LAST_COMMIT = "last-commit";
const DIRTY_FILE = join("cache", "vault-dirty.json");
const SCAN_FILE = join("cache", "vault-scan.json");
/** Excluded folders at the last saved check, so a later change can force a full check (FEAT-007 open question). */
const EXCLUDED_FILE = join("cache", "vault-excluded.json");

function sha256(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function stateDir(config: VaultConfig): string {
  return join(config.workspace, ".state");
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

async function writeAtomic(file: string, text: string): Promise<void> {
  await mkdir(resolve(file, ".."), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, text);
  await rename(tmp, file);
}

function toFs(config: VaultConfig, path: string): string {
  return join(config.root, ...path.split("/"));
}

/** Reads a regular file under the vault; null when it is missing, a symlink, or not a regular file. */
/** True when the path is a regular file that exists, readable or not. */
async function isRegular(config: VaultConfig, path: string): Promise<boolean> {
  try {
    return (await lstat(toFs(config, path))).isFile();
  } catch {
    return false;
  }
}

async function readRegular(config: VaultConfig, path: string): Promise<Buffer | null> {
  const file = toFs(config, path);
  try {
    if (!(await lstat(file)).isFile()) return null;
    return await readFile(file);
  } catch {
    return null;
  }
}

/** True when `target` is the root itself or sits outside it. A name like `..hidden` is inside. */
function outside(root: string, target: string): boolean {
  const rel = relativeInside(root, target);
  return rel === undefined || rel === "";
}

/**
 * Fetch one vault file and its content hash (AC-007.12).
 * A lexical `..` is refused, and so is a symlink — including a directory symlink along the path —
 * whose real path leaves the vault. A symlink that stays inside is read.
 */
export async function readVaultFile(workspaceDir: string, path: string): Promise<VaultFile> {
  const config = readVaultConfig(workspaceDir);
  if (toPosix(path).split("/").includes("..")) {
    throw new VaultError(`${path} is not a file inside the vault.`);
  }
  const file = resolve(config.root, path);
  if (outside(config.root, file)) throw new VaultError(`${path} is not a file inside the vault.`);
  let realRoot: string;
  let realFile: string;
  try {
    realRoot = await realpath(config.root);
    realFile = await realpath(file);
  } catch {
    throw new VaultError(`${path} is not a file in the vault.`);
  }
  if (outside(realRoot, realFile)) throw new VaultError(`${path} is not a file inside the vault.`);
  try {
    if (!(await lstat(realFile)).isFile()) throw new VaultError(`${path} is not a file in the vault.`);
  } catch (e) {
    if (e instanceof VaultError) throw e;
    throw new VaultError(`${path} is not a file in the vault.`);
  }
  const content = await readFile(realFile);
  const vaultPath = posixRelative(config.root, file);
  return { path: vaultPath, content, content_hash: sha256(content) };
}

function sameExcluded(a: readonly string[], b: readonly string[]): boolean {
  const norm = (xs: readonly string[]) => [...new Set(xs)].sort().join("\0");
  return norm(a) === norm(b);
}

/** No saved list, or a different list than the one this check would record. */
async function excludedFoldersChanged(config: VaultConfig): Promise<boolean> {
  const saved = await readJson<{ excluded?: unknown }>(join(stateDir(config), EXCLUDED_FILE));
  if (!saved || !Array.isArray(saved.excluded) || saved.excluded.some((f) => typeof f !== "string")) return true;
  return !sameExcluded(saved.excluded, config.excluded);
}

// ---------- change list helpers ----------

interface Side {
  path: string;
  /** Comparison key: a Git blob ID in git mode, a SHA-256 in hash mode. */
  key: string;
}

/** Pair deletions and additions into renames: first the hints (new path → old path), then unique equal keys. */
function pairRenames(deleted: Side[], added: Side[], hints: Map<string, string> = new Map()): { renames: [Side, Side][]; deleted: Side[]; added: Side[] } {
  const renames: [Side, Side][] = [];
  const gone = new Map(deleted.map((d) => [d.path, d]));
  const left: Side[] = [];
  for (const a of added) {
    const old = hints.get(a.path);
    const d = old === undefined ? undefined : gone.get(old);
    if (d) {
      renames.push([d, a]);
      gone.delete(d.path);
    } else left.push(a);
  }
  const count = (sides: Iterable<Side>) => {
    const m = new Map<string, Side[]>();
    for (const s of sides) m.set(s.key, [...(m.get(s.key) ?? []), s]);
    return m;
  };
  const byKeyDeleted = count(gone.values());
  const byKeyAdded = count(left);
  const restAdded: Side[] = [];
  for (const a of left) {
    const ds = byKeyDeleted.get(a.key);
    if (ds?.length === 1 && byKeyAdded.get(a.key)?.length === 1) {
      renames.push([ds[0]!, a]);
      gone.delete(ds[0]!.path);
    } else restAdded.push(a);
  }
  return { renames, deleted: [...gone.values()], added: restAdded };
}

/** True when the path, or a directory along it, is a symbolic link. Listings do not follow those. */
async function reachedThroughLink(config: VaultConfig, path: string): Promise<boolean> {
  const parts = path.split("/");
  for (let i = 0; i < parts.length; i++) {
    try {
      if ((await lstat(toFs(config, parts.slice(0, i + 1).join("/")))).isSymbolicLink()) return true;
    } catch {
      return false;
    }
  }
  return false;
}

async function withHashes(config: VaultConfig, changes: VaultChange[], known: Map<string, string> = new Map()): Promise<VaultChange[]> {
  const listed: VaultChange[] = [];
  for (const c of changes) {
    // A symlink is never a listed file (FEAT-007 behaviour 2). A deletion has no file to stat.
    if (c.kind !== "deleted" && (await reachedThroughLink(config, c.path))) continue;
    if (c.kind !== "deleted") {
      const k = known.get(c.path);
      if (k !== undefined) c.content_hash = k;
      else {
        const content = await readRegular(config, c.path);
        if (content !== null) c.content_hash = sha256(content);
      }
    }
    listed.push(c);
  }
  return listed.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function buildChanges(before: Map<string, string | null>, after: Map<string, string | null>, hints?: Map<string, string>): VaultChange[] {
  const modified: VaultChange[] = [];
  const deleted: Side[] = [];
  const added: Side[] = [];
  for (const path of new Set([...before.keys(), ...after.keys()])) {
    const b = before.get(path) ?? null;
    const a = after.get(path) ?? null;
    if (b === a) continue;
    if (b !== null && a !== null) modified.push({ kind: "modified", path });
    else if (b !== null) deleted.push({ path, key: b });
    else if (a !== null) added.push({ path, key: a });
  }
  const paired = pairRenames(deleted, added, hints);
  return [
    ...modified,
    ...paired.renames.map(([d, a]): VaultChange => ({ kind: "renamed", path: a.path, from: d.path })),
    ...paired.deleted.map((d): VaultChange => ({ kind: "deleted", path: d.path })),
    ...paired.added.map((a): VaultChange => ({ kind: "added", path: a.path })),
  ];
}

// ---------- hash mode ----------

interface ScanEntry {
  size: number;
  mtimeMs: number;
  hash: string;
}
interface ScanState {
  files: Record<string, ScanEntry>;
}

async function walk(config: VaultConfig, dir = "", out: string[] = []): Promise<string[]> {
  const entries = await readdir(dir === "" ? config.root : toFs(config, dir), { withFileTypes: true });
  for (const e of entries) {
    const path = dir === "" ? e.name : `${dir}/${e.name}`;
    if (isSkipped(path, config.excluded)) continue;
    // Symbolic links are not followed and are not listed (FEAT-007 behaviour 2).
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) await walk(config, path, out);
    else if (e.isFile()) out.push(path);
  }
  return out;
}

async function hashCheck(config: VaultConfig, forceFull: boolean): Promise<VaultCheck> {
  const stateFile = join(stateDir(config), SCAN_FILE);
  const stored = forceFull ? null : await readJson<ScanState>(stateFile);
  const prev = stored !== null && typeof stored.files === "object" && stored.files !== null ? stored : null;
  const files: Record<string, ScanEntry> = {};
  const unreadable: string[] = [];
  for (const path of await walk(config)) {
    const file = toFs(config, path);
    let st;
    try {
      st = await lstat(file);
    } catch {
      continue; // deleted while scanning
    }
    const old = prev?.files[path];
    if (old && old.size === st.size && old.mtimeMs === st.mtimeMs) {
      files[path] = old;
      continue;
    }
    const content = await readRegular(config, path);
    if (content !== null) files[path] = { size: st.size, mtimeMs: st.mtimeMs, hash: sha256(content) };
    else if (await isRegular(config, path)) {
      // Still there but unreadable: not a deletion. Keep the old entry so the file is not listed.
      unreadable.push(path);
      if (old) files[path] = old;
    }
  }
  const after = new Map(Object.entries(files).map(([p, e]) => [p, e.hash] as const));
  const full = prev === null;
  const before = new Map<string, string | null>(
    prev === null ? [] : Object.entries(prev.files).filter(([p]) => !isSkipped(p, config.excluded)).map(([p, e]) => [p, e.hash]),
  );
  const changes = await withHashes(config, buildChanges(before, after), after as Map<string, string>);
  return {
    mode: "hash",
    full,
    changes,
    unreadable: unreadable.sort(),
    commit: null,
    save: () => writeAtomic(stateFile, JSON.stringify({ files } satisfies ScanState)),
  };
}

// ---------- git mode ----------

const GIT_ENV = { ...process.env, GIT_LITERAL_PATHSPECS: "1", GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" };

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((ok, fail) => {
    execFile("git", args, { cwd, env: GIT_ENV, maxBuffer: 256 * 1024 * 1024, encoding: "utf8" }, (err, stdout) => (err ? fail(err) : ok(stdout)));
  });
}

async function gitOrNull(cwd: string, args: string[]): Promise<string | null> {
  try {
    return await git(cwd, args);
  } catch {
    return null;
  }
}

/** `git hash-object --stdin-paths`: blob IDs of working-tree files, with Git's clean filters applied. */
function hashObjects(cwd: string, repoPaths: string[]): Promise<string[]> {
  if (repoPaths.length === 0) return Promise.resolve([]);
  return new Promise((ok, fail) => {
    const child = spawn("git", ["hash-object", "--stdin-paths"], { cwd, env: GIT_ENV });
    let out = "";
    let errText = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (errText += d));
    child.on("error", fail);
    child.on("close", (code) => {
      if (code !== 0) return fail(new Error(`git hash-object failed: ${errText.trim()}`));
      ok(out.split("\n").filter((l) => l !== ""));
    });
    child.stdin.end(`${repoPaths.join("\n")}\n`);
  });
}

const splitZ = (text: string) => text.split("\0").filter((s) => s !== "");

interface GitRepo {
  top: string;
  /** Vault root relative to the repository top, with `/` and a trailing slash, or "" at the top. */
  prefix: string;
}

async function findRepo(config: VaultConfig): Promise<GitRepo | null> {
  const out = await gitOrNull(config.root, ["rev-parse", "--show-toplevel", "--show-prefix"]);
  if (out === null) return null;
  const [top, prefix = ""] = out.split("\n");
  if (!top) return null;
  return { top, prefix };
}

interface DirtyState {
  commit: string | null;
  /** Vault path → blob ID as last indexed, or null when it was deleted. Only paths that differed from `commit`. */
  files: Record<string, string | null>;
}

async function gitCheck(config: VaultConfig, repo: GitRepo, full: boolean): Promise<VaultCheck> {
  const { top, prefix } = repo;
  const spec = prefix === "" ? "." : prefix.replace(/\/$/, "");
  const toVault = (repoPath: string): string | null => (repoPath.startsWith(prefix) ? repoPath.slice(prefix.length) : null);
  const keep = (p: string | null): p is string => p !== null && p !== "" && !isSkipped(p, config.excluded);

  const head = (await gitOrNull(top, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]))?.trim() || null;
  // A null cursor with a commit now (the first commit since the last check) lists HEAD's whole tree as candidates.
  const lastFile = join(stateDir(config), LAST_COMMIT);
  const dirtyFile = join(stateDir(config), DIRTY_FILE);
  // The cursor: a commit, null for "indexed before the first commit", undefined for none.
  let base: string | null | undefined;
  if (!full) {
    try {
      base = (await readFile(lastFile, "utf8")).trim() || null;
    } catch {
      base = undefined;
    }
    if (base != null && (await gitOrNull(top, ["cat-file", "-e", `${base}^{commit}`])) === null) base = undefined;
  }
  const isFull = base === undefined;

  // Working tree against HEAD: modified, deleted and untracked files.
  const statusOut = await git(top, ["status", "-z", "--porcelain=v1", "--untracked-files=all", "--no-renames", "--", spec]);
  const dirty = [
    ...new Set(
      splitZ(statusOut)
        .map((e) => toVault(e.slice(3)))
        .filter(keep),
    ),
  ];

  const unreadable = new Set<string>();
  const readable = async (p: string): Promise<boolean> => {
    if ((await readRegular(config, p)) !== null) return true;
    if (await isRegular(config, p)) unreadable.add(p);
    return false;
  };
  const blobs = async (paths: string[]): Promise<Map<string, string | null>> => {
    const present: string[] = [];
    for (const p of paths) if (await readable(p)) present.push(p);
    const ids = await hashObjects(top, present.map((p) => prefix + p));
    const m = new Map<string, string | null>(paths.map((p) => [p, null]));
    present.forEach((p, i) => m.set(p, ids[i] ?? null));
    return m;
  };
  const tree = async (commit: string | null): Promise<Map<string, string>> => {
    const m = new Map<string, string>();
    if (commit === null) return m;
    for (const line of splitZ(await git(top, ["ls-tree", "-r", "-z", "--full-tree", commit, "--", spec]))) {
      const tab = line.indexOf("\t");
      const [, type, id] = line.slice(0, tab).split(" ");
      const p = toVault(line.slice(tab + 1));
      if (type === "blob" && id && keep(p)) m.set(p, id);
    }
    return m;
  };

  let changes: VaultChange[];
  let after: Map<string, string | null>;
  if (isFull) {
    const listed = splitZ(await git(top, ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--full-name", "--", spec]))
      .map(toVault)
      .filter(keep);
    const present: string[] = [];
    for (const p of new Set(listed)) if (await readable(p)) present.push(p);
    changes = await withHashes(config, present.map((path): VaultChange => ({ kind: "added", path })));
    after = await blobs(dirty);
  } else {
    const last = base ?? null;
    const candidates = new Set<string>(dirty);
    const hints = new Map<string, string>();
    if (head !== null && last === null) {
      for (const p of (await tree(head)).keys()) candidates.add(p);
    } else if (head !== null && last !== null && head !== last) {
      const parts = splitZ(await git(top, ["diff", "-z", "--name-status", "-M", last, head, "--", spec]));
      for (let i = 0; i < parts.length; ) {
        const status = parts[i++]!;
        if (status.startsWith("R") || status.startsWith("C")) {
          const from = toVault(parts[i++]!);
          const to = toVault(parts[i++]!);
          if (keep(from)) candidates.add(from);
          if (keep(to)) candidates.add(to);
          if (status.startsWith("R") && keep(from) && keep(to)) hints.set(to, from);
        } else {
          const p = toVault(parts[i++]!);
          if (keep(p)) candidates.add(p);
        }
      }
    }
    const prevDirty = await readJson<DirtyState>(dirtyFile);
    const prevFiles = prevDirty !== null && prevDirty.commit === last && typeof prevDirty.files === "object" ? prevDirty.files : {};
    for (const p of Object.keys(prevFiles)) if (keep(p)) candidates.add(p);
    const lastTree = await tree(last);
    const paths = [...candidates];
    const before = new Map<string, string | null>(paths.map((p) => [p, Object.hasOwn(prevFiles, p) ? (prevFiles[p] ?? null) : (lastTree.get(p) ?? null)]));
    after = await blobs(paths);
    // An unreadable file is not a change: compare it as it was before.
    for (const p of unreadable) after.set(p, before.get(p) ?? null);
    changes = await withHashes(config, buildChanges(before, after, hints));
  }
  // What was indexed for the files that differ from HEAD, so the next check compares against it.
  const files: Record<string, string | null> = {};
  for (const p of dirty) files[p] = after.get(p) ?? null;

  return {
    mode: "git",
    full: isFull,
    changes,
    unreadable: [...unreadable].sort(),
    commit: head,
    save: async () => {
      await writeAtomic(dirtyFile, JSON.stringify({ commit: head, files } satisfies DirtyState));
      await writeAtomic(lastFile, head === null ? "" : `${head}\n`);
    },
  };
}

// ---------- paths check ----------

function listedPaths(config: VaultConfig, paths: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of paths) {
    const given = toPosix(raw.trim());
    if (given === "" || isAbsolute(given) || given.split("/").includes("..")) {
      throw new VaultPathError(`${JSON.stringify(raw)} is not a path relative to the vault root.`);
    }
    const rel = relativeInside(config.root, resolve(config.root, given));
    if (rel === undefined || rel === "") throw new VaultPathError(`${JSON.stringify(raw)} is not a file path inside the vault.`);
    if (isSkipped(rel, config.excluded)) {
      throw new VaultPathError(`${rel} is in an excluded folder or a dot folder, so the change check does not read it.`);
    }
    if (!out.includes(rel)) out.push(rel);
  }
  return out;
}

/**
 * The vault paths a paths check reads (FEAT-075): relative to the vault root, with `/` separators,
 * in the given order without repeats. A path outside the vault, or in an excluded or dot folder,
 * is refused with a VaultPathError.
 */
export function vaultPaths(workspaceDir: string, paths: readonly string[]): string[] {
  return listedPaths(readVaultConfig(workspaceDir), paths);
}

/** Only the listed files, read as they are now. There is no cursor to compare with or to save. */
async function pathsCheck(config: VaultConfig, paths: readonly string[], mode: CheckMode): Promise<VaultCheck> {
  const changes: VaultChange[] = [];
  const unreadable: string[] = [];
  const missing: string[] = [];
  for (const path of listedPaths(config, paths)) {
    // Symbolic links are never listed (FEAT-007 behaviour 2), so a linked path counts as no file.
    if (!(await isRegular(config, path)) || (await reachedThroughLink(config, path))) {
      missing.push(path);
      continue;
    }
    const content = await readRegular(config, path);
    if (content === null) unreadable.push(path);
    else changes.push({ kind: "added", path, content_hash: sha256(content) });
  }
  changes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { mode, full: false, changes, unreadable: unreadable.sort(), missing: missing.sort(), commit: null, save: async () => undefined };
}

/**
 * Run the vault change check (FEAT-007). Reports what changed since the last saved check;
 * call `save()` on the result once the changes are handled.
 */
export async function checkVault(workspaceDir: string, options: CheckOptions = {}): Promise<VaultCheck> {
  const config = readVaultConfig(workspaceDir);
  if (options.paths !== undefined) {
    const mode: CheckMode = options.mode !== "hash" && (await findRepo(config)) !== null ? "git" : "hash";
    return pathsCheck(config, options.paths, mode);
  }
  // Changing excluded_folders does not list the newly excluded files as deleted. The check is full,
  // and ingestion reconciles that list against the graph (FEAT-007 behaviour 4 and its open question).
  const forceFull = options.full === true || (await excludedFoldersChanged(config));
  let result: VaultCheck;
  if (options.mode !== "hash") {
    const repo = await findRepo(config);
    result = repo !== null ? await gitCheck(config, repo, forceFull) : await hashCheck(config, forceFull);
  } else result = await hashCheck(config, forceFull);
  const saveCursor = result.save;
  result.full = result.full || forceFull;
  result.save = async () => {
    await saveCursor();
    await writeAtomic(join(stateDir(config), EXCLUDED_FILE), `${JSON.stringify({ excluded: [...new Set(config.excluded)].sort() })}\n`);
  };
  return result;
}
