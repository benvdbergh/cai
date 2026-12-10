// Low-confidence edges (01 · Health checks; 03 · Confidence). Current core edges of catalog
// relations below `confidence.trusted`: they wait in the review queue.
import { nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef } from "../engine/health/types.ts";

export const lowConfidenceEdges: HealthCheckDef = {
  id: "low-confidence-edges",
  title: "Low-confidence edges",
  detail: "Share of core edges below the trusted score.",
  group: "model",
  defaults: { warn: 80, fail: 60 },
  run(ctx) {
    const trusted = ctx.graph.trusted;
    return {
      subjects: ctx.catalogEdges.map((e) => {
        const from = ctx.byId.get(e.from);
        return { key: e.id, domain: from?.domain ?? null, type: from?.type ?? null };
      }),
      problems: ctx.catalogEdges
        .filter((e) => e.confidence === null || e.confidence < trusted)
        .map((e) => ({
          key: e.id,
          text: `${e.from} ${e.type} ${e.to} has confidence ${e.confidence ?? "none"}, below ${trusted}.`,
          target: nodeTarget(e.from),
        })),
    };
  },
};
