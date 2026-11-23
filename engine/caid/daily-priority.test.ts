// Stored priority is recomputed once a day on its own schedule (03 · Priority, 06 · Scheduled
// maintenance), whether or not daily backups are on or succeed.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DAY_MS } from "../backup/index.ts";
import { DEFAULT_RANKING, recomputePriorities } from "../search/index.ts";
import type { Store } from "../store/index.ts";
import { type DailyPriority, startDailyPriority } from "./service.ts";

vi.mock("../search/index.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../search/index.ts")>();
  return { ...actual, recomputePriorities: vi.fn(async () => 0) } as typeof actual;
});

const temps: string[] = [];
const started: DailyPriority[] = [];
afterEach(async () => {
  for (const daily of started.splice(0)) await daily.stop();
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function stateFile(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-priority-"));
  temps.push(dir);
  return join(dir, ".state", "cache", "priority-recompute.json");
}

const store = {} as Store;

describe("daily priority recompute", () => {
  it("runs at start, then once a day, with no backup involved", async () => {
    const clock = { t: new Date("2026-11-22T12:00:00.000Z") };
    const now = () => clock.t;
    const file = stateFile();
    const quiet = { now, onError: () => undefined };
    vi.mocked(recomputePriorities).mockClear();

    const run = async () => {
      const daily = startDailyPriority(store, file, DEFAULT_RANKING, quiet);
      started.push(daily);
      await daily.running;
    };

    await run();
    expect(recomputePriorities).toHaveBeenCalledTimes(1);
    expect(recomputePriorities).toHaveBeenCalledWith(store, { ranking: DEFAULT_RANKING, now: clock.t });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ recomputed_at: "2026-11-22T12:00:00.000Z" });

    // Within the day (a restart, say): no second run.
    vi.mocked(recomputePriorities).mockClear();
    clock.t = new Date(clock.t.getTime() + 60_000);
    await run();
    expect(recomputePriorities).not.toHaveBeenCalled();

    // A day after the last run: it runs again.
    clock.t = new Date(Date.parse("2026-11-22T12:00:00.000Z") + DAY_MS);
    await run();
    expect(recomputePriorities).toHaveBeenCalledTimes(1);
  });

  it("retries on the next check after a failure", async () => {
    const file = stateFile();
    const errors: unknown[] = [];
    vi.mocked(recomputePriorities).mockReset();
    vi.mocked(recomputePriorities).mockRejectedValueOnce(new Error("store closed")).mockResolvedValue(0);
    const failed = startDailyPriority(store, file, DEFAULT_RANKING, { onError: (e) => errors.push(e) });
    started.push(failed);
    await failed.running;
    expect(errors).toHaveLength(1);
    const retry = startDailyPriority(store, file, DEFAULT_RANKING, { onError: (e) => errors.push(e) });
    started.push(retry);
    await retry.running;
    expect(recomputePriorities).toHaveBeenCalledTimes(2);
    expect(errors).toHaveLength(1);
  });
});
