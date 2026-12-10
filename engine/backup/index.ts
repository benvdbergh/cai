// Daily and manual graph backups, retention and restore for a workspace (FEAT-009;
// 04 · Persistence, 06 · Backup and recovery). The database work is in engine/store.
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { parse } from "yaml";
import type { ModelLoadResult } from "../model/load.ts";
import { type BackupManifest, type BackupTrigger, MANIFEST, type OpenOptions, readManifest, restoreGraph, type Store, StoreError } from "../store/index.ts";

export const DEFAULT_BACKUP_DIR = "backups";
export const DEFAULT_KEEP = 7;
export const DAY_MS = 24 * 60 * 60 * 1000;
/** How often a running caid checks whether a daily backup is due. */
export const CHECK_MS = 60 * 60 * 1000;

/** `backup.*` in workspace.yaml (06 · Settings). */
export interface BackupSettings {
  /** Absolute folder that holds the backups; `backup.dir`, relative to the workspace. */
  dir: string;
  /** Daily backups to keep; older ones are deleted. Manual backups are never deleted. */
  keep: number;
  /** Whether a running caid takes a daily backup. */
  daily: boolean;
}

export interface BackupInfo {
  name: string;
  path: string;
  created_at: string;
  trigger: BackupTrigger;
  nodes: number;
  edges: number;
  chunks: number;
}

/** Read `backup.dir`, `backup.keep` and `backup.daily`; throws an Error that names a bad value. */
export function readBackupSettings(workspaceDir: string): BackupSettings {
  const ws = resolve(workspaceDir);
  let cfg: Record<string, unknown> = {};
  const file = join(ws, "workspace.yaml");
  if (existsSync(file)) {
    const doc = parse(readFileSync(file, "utf8")) as unknown;
    if (typeof doc === "object" && doc !== null) cfg = doc as Record<string, unknown>;
  }
  const b = (typeof cfg.backup === "object" && cfg.backup !== null ? cfg.backup : {}) as Record<string, unknown>;
  const dir = b.dir ?? DEFAULT_BACKUP_DIR;
  const keep = b.keep ?? DEFAULT_KEEP;
  const daily = b.daily ?? true;
  if (typeof dir !== "string" || dir.trim() === "") throw new Error(`workspace.yaml: backup.dir must be a folder path, not ${JSON.stringify(dir)}.`);
  if (typeof keep !== "number" || !Number.isInteger(keep) || keep < 1) throw new Error(`workspace.yaml: backup.keep must be a whole number of at least 1, not ${JSON.stringify(keep)}.`);
  if (typeof daily !== "boolean") throw new Error(`workspace.yaml: backup.daily must be true or false, not ${JSON.stringify(daily)}.`);
  const abs = isAbsolute(dir) ? dir : join(ws, dir);
  const inState = relative(realPath(join(ws, ".state")), realPath(abs));
  if (inState === "" || (!inState.startsWith("..") && !isAbsolute(inState))) throw new Error("workspace.yaml: backup.dir may not be inside .state/, which a restore replaces.");
  return { dir: abs, keep, daily };
}

/** `path` with its symlinks and junctions resolved, as far as it exists; the rest is appended. */
function realPath(path: string): string {
  const abs = resolve(path);
  const parent = dirname(abs);
  if (existsSync(abs)) return realpathSync.native(abs);
  return parent === abs ? abs : join(realPath(parent), basename(abs));
}

const NAME = /^graph-(\d{8}T\d{6}Z)-(daily|manual|migration)(-\d+)?$/;

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Complete backups in `settings.dir`, newest first. Unfinished and unreadable folders are left out. */
export function listBackups(settings: BackupSettings): BackupInfo[] {
  if (!existsSync(settings.dir)) return [];
  const out: BackupInfo[] = [];
  for (const name of readdirSync(settings.dir)) {
    if (!NAME.test(name)) continue;
    const path = join(settings.dir, name);
    try {
      const m = readManifest(path);
      out.push({ name, path, created_at: m.created_at, trigger: m.trigger, nodes: m.nodes, edges: m.edges, chunks: m.chunks });
    } catch {
      // An unfinished or damaged backup is not offered for restore.
    }
  }
  return out.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.name < b.name ? 1 : -1));
}

/** Delete daily backups beyond `keep` and folders left by backups that did not finish. */
export function pruneBackups(settings: BackupSettings): string[] {
  if (!existsSync(settings.dir)) return [];
  const removed: string[] = [];
  const complete = new Set(listBackups(settings).map((b) => b.name));
  for (const name of readdirSync(settings.dir)) {
    const unfinished = name.endsWith(".partial") || (NAME.test(name) && !complete.has(name) && !existsSync(join(settings.dir, name, MANIFEST)));
    if (unfinished && statSync(join(settings.dir, name)).isDirectory()) {
      rmSync(join(settings.dir, name), { recursive: true, force: true });
      removed.push(name);
    }
  }
  for (const b of listBackups(settings).filter((x) => x.trigger === "daily").slice(settings.keep)) {
    rmSync(b.path, { recursive: true, force: true });
    removed.push(b.name);
  }
  return removed;
}

/** The backup running or queued per backup folder, so backups and pruning never overlap. */
const inProgress = new Map<string, Promise<unknown>>();

/**
 * Take a backup of the open store into `settings.dir`, then prune. Backups into one folder run
 * one after another, so pruning never deletes the `.partial` folder of a backup still being written.
 */
export function takeBackup(store: Store, settings: BackupSettings, trigger: BackupTrigger, now = new Date()): Promise<BackupInfo> {
  const key = resolve(settings.dir);
  const run = (inProgress.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => backupNow(store, settings, trigger, now));
  const tail = run.catch(() => undefined);
  inProgress.set(key, tail);
  void tail.then(() => {
    if (inProgress.get(key) === tail) inProgress.delete(key);
  });
  return run;
}

async function backupNow(store: Store, settings: BackupSettings, trigger: BackupTrigger, now: Date): Promise<BackupInfo> {
  mkdirSync(settings.dir, { recursive: true });
  const ignore = join(settings.dir, ".gitignore");
  if (!existsSync(ignore)) writeFileSync(ignore, "# Graph backups (FEAT-009) stay out of the workspace's Git history.\n*\n");
  let name = `graph-${stamp(now)}-${trigger}`;
  for (let i = 2; existsSync(join(settings.dir, name)) || existsSync(join(settings.dir, `${name}.partial`)); i++) name = `graph-${stamp(now)}-${trigger}-${i}`;
  const partial = join(settings.dir, `${name}.partial`);
  let m: BackupManifest;
  try {
    m = await store.backup(partial, trigger);
  } catch (e) {
    rmSync(partial, { recursive: true, force: true });
    throw e;
  }
  const path = join(settings.dir, name);
  renameSync(partial, path);
  pruneBackups(settings);
  return { name, path, created_at: m.created_at, trigger, nodes: m.nodes, edges: m.edges, chunks: m.chunks };
}

/**
 * A new folder in `settings.dir` for the backup a schema migration takes first. Pruning keeps
 * these, like manual backups. Restoring one needs the model it was taken with.
 */
export function migrationBackupDir(settings: BackupSettings, now = new Date()): string {
  mkdirSync(settings.dir, { recursive: true });
  const ignore = join(settings.dir, ".gitignore");
  if (!existsSync(ignore)) writeFileSync(ignore, "# Graph backups (FEAT-009) stay out of the workspace's Git history.\n*\n");
  let name = `graph-${stamp(now)}-migration`;
  for (let i = 2; existsSync(join(settings.dir, name)) || existsSync(join(settings.dir, `${name}.partial`)); i++) name = `graph-${stamp(now)}-migration-${i}`;
  return join(settings.dir, name);
}

/** Find a backup by folder name in `settings.dir` or by path; the newest when `which` is omitted. */
export function findBackup(settings: BackupSettings, which?: string): string {
  if (which === undefined) {
    const newest = listBackups(settings)[0];
    if (!newest) throw new StoreError("bad-backup", `There is no complete graph backup in ${settings.dir}.`);
    return newest.path;
  }
  const inDir = join(settings.dir, which);
  if (NAME.test(which) && existsSync(inDir)) return inDir;
  if (existsSync(which)) return resolve(which);
  throw new StoreError("bad-backup", `There is no graph backup "${which}" in ${settings.dir}.`);
}

/** Restore the workspace's graph from a backup (the newest when `which` is omitted). caid must be stopped. */
export async function restoreBackup(workspaceDir: string, model: ModelLoadResult, which?: string, options: OpenOptions = {}): Promise<{ path: string; manifest: BackupManifest }> {
  const path = findBackup(readBackupSettings(workspaceDir), which);
  return { path, manifest: await restoreGraph(workspaceDir, model, path, options) };
}

export interface DailyBackups {
  /** The check that is running, if any. */
  readonly running: Promise<void> | undefined;
  /** Stop checking and wait for a backup in progress. */
  stop(): Promise<void>;
}

/**
 * While caid runs: take a daily backup now if the newest backup is a day old or there is none,
 * then check again every `checkMs`. Failures go to `onError` and are retried on the next check.
 */
export function startDailyBackups(
  store: Store,
  settings: BackupSettings,
  options: { checkMs?: number; now?: () => Date; onError?: (e: unknown) => void } = {},
): DailyBackups {
  const now = options.now ?? (() => new Date());
  const onError = options.onError ?? ((e: unknown) => console.error(`caid: the daily graph backup failed: ${(e as Error).message}`));
  let running: Promise<void> | undefined;
  let stopped = false;
  const check = () => {
    if (stopped || running) return;
    running = (async () => {
      const newest = listBackups(settings)[0];
      if (newest && now().getTime() - Date.parse(newest.created_at) < DAY_MS) return;
      await takeBackup(store, settings, "daily", now());
    })()
      .catch(onError)
      .finally(() => {
        running = undefined;
      });
  };
  const timer = setInterval(check, options.checkMs ?? CHECK_MS);
  timer.unref();
  check();
  return {
    get running() {
      return running;
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      await running;
    },
  };
}
