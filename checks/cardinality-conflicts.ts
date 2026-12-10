// Cardinality conflicts (01 · Health checks; 03: cardinality evaluates within one state). A node
// has at most one current edge of a one-cardinality relation per state.
import { nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";

export const cardinalityConflicts: HealthCheckDef = {
  id: "cardinality-conflicts",
  title: "Cardinality conflicts",
  detail: "Nodes with two current edges of a relation whose cardinality is one.",
  group: "validity",
  run(ctx) {
    const one = new Set(ctx.model.relations.filter((r) => r.cardinality === "one").map((r) => r.type));
    const groups = new Map<string, { from: string; type: string; state: string; to: string[] }>();
    for (const e of ctx.catalogEdges) {
      if (!one.has(e.type)) continue;
      const state = e.state ?? "baseline";
      const key = `${e.from}|${e.type}|${state}`;
      const g = groups.get(key) ?? { from: e.from, type: e.type, state, to: [] };
      g.to.push(e.to);
      groups.set(key, g);
    }
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    for (const [key, g] of groups) {
      const node = ctx.byId.get(g.from);
      subjects.push({ key, domain: node?.domain ?? null, type: node?.type ?? null });
      if (g.to.length > 1) {
        problems.push({ key, text: `${g.from} has ${g.to.length} current ${g.type} edges in ${g.state} (${g.to.sort().join(", ")}); the cardinality is one.`, target: nodeTarget(g.from) });
      }
    }
    return { subjects, problems };
  },
};
