// Single writer (04 · Single writer): one store per database, across and within processes.
// The embedded database crashes when one process opens the same files twice, so the
// engine guards the folder itself with a lock file next to it.
import { randomUUID } from "node:crypto";
import { closeSync, openSync, readFileSync, realpathSync, rmSync, statSync, writeSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { StoreError } from "./types.ts";

/** Lock files this process holds: canonical path to the owner token written in the file. */
const heldHere = new Map<string, string>();

/** A lock file younger than this with no readable owner may still be being written by its owner. */
export const UNREADABLE_LOCK_GRACE_MS = 10_000;

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** One key per lock file, whatever the case, the symlinks or the junctions in the path. */
function canonical(lockPath: string): string {
  const path = join(realpathSync.native(dirname(lockPath)), basename(lockPath));
  return process.platform === "win32" ? path.toLowerCase() : path;
}

function readText(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

function ageMs(path: string): number {
  try {
    return Date.now() - statSync(path).mtimeMs;
  } catch {
    return Infinity;
  }
}

/**
 * Delete the lock file only while it still holds `stale`. A second file guards the check and the
 * delete, so two processes that both found the same stale lock cannot delete each other's new one.
 */
function reclaim(lockPath: string, stale: string): void {
  const guard = `${lockPath}.reclaim`;
  let fd: number;
  try {
    fd = openSync(guard, "wx");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    if (ageMs(guard) < UNREADABLE_LOCK_GRACE_MS) throw new StoreError("locked", "Another process is taking this workspace's database lock.");
    // Left by a process that stopped while it reclaimed.
    rmSync(guard, { force: true });
    return;
  }
  closeSync(fd);
  try {
    if (readText(lockPath) === stale) rmSync(lockPath, { force: true });
  } finally {
    rmSync(guard, { force: true });
  }
}

/** Take the lock for `lockPath`, or throw StoreError("locked"). Returns the release function. */
export function acquireLock(lockPath: string): () => void {
  const key = canonical(lockPath);
  if (heldHere.has(key)) throw new StoreError("locked", "Another store in this process already has this workspace's database open.");
  for (let attempt = 0; attempt < 3; attempt++) {
    const token = randomUUID();
    try {
      const fd = openSync(lockPath, "wx");
      writeSync(fd, JSON.stringify({ pid: process.pid, token, since: new Date().toISOString() }));
      closeSync(fd);
      heldHere.set(key, token);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        heldHere.delete(key);
        const owner = readText(lockPath);
        if (owner !== undefined && ownerOf(owner).token === token) rmSync(lockPath, { force: true });
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const text = readText(lockPath);
      if (text === undefined) continue; // Gone in the meantime: try again.
      const { pid, token: owner } = ownerOf(text);
      if (owner !== undefined && [...heldHere.values()].includes(owner)) {
        throw new StoreError("locked", "Another store in this process already has this workspace's database open.");
      }
      // A lock left by this process without a live store, or by a process that ended, is stale.
      if (typeof pid === "number" && pid !== process.pid && alive(pid)) {
        throw new StoreError("locked", `Another caid (process ${pid}) already has this workspace's database open.`);
      }
      // No readable owner: another process may have created the file and not written it yet.
      // Only an old unreadable lock (left by a process that crashed while taking it) is stale.
      if (typeof pid !== "number" && ageMs(lockPath) < UNREADABLE_LOCK_GRACE_MS) {
        throw new StoreError("locked", "Another process is taking this workspace's database lock.");
      }
      reclaim(lockPath, text);
    }
  }
  throw new StoreError("locked", "Could not take the database lock.");
}

function ownerOf(text: string): { pid?: number; token?: string } {
  try {
    const owner = JSON.parse(text) as { pid?: unknown; token?: unknown };
    return { pid: typeof owner.pid === "number" ? owner.pid : undefined, token: typeof owner.token === "string" ? owner.token : undefined };
  } catch {
    return {};
  }
}
