// Working duplicates (01 · Health checks: working items that duplicate core). A live working
// node whose title or alias matches a live core entity; it should be merged into that entity.
import { namesOf, nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem } from "../engine/health/types.ts";

export const workingDuplicates: HealthCheckDef = {
  id: "working-duplicates",
  title: "Working duplicates",
  detail: "Working nodes that match a core node.",
  group: "freshness",
  run(ctx) {
    const core = new Map<string, string>();
    for (const n of ctx.entities) for (const name of namesOf(n)) if (!core.has(name)) core.set(name, n.id);
    const problems: Problem[] = [];
    for (const w of ctx.working) {
      const match = namesOf(w).map((name) => core.get(name)).find((id) => id !== undefined);
      if (match) problems.push({ key: w.id, text: `${w.id} (${w.title}) matches core node ${match}.`, target: nodeTarget(w.id) });
    }
    return { subjects: ctx.working.map((w) => ({ key: w.id, domain: w.domain })), problems };
  },
};
