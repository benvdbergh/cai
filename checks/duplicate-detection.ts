// Duplicate detection (01 · Health checks: duplicate entities). Two live baseline core entities
// of the same type that share a title or an alias (case and spacing ignored).
import { namesOf, nodeSubject, nodeTarget } from "../engine/health/context.ts";
import { baselineEntities } from "../engine/health/expectations.ts";
import type { HealthCheckDef, Problem } from "../engine/health/types.ts";

export const duplicateDetection: HealthCheckDef = {
  id: "duplicate-detection",
  title: "Duplicate detection",
  detail: "Core entities that share a name with another entity of the same type.",
  group: "freshness",
  run(ctx) {
    const nodes = baselineEntities(ctx);
    const byName = new Map<string, string[]>();
    for (const n of nodes) for (const name of namesOf(n)) byName.set(`${n.type}\u0000${name}`, [...(byName.get(`${n.type}\u0000${name}`) ?? []), n.id]);
    const twins = new Map<string, Set<string>>();
    for (const ids of byName.values()) {
      if (ids.length < 2) continue;
      for (const id of ids) {
        const set = twins.get(id) ?? new Set<string>();
        for (const other of ids) if (other !== id) set.add(other);
        twins.set(id, set);
      }
    }
    const problems: Problem[] = [...twins].map(([id, others]) => ({
      key: id,
      text: `${id} shares a name with ${[...others].sort().join(", ")} of the same type.`,
      target: nodeTarget(id),
    }));
    return { subjects: nodes.map(nodeSubject), problems };
  },
};
