// Settings the graph rules and views read from workspace.yaml (FEAT-010, FEAT-012, FEAT-070):
// the minimum confidence of each view (03 · Confidence), the classifier's score thresholds,
// resolution and promotion (01 · Remember). Confidence is strength on an edge and relevance on an
// entity, so no confidence threshold is a graph rule (D60): each view filters by its own minimum.
import { ConfigError } from "../errors.ts";

/** The minimum confidence each view or query uses by default (FEAT-070). A minimum above 0 leaves unrated items out. */
export interface ConfidenceMinimums {
  /** `minimum_confidence.impact`: edges impact follows. */
  impact: number;
  /** `minimum_confidence.search_flag`: core nodes below it are returned flagged. Unrated nodes are not flagged. */
  search_flag: number;
  /** `minimum_confidence.explorer`: below it the explorer colours an edge as low confidence (the Studio reads it). */
  explorer: number;
  /** `minimum_confidence.health`: the low-confidence health check reports edges below it, and unrated ones. */
  health: number;
  /** `minimum_confidence.expectations`: edges an expectation counts when it sets no minimum of its own. */
  expectations: number;
}

/** The classifier's own score thresholds (FEAT-070). A score is not graph confidence. */
export interface ClassifierSettings {
  /** `classifier.min_type_score`: below it no type or domain is proposed. Was `confidence.floor`. */
  minTypeScore: number;
  /** `classifier.sure_score`: at or above it the classifier is sure ("Apply sure items"). Was `confidence.trusted`. */
  sureScore: number;
  /** `classifier.ambiguity_margin`: two candidates this close are ambiguous. Was `confidence.ambiguity_margin`. */
  ambiguityMargin: number;
  /** `classifier.auto_apply_score`: at `ingest.apply` auto, items at or above it are filed. Was `confidence.auto`. */
  autoApplyScore: number;
}

export interface GraphSettings {
  minimums: ConfidenceMinimums;
  classifier: ClassifierSettings;
  /** `resolution.merge_threshold`: embedding similarity that queues a merge proposal. */
  mergeThreshold: number;
  /** `promotion.min_evidence`: distinct evidence references before a promotion candidate. */
  minEvidence: number;
  /** `promotion.min_score`: classifier score below which no promotion candidate is made. Was `promotion.min_confidence`. */
  minScore: number;
}

export const DEFAULT_MINIMUMS: ConfidenceMinimums = { impact: 0.7, search_flag: 0.7, explorer: 0.7, health: 0.7, expectations: 0 };
export const DEFAULT_CLASSIFIER: ClassifierSettings = { minTypeScore: 0.4, sureScore: 0.7, ambiguityMargin: 0.1, autoApplyScore: 0.85 };

export const DEFAULT_GRAPH_SETTINGS: GraphSettings = {
  minimums: { ...DEFAULT_MINIMUMS },
  classifier: { ...DEFAULT_CLASSIFIER },
  mergeThreshold: 0.9,
  minEvidence: 2,
  minScore: 0.4,
};

export class GraphConfigError extends ConfigError {
  constructor(message: string) {
    super(message);
    this.name = "GraphConfigError";
  }
}

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function share(v: unknown, setting: string, fallback: number): number {
  if (v === undefined) return fallback;
  if (typeof v !== "number" || !(v >= 0 && v <= 1)) throw new GraphConfigError(`workspace.yaml: ${setting} must be a number from 0 to 1, not ${JSON.stringify(v)}.`);
  return v;
}

/** The first of `keys` (dotted paths) that is set in the document, with its value. */
function firstSet(cfg: Record<string, unknown>, keys: string[]): { key: string; value: unknown } | undefined {
  for (const key of keys) {
    const parts = key.split(".");
    let v: unknown = cfg;
    for (const p of parts) v = obj(v)[p];
    if (v !== undefined) return { key, value: v };
  }
  return undefined;
}

function read(cfg: Record<string, unknown>, keys: string[], fallback: number): number {
  const found = firstSet(cfg, keys);
  return found ? share(found.value, found.key, fallback) : fallback;
}

/**
 * Where each old key moved (FEAT-070). An old key still loads while its new key is unset: it fills
 * the settings listed here. `null` means the key no longer does anything.
 */
export const MOVED_SETTINGS: Readonly<Record<string, readonly string[] | null>> = {
  "confidence.floor": ["classifier.min_type_score"],
  "confidence.trusted": [
    "classifier.sure_score",
    "minimum_confidence.impact",
    "minimum_confidence.search_flag",
    "minimum_confidence.explorer",
    "minimum_confidence.health",
  ],
  "confidence.auto": ["classifier.auto_apply_score"],
  "confidence.ambiguity_margin": ["classifier.ambiguity_margin"],
  "promotion.min_confidence": ["promotion.min_score"],
  "promotion.auto_confidence": null,
};

/** The new keys that an old key fills, in the order `read` looks at them. */
const oldKeysFor = (key: string): string[] => Object.entries(MOVED_SETTINGS).filter(([, to]) => to?.includes(key)).map(([from]) => from);

/** One line of the settings report: an old key in workspace.yaml and where it moved (FEAT-070, AC-070.13). */
export interface MovedSetting {
  key: string;
  moved_to: string[];
  message: string;
}

/** The old keys a parsed workspace.yaml still uses, each with the settings that replace it. */
export function movedSettings(workspace: unknown): MovedSetting[] {
  const cfg = obj(workspace);
  const out: MovedSetting[] = [];
  for (const [key, to] of Object.entries(MOVED_SETTINGS)) {
    if (!firstSet(cfg, [key])) continue;
    out.push({
      key,
      moved_to: to ? [...to] : [],
      message: to
        ? `workspace.yaml: ${key} is an old key; it is now ${to.join(", ")}. It still loads while those are unset.`
        : `workspace.yaml: ${key} no longer does anything; confidence does not gate automated writes (D60).`,
    });
  }
  for (const [type, v] of Object.entries(obj(obj(cfg.promotion).per_type))) {
    if (obj(v).auto_confidence === undefined) continue;
    const key = `promotion.per_type.${type}.auto_confidence`;
    out.push({ key, moved_to: [], message: `workspace.yaml: ${key} no longer does anything; confidence does not gate automated writes (D60).` });
  }
  return out;
}

/** Read the classifier's score thresholds; an old `confidence.*` key fills a new key that is unset. */
export function readClassifierSettings(workspace: unknown): ClassifierSettings {
  const cfg = obj(workspace);
  const d = DEFAULT_CLASSIFIER;
  const pick = (key: string, fallback: number) => read(cfg, [key, ...oldKeysFor(key)], fallback);
  const minTypeScore = pick("classifier.min_type_score", d.minTypeScore);
  const sureScore = pick("classifier.sure_score", d.sureScore);
  if (minTypeScore > sureScore) throw new GraphConfigError(`workspace.yaml: classifier.min_type_score (${minTypeScore}) is above classifier.sure_score (${sureScore}).`);
  return {
    minTypeScore,
    sureScore,
    ambiguityMargin: pick("classifier.ambiguity_margin", d.ambiguityMargin),
    autoApplyScore: pick("classifier.auto_apply_score", d.autoApplyScore),
  };
}

/** Read the minimum confidence of each view; `confidence.trusted` fills a minimum that is unset. */
export function readMinimums(workspace: unknown): ConfidenceMinimums {
  const cfg = obj(workspace);
  const out = { ...DEFAULT_MINIMUMS };
  for (const name of Object.keys(out) as (keyof ConfidenceMinimums)[]) {
    const key = `minimum_confidence.${name}`;
    out[name] = read(cfg, [key, ...oldKeysFor(key)], DEFAULT_MINIMUMS[name]);
  }
  return out;
}

/** Read the graph settings from a parsed `workspace.yaml`; missing keys take their defaults. */
export function readGraphSettings(workspace: unknown): GraphSettings {
  const cfg = obj(workspace);
  const resolution = obj(cfg.resolution);
  const promotion = obj(cfg.promotion);
  const d = DEFAULT_GRAPH_SETTINGS;
  const minEvidence = promotion.min_evidence ?? d.minEvidence;
  if (typeof minEvidence !== "number" || !Number.isInteger(minEvidence) || minEvidence < 1) {
    throw new GraphConfigError(`workspace.yaml: promotion.min_evidence must be a whole number of 1 or more, not ${JSON.stringify(minEvidence)}.`);
  }
  return {
    minimums: readMinimums(cfg),
    classifier: readClassifierSettings(cfg),
    mergeThreshold: share(resolution.merge_threshold, "resolution.merge_threshold", d.mergeThreshold),
    minEvidence,
    minScore: read(cfg, ["promotion.min_score", ...oldKeysFor("promotion.min_score")], d.minScore),
  };
}

/** Whether a confidence passes a minimum (FEAT-070): with a minimum above 0, an unrated item does not. */
export function meetsMinimum(confidence: number | null | undefined, minimum: number): boolean {
  if (minimum <= 0) return true;
  return typeof confidence === "number" && confidence >= minimum;
}
