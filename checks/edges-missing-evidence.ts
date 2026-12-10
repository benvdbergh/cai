// Edges without evidence (01 · Health checks). Current core edges of catalog relations with an
// empty evidence list.
import { nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef } from "../engine/health/types.ts";

export const edgesMissingEvidence: HealthCheckDef = {
  id: "edges-missing-evidence",
  title: "Edges missing evidence",
  detail: "Core edges with an empty evidence list.",
  group: "model",
  run(ctx) {
    const subject = (e: (typeof ctx.catalogEdges)[number]) => {
      const from = ctx.byId.get(e.from);
      return { key: e.id, domain: from?.domain ?? null, type: from?.type ?? null };
    };
    return {
      subjects: ctx.catalogEdges.map(subject),
      problems: ctx.catalogEdges
        .filter((e) => e.evidence.length === 0)
        .map((e) => ({ key: e.id, text: `${e.from} ${e.type} ${e.to} (${e.id}) has no evidence.`, target: nodeTarget(e.from) })),
    };
  },
};
