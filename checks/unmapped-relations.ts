// Unmapped relations (01 · Health checks: relations without a vocabulary term; 03 · Relation
// vocabulary). Unmapped relations work, but impact and the vocabulary-based queries skip them.
import type { HealthCheckDef } from "../engine/health/types.ts";

export const unmappedRelations: HealthCheckDef = {
  id: "unmapped-relations",
  title: "Unmapped relations",
  detail: "Catalog relations with no vocabulary term.",
  group: "model",
  run(ctx) {
    const unmapped = new Set(ctx.model.unmapped);
    const domainOf = new Map(ctx.model.types.map((t) => [t.name, t.domain]));
    const subjects = ctx.model.relations.map((r) => ({ key: r.type, domain: domainOf.get(r.from[0] ?? "") ?? null }));
    return {
      subjects,
      problems: ctx.model.relations.filter((r) => unmapped.has(r.type)).map((r) => ({ key: r.type, text: `Relation ${r.type} has no vocabulary term.`, target: null })),
    };
  },
};
