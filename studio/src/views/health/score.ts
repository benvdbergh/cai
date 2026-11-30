import type { HealthBand, HealthCheck, HealthProblem } from "./types.ts";

const BAND_RANK: Record<HealthBand, number> = { fail: 0, warn: 1, ok: 2 };

export function overallScore(checks: Pick<HealthCheck, "score">[]): number {
  if (checks.length === 0) return 0;
  const sum = checks.reduce((total, check) => total + check.score, 0);
  return Math.round(sum / checks.length);
}

export function changeSincePreviousDay(trend: number[]): string {
  if (trend.length < 2) return "No change since last run";
  const delta = (trend[trend.length - 1] ?? 0) - (trend[trend.length - 2] ?? 0);
  if (delta > 0) return `Up ${delta} since last run`;
  if (delta < 0) return `Down ${Math.abs(delta)} since last run`;
  return "No change since last run";
}

export function topProblems(
  checks: HealthCheck[],
  limit = 10,
): Array<HealthProblem & { band: HealthBand }> {
  return checks
    .flatMap((check) => check.problems.map((problem) => ({ ...problem, band: check.band })))
    .sort((left, right) => BAND_RANK[left.band] - BAND_RANK[right.band])
    .slice(0, limit);
}
