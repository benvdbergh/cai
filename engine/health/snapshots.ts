// Dated health snapshots for the trend (06 · Observability: dated health snapshots in .state/).
// One file per day, `.state/health/<yyyy-mm-dd>.json`; a later run on the same day replaces it.
// They are derived data: losing them loses only the trend.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HealthReport, TrendPoint } from "./types.ts";

export const TREND_DAYS = 30;

export interface HealthSnapshot {
  date: string;
  checked_at: string;
  score: number;
  by_domain: Record<string, number>;
  checks: Record<string, { score: number; band: string; count: number; total: number }>;
}

export function snapshotDir(workspaceDir: string): string {
  return join(workspaceDir, ".state", "health");
}

const DATE_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

/** Write today's snapshot of a whole-workspace report (not a domain cut). */
export function writeSnapshot(workspaceDir: string, report: HealthReport): HealthSnapshot {
  const date = report.checked_at.slice(0, 10);
  const snap: HealthSnapshot = {
    date,
    checked_at: report.checked_at,
    score: report.score,
    by_domain: Object.fromEntries(report.by_domain.map((d) => [d.id, d.score])),
    checks: Object.fromEntries(report.checks.map((c) => [c.id, { score: c.score, band: c.band, count: c.count, total: c.total }])),
  };
  const dir = snapshotDir(workspaceDir);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${date}.json`);
  writeFileSync(`${file}.tmp`, `${JSON.stringify(snap, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
  return snap;
}

/**
 * The last `TREND_DAYS` days that have a snapshot, oldest first: the workspace score, or the
 * domain's score when `domain` is given (days without a score for it are left out).
 */
export function readTrend(workspaceDir: string, domain?: string): TrendPoint[] {
  const dir = snapshotDir(workspaceDir);
  if (!existsSync(dir)) return [];
  const dates = readdirSync(dir)
    .map((f) => DATE_FILE.exec(f)?.[1])
    .filter((d): d is string => d !== undefined)
    .sort()
    .slice(-TREND_DAYS);
  const out: TrendPoint[] = [];
  for (const date of dates) {
    try {
      const snap = JSON.parse(readFileSync(join(dir, `${date}.json`), "utf8")) as Partial<HealthSnapshot>;
      const score = domain === undefined ? snap.score : snap.by_domain?.[domain];
      if (typeof score === "number") out.push({ date, score });
    } catch {
      // An unreadable snapshot is skipped; the next run of that day replaces it.
    }
  }
  return out;
}
