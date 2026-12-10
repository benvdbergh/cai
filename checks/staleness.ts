// Staleness (01 · Health checks: stale notes; 03: `last_modified` drives staleness, D10). An
// in-scope note not modified for longer than `health.thresholds.stale_after_days`.
import { ageInDays, inScopeNotes, nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef } from "../engine/health/types.ts";

export const staleness: HealthCheckDef = {
  id: "staleness",
  title: "Staleness",
  detail: "Core notes not modified within the staleness limit.",
  label: "not modified",
  group: "freshness",
  defaults: { warn: 80, fail: 50 },
  run(ctx) {
    const notes = inScopeNotes(ctx);
    const limit = ctx.settings.staleAfterDays;
    return {
      subjects: notes.map((n) => ({ key: n.node.id, domain: n.node.domain })),
      problems: notes
        .filter((n) => (ageInDays(n.node.last_modified, ctx.now) ?? 0) > limit)
        .map((n) => ({ key: n.node.id, text: `${n.path} not modified since ${n.node.last_modified!.slice(0, 10)}.`, target: nodeTarget(n.node.id) })),
    };
  },
};
