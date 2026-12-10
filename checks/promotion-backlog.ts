// Promotion backlog (01 · Health checks; 01 · Remember). Working items with a promotion
// proposal that waits in the review queue, as a share of the live working items. A rejected
// proposal only counts again once the item's evidence has grown (the review queue's rule).
import { nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem } from "../engine/health/types.ts";

export const promotionBacklog: HealthCheckDef = {
  id: "promotion-backlog",
  title: "Promotion backlog",
  detail: "Promotion candidates that wait in the review queue.",
  group: "freshness",
  defaults: { warn: 80, fail: 50 },
  run(ctx) {
    const problems: Problem[] = [];
    for (const w of ctx.working) {
      const p = w.props.promotion_proposal;
      if (typeof p !== "object" || p === null || typeof (p as Record<string, unknown>).type !== "string") continue;
      const rejectedAt = w.props.promotion_rejected_evidence;
      if (typeof rejectedAt === "number" && w.evidence.length < rejectedAt + ctx.graph.minEvidence) continue;
      problems.push({ key: w.id, text: `${w.id} (${w.title}) waits for a promotion decision as ${String((p as Record<string, unknown>).type)}.`, target: nodeTarget(w.id) });
    }
    return { subjects: ctx.working.map((w) => ({ key: w.id, domain: w.domain })), problems };
  },
};
