// Settings the graph write rules read from workspace.yaml (FEAT-010, FEAT-012):
// confidence thresholds (03 · Confidence), resolution and promotion (01 · Remember).
import { ConfigError } from "../errors.ts";

export interface GraphSettings {
  /** `confidence.trusted`: at or above, a core item is trusted. */
  trusted: number;
  /** `confidence.floor`: below, a core item is not created. */
  floor: number;
  /** `resolution.merge_threshold`: embedding similarity that queues a merge proposal. */
  mergeThreshold: number;
  /** `promotion.min_evidence`: distinct evidence references before a promotion candidate. */
  minEvidence: number;
  /** `promotion.min_confidence`: classifier confidence below which no candidate is made. */
  minConfidence: number;
}

export const DEFAULT_GRAPH_SETTINGS: GraphSettings = { trusted: 0.7, floor: 0.4, mergeThreshold: 0.9, minEvidence: 2, minConfidence: 0.4 };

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

/** Read the graph settings from a parsed `workspace.yaml`; missing keys take their defaults. */
export function readGraphSettings(workspace: unknown): GraphSettings {
  const cfg = obj(workspace);
  const confidence = obj(cfg.confidence);
  const resolution = obj(cfg.resolution);
  const promotion = obj(cfg.promotion);
  const d = DEFAULT_GRAPH_SETTINGS;
  const trusted = share(confidence.trusted, "confidence.trusted", d.trusted);
  const floor = share(confidence.floor, "confidence.floor", d.floor);
  if (floor > trusted) throw new GraphConfigError(`workspace.yaml: confidence.floor (${floor}) is above confidence.trusted (${trusted}).`);
  const minEvidence = promotion.min_evidence ?? d.minEvidence;
  if (typeof minEvidence !== "number" || !Number.isInteger(minEvidence) || minEvidence < 1) {
    throw new GraphConfigError(`workspace.yaml: promotion.min_evidence must be a whole number of 1 or more, not ${JSON.stringify(minEvidence)}.`);
  }
  return {
    trusted,
    floor,
    mergeThreshold: share(resolution.merge_threshold, "resolution.merge_threshold", d.mergeThreshold),
    minEvidence,
    minConfidence: share(promotion.min_confidence, "promotion.min_confidence", d.minConfidence),
  };
}
