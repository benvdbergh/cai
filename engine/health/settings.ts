// `health.*` in workspace.yaml (FEAT-050; 01 · Health checks: thresholds and weights are
// workspace settings). Missing keys take the defaults below.
//
//   health:
//     thresholds:
//       warn: 90              # a score below this is warn (default for every check)
//       fail: 70              # a score below this is fail
//       stale_after_days: 180 # Staleness: a core note not modified for longer is stale
//       inbox_max_days: 7     # Inbox age: a file waits at most this long
//       sync_max_days: 7      # Source freshness: a synced source is at most this old
//       inbox-age: { warn: 100, fail: 90 }   # per check, by check id
//     weights:
//       note-coverage: 2      # weight in the overall score; default 1, 0 leaves a check out
import { ConfigError } from "../errors.ts";

export interface BandThresholds {
  warn: number;
  fail: number;
}

export interface HealthSettings {
  /** The workspace-wide band thresholds. */
  thresholds: BandThresholds;
  /** Per-check band thresholds from workspace.yaml, by check id. */
  perCheck: Record<string, Partial<BandThresholds>>;
  weights: Record<string, number>;
  staleAfterDays: number;
  inboxMaxDays: number;
  syncMaxDays: number;
}

export const DEFAULT_HEALTH_SETTINGS: HealthSettings = {
  thresholds: { warn: 90, fail: 70 },
  perCheck: {},
  weights: {},
  staleAfterDays: 180,
  // 00 · What success looks like: no file waits in an inbox longer than 7 days.
  inboxMaxDays: 7,
  syncMaxDays: 7,
};

export class HealthConfigError extends ConfigError {
  constructor(message: string) {
    super(message);
    this.name = "HealthConfigError";
  }
}

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function score(v: unknown, setting: string): number {
  if (typeof v !== "number" || !(v >= 0 && v <= 100)) throw new HealthConfigError(`workspace.yaml: ${setting} must be a number from 0 to 100, not ${JSON.stringify(v)}.`);
  return v;
}

function days(v: unknown, setting: string, fallback: number): number {
  if (v === undefined) return fallback;
  if (typeof v !== "number" || !(v > 0) || !Number.isFinite(v)) throw new HealthConfigError(`workspace.yaml: ${setting} must be a number of days above 0, not ${JSON.stringify(v)}.`);
  return v;
}

function checkOrder(t: Partial<BandThresholds>, base: BandThresholds, setting: string): void {
  const warn = t.warn ?? base.warn;
  const fail = t.fail ?? base.fail;
  if (fail > warn) throw new HealthConfigError(`workspace.yaml: ${setting}.fail (${fail}) is above ${setting}.warn (${warn}).`);
}

const DAY_KEYS = { stale_after_days: "staleAfterDays", inbox_max_days: "inboxMaxDays", sync_max_days: "syncMaxDays" } as const;

/**
 * Read `health.*` from a parsed workspace.yaml. `checkIds` are the known checks: a per-check
 * threshold or a weight for another id is refused, so a typo does not go unnoticed.
 */
export function readHealthSettings(workspace: unknown, checkIds: readonly string[]): HealthSettings {
  const health = obj(obj(workspace).health);
  const known = new Set(checkIds);
  const d = DEFAULT_HEALTH_SETTINGS;
  const rawThresholds = obj(health.thresholds);
  const thresholds: BandThresholds = {
    warn: rawThresholds.warn === undefined ? d.thresholds.warn : score(rawThresholds.warn, "health.thresholds.warn"),
    fail: rawThresholds.fail === undefined ? d.thresholds.fail : score(rawThresholds.fail, "health.thresholds.fail"),
  };
  checkOrder(thresholds, thresholds, "health.thresholds");
  const perCheck: Record<string, Partial<BandThresholds>> = {};
  for (const [key, value] of Object.entries(rawThresholds)) {
    if (key === "warn" || key === "fail" || key in DAY_KEYS) continue;
    if (!known.has(key)) throw new HealthConfigError(`workspace.yaml: health.thresholds.${key} names no health check.`);
    const raw = obj(value);
    const unknown = Object.keys(raw).filter((k) => k !== "warn" && k !== "fail");
    if (typeof value !== "object" || value === null || unknown.length > 0) {
      throw new HealthConfigError(`workspace.yaml: health.thresholds.${key} must hold warn and fail scores only.`);
    }
    const t: Partial<BandThresholds> = {};
    if (raw.warn !== undefined) t.warn = score(raw.warn, `health.thresholds.${key}.warn`);
    if (raw.fail !== undefined) t.fail = score(raw.fail, `health.thresholds.${key}.fail`);
    checkOrder(t, thresholds, `health.thresholds.${key}`);
    perCheck[key] = t;
  }
  const weights: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj(health.weights))) {
    if (!known.has(key)) throw new HealthConfigError(`workspace.yaml: health.weights.${key} names no health check.`);
    if (typeof value !== "number" || !(value >= 0) || !Number.isFinite(value)) {
      throw new HealthConfigError(`workspace.yaml: health.weights.${key} must be a number of 0 or more, not ${JSON.stringify(value)}.`);
    }
    weights[key] = value;
  }
  return {
    thresholds,
    perCheck,
    weights,
    staleAfterDays: days(rawThresholds.stale_after_days, "health.thresholds.stale_after_days", d.staleAfterDays),
    inboxMaxDays: days(rawThresholds.inbox_max_days, "health.thresholds.inbox_max_days", d.inboxMaxDays),
    syncMaxDays: days(rawThresholds.sync_max_days, "health.thresholds.sync_max_days", d.syncMaxDays),
  };
}

/** The thresholds of one check: workspace.yaml per check, else the check's defaults, else the workspace-wide ones. */
export function thresholdsFor(settings: HealthSettings, id: string, defaults: Partial<BandThresholds> = {}): BandThresholds {
  const own = settings.perCheck[id] ?? {};
  // A check default is only used where workspace.yaml sets nothing for the check.
  const base = settings.perCheck[id] ? {} : defaults;
  return { warn: own.warn ?? base.warn ?? settings.thresholds.warn, fail: own.fail ?? base.fail ?? settings.thresholds.fail };
}

/** ok at or above warn, warn at or above fail, else fail. */
export function bandOf(score: number, t: BandThresholds): "ok" | "warn" | "fail" {
  return score >= t.warn ? "ok" : score >= t.fail ? "warn" : "fail";
}
