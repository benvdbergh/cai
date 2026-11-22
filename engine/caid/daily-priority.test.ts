// Stored priority follows the daily backup schedule (03 · Priority): once after a backup is taken,
// and not when that backup is skipped, fails, or the schedule is turned off.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAY_MS, type DailyBackups } from "../backup/index.ts";
import { DEFAULT_RANKING, recomputePriorities } from "../search/index.ts";
import { MANIFEST, type BackupTrigger, type Store } from "../store/index.ts";
import { startDailyPriority } from "./service.ts";

vi.mock("../search/index.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../search/index.ts")>();
  return { ...actual, recomputePriorities: vi.fn(async () => 0) } as typeof actual;
});

const temps: string[] = [];
const started: DailyBackups[] = [];
afterEach(async () => {
  for (const daily of started.splice(0)) await daily.stop();
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-priority-"));
  temps.push(dir);
  return dir;
}

/** A store whose backup writes a complete manifest and nothing else. */
function storeThatBacksUp(now: () => Date): Store {
  return {
    async backup(dir: string, trigger: BackupTrigger) {
      mkdirSync(dir, { recursive: true });
      const manifest = { format: 1 as const, created_at: now().toISOString(), trigger, fingerprint: "x", dimensions: 4, nodes: 0, edges: 0, chunks: 0, files: [] };
      writeFileSync(join(dir, MANIFEST), JSON.stringify(manifest));
      return manifest;
    },
  } as unknown as Store;
}

describe("daily priority recompute", () => {
  it("runs once per day after the daily backup, and not when that backup is skipped, fails, or scheduling is off", async () => {
    const clock = { t: new Date("2026-11-22T12:00:00.000Z") };
    const now = () => clock.t;
    const store = storeThatBacksUp(now);
    const settings = { dir: tempDir(), keep: 7, daily: true };
    const quiet = { now, onError: () => undefined };
    vi.mocked(recomputePriorities).mockClear();

    const first = startDailyPriority(store, settings, DEFAULT_RANKING, true, quiet);
    started.push(first!);
    await first!.running;
    expect(recomputePriorities).toHaveBeenCalledTimes(1);
    expect(recomputePriorities).toHaveBeenCalledWith(store, { ranking: DEFAULT_RANKING });

    vi.mocked(recomputePriorities).mockClear();
    clock.t = new Date(clock.t.getTime() + 60_000);
    const skipped = startDailyPriority(store, settings, DEFAULT_RANKING, true, quiet);
    started.push(skipped!);
    await skipped!.running;
    expect(recomputePriorities).not.toHaveBeenCalled();

    clock.t = new Date(clock.t.getTime() + DAY_MS);
    const nextDay = startDailyPriority(store, settings, DEFAULT_RANKING, true, quiet);
    started.push(nextDay!);
    await nextDay!.running;
    expect(recomputePriorities).toHaveBeenCalledTimes(1);

    vi.mocked(recomputePriorities).mockClear();
    const failing = { backup: async () => { throw new Error("disk full"); } } as unknown as Store;
    const failed = startDailyPriority(failing, { dir: tempDir(), keep: 7, daily: true }, DEFAULT_RANKING, true, quiet);
    started.push(failed!);
    await failed!.running;
    expect(recomputePriorities).not.toHaveBeenCalled();

    expect(startDailyPriority(store, { ...settings, daily: false }, DEFAULT_RANKING, false, quiet)).toBeUndefined();
    expect(startDailyPriority(store, settings, DEFAULT_RANKING, false, quiet)).toBeUndefined();
    expect(recomputePriorities).not.toHaveBeenCalled();
  });
});
