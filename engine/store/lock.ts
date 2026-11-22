// Single writer (04 · Single writer): one store per database, across and within processes.
// The embedded database crashes when one process opens the same files twice, so the
// engine guards the folder itself with a lock file next to it.
import { closeSync, openSync, readFileSync, rmSync, statSync, writeSync } from "node:fs";
import { StoreError } from "./types.ts";

const heldHere = new Set<string>();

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

/** Take the lock for `lockPath`, or throw StoreError("locked"). Returns the release function. */
export function acquireLock(lockPath: string): () => void {
  if (heldHere.has(lockPath)) throw new StoreError("locked", "Another store in this process already has this workspace's database open.");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(lockPath, "wx");
      writeSync(fd, JSON.stringify({ pid: process.pid, since: new Date().toISOString() }));
      closeSync(fd);
      heldHere.add(lockPath);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        heldHere.delete(lockPath);
        rmSync(lockPath, { force: true });
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      let pid: number | undefined;
      try {
        pid = (JSON.parse(readFileSync(lockPath, "utf8")) as { pid?: number }).pid;
      } catch {
        pid = undefined;
      }
      // A lock left by this process without a live store, or by a process that ended, is stale.
      if (typeof pid === "number" && pid !== process.pid && alive(pid)) {
        throw new StoreError("locked", `Another caid (process ${pid}) already has this workspace's database open.`);
      }
      // No readable owner: another process may have created the file and not written it yet.
      // Only an old unreadable lock (left by a process that crashed while taking it) is stale.
      if (typeof pid !== "number") {
        let age = Infinity;
        try {
          age = Date.now() - statSync(lockPath).mtimeMs;
        } catch {
          // Gone in the meantime: try again.
        }
        if (age < UNREADABLE_LOCK_GRACE_MS) throw new StoreError("locked", "Another process is taking this workspace's database lock.");
      }
      rmSync(lockPath, { force: true });
    }
  }
  throw new StoreError("locked", "Could not take the database lock.");
}
