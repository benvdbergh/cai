// Note coverage (01 · Health checks: notes linked to an entity). In-scope notes are resolved when
// they are linked to an entity or ignored by decision (00 · What success looks like).
import { inScopeNotes, nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef } from "../engine/health/types.ts";

export const noteCoverage: HealthCheckDef = {
  id: "note-coverage",
  title: "Note coverage",
  detail: "Share of in-scope notes linked to an entity or ignored by decision.",
  group: "coverage",
  run(ctx) {
    const notes = inScopeNotes(ctx);
    return {
      subjects: notes.map((n) => ({ key: n.node.id, domain: n.node.domain })),
      problems: notes
        .filter((n) => n.describes.length === 0 && !n.ignored)
        .map((n) => ({ key: n.node.id, text: `${n.path} is not linked to an entity and not ignored.`, target: nodeTarget(n.node.id) })),
    };
  },
};
