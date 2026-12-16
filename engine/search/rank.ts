// Ranking for hybrid search (FEAT-008): reciprocal rank fusion (04 · Search and retrieval) and
// the derived priority (03 · Priority). Pure functions, no database access.
import type { Layer, StoredNode } from "../store/index.ts";
import { DEFAULT_MINIMUMS, readMinimums } from "../graph/settings.ts";

export const RRF_K = 60;

export interface LayerRanking {
  layer_weight: number;
  half_life_days: number;
  floor: number;
  use_bonus: number;
  max_bonus: number;
}

export type RankingSettings = Record<Layer, LayerRanking>;

/** Defaults from the table in 03 · Priority. */
export const DEFAULT_RANKING: RankingSettings = {
  core: { layer_weight: 1.0, half_life_days: 180, floor: 0.7, use_bonus: 0.02, max_bonus: 0.2 },
  working: { layer_weight: 0.6, half_life_days: 30, floor: 0.1, use_bonus: 0.02, max_bonus: 0.2 },
};

/** The default `minimum_confidence.search_flag` (FEAT-070). */
export const DEFAULT_FLAG_BELOW = DEFAULT_MINIMUMS.search_flag;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * `priority` as 03 · Priority defines it:
 * `min(1, max(floor, 0.5 ^ (age_days / half_life_days)) + min(use_count × use_bonus, max_bonus))`,
 * with `age_days` counted from the later of `last_seen` and `last_modified`. A node with neither
 * date has age 0.
 */
export function computePriority(
  node: Pick<StoredNode, "layer" | "last_seen" | "last_modified" | "use_count">,
  ranking: RankingSettings = DEFAULT_RANKING,
  now: Date = new Date(),
): number {
  const r = ranking[node.layer];
  const times = [node.last_seen, node.last_modified].map((t) => (t ? Date.parse(t) : Number.NaN)).filter((t) => Number.isFinite(t));
  const latest = times.length > 0 ? Math.max(...times) : now.getTime();
  const ageDays = Math.max(0, (now.getTime() - latest) / DAY_MS);
  const decay = r.half_life_days > 0 ? 0.5 ** (ageDays / r.half_life_days) : 0;
  const bonus = Math.min(Math.max(0, node.use_count) * r.use_bonus, r.max_bonus);
  return Math.min(1, Math.max(r.floor, decay) + bonus);
}

/**
 * Reciprocal rank fusion: each ranked list adds `1 / (k + rank)` (rank from 1) to the IDs it
 * holds. Returns the fused score per ID.
 */
export function fuse(lists: string[][], k: number = RRF_K): Map<string, number> {
  const scores = new Map<string, number>();
  for (const list of lists) {
    const seen = new Set<string>();
    list.forEach((id, i) => {
      if (seen.has(id)) return;
      seen.add(id);
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1));
    });
  }
  return scores;
}

function num(v: unknown, fallback: number, key: string): number {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`workspace.yaml: ${key} must be a number of 0 or more, not ${JSON.stringify(v)}.`);
  return v;
}

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * The search settings in a parsed `workspace.yaml`: `ranking.core.*`, `ranking.working.*`
 * (the keys of 03 · Priority's table) and `minimum_confidence.search_flag` (FEAT-070; the old
 * `confidence.trusted` fills it while it is unset). Missing keys take their default;
 * a value that is not a non-negative number is refused.
 */
export function searchSettingsFrom(workspace: unknown): { ranking: RankingSettings; flagBelow: number } {
  const cfg = obj(workspace);
  const ranking = obj(cfg.ranking);
  const out = {} as RankingSettings;
  for (const layer of ["core", "working"] as const) {
    const given = obj(ranking[layer]);
    const d = DEFAULT_RANKING[layer];
    out[layer] = {
      layer_weight: num(given.layer_weight, d.layer_weight, `ranking.${layer}.layer_weight`),
      half_life_days: num(given.half_life_days, d.half_life_days, `ranking.${layer}.half_life_days`),
      floor: num(given.floor, d.floor, `ranking.${layer}.floor`),
      use_bonus: num(given.use_bonus, d.use_bonus, `ranking.${layer}.use_bonus`),
      max_bonus: num(given.max_bonus, d.max_bonus, `ranking.${layer}.max_bonus`),
    };
  }
  return { ranking: out, flagBelow: readMinimums(cfg).search_flag };
}
