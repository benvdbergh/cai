// Low-confidence edges (01 · Health checks; 03 · Confidence; FEAT-070). Current core edges of catalog
// relations below `minimum_confidence.health`, and unrated ones: read the score as how well the
// organization is modelled. A low value can come from thin evidence or from how the organization works.
import { nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef } from "../engine/health/types.ts";

export const lowConfidenceEdges: HealthCheckDef = {
  id: "low-confidence-edges",
  title: "Low-confidence edges",
  detail: "Share of core edges that are rated at or above the health minimum.",
  group: "model",
  defaults: { warn: 80, fail: 60 },
  run(ctx) {
    const minimum = ctx.graph.minimums.health;
    return {
      subjects: ctx.catalogEdges.map((e) => {
        const from = ctx.byId.get(e.from);
        return { key: e.id, domain: from?.domain ?? null, type: from?.type ?? null };
      }),
      problems: ctx.catalogEdges
        .filter((e) => e.confidence === null || e.confidence < minimum)
        .map((e) => ({
          key: e.id,
          text: e.confidence === null ? `${e.from} ${e.type} ${e.to} is not rated.` : `${e.from} ${e.type} ${e.to} has confidence ${e.confidence}, below ${minimum}.`,
          target: nodeTarget(e.from),
        })),
    };
  },
};
