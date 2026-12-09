// Orphan nodes (01 · Health checks). A live baseline core entity with no current, non-rejected
// edge of a catalog relation to another entity.
import { nodeSubject, nodeTarget } from "../engine/health/context.ts";
import { baselineEntities } from "../engine/health/expectations.ts";
import type { HealthCheckDef } from "../engine/health/types.ts";

export const orphanNodes: HealthCheckDef = {
  id: "orphan-nodes",
  title: "Orphan nodes",
  detail: "Core entities with no edge to another entity.",
  group: "model",
  run(ctx) {
    const linked = new Set<string>();
    for (const e of ctx.catalogEdges) {
      linked.add(e.from);
      linked.add(e.to);
    }
    const nodes = baselineEntities(ctx);
    return {
      subjects: nodes.map(nodeSubject),
      problems: nodes.filter((n) => !linked.has(n.id)).map((n) => ({ key: n.id, text: `${n.id} (${n.title}) has no edge to another entity.`, target: nodeTarget(n.id) })),
    };
  },
};
