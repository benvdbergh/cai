// Dangling references (01 · Health checks; 03 · Validation tiers: dangling entity_id). A note's
// entity_id and related_entity_ids name live core entities.
import { isLive, nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";
import { stringList } from "../engine/ingest/parse.ts";

export const danglingReferences: HealthCheckDef = {
  id: "dangling-references",
  title: "Dangling references",
  detail: "Notes whose entity references point at no live entity.",
  group: "validity",
  run(ctx) {
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    const resolves = (id: string) => {
      const n = ctx.byId.get(id);
      return n !== undefined && n.kind === "entity" && isLive(n);
    };
    for (const n of ctx.notes) {
      const fm = n.frontMatter;
      if (!fm || n.archived || n.excluded) continue;
      const own = typeof fm.entity_id === "string" && fm.entity_id.trim() !== "" ? [fm.entity_id.trim()] : [];
      const related = stringList(fm.related_entity_ids);
      if (own.length + related.length === 0) continue;
      subjects.push({ key: n.node.id, domain: n.node.domain });
      for (const id of own) if (!resolves(id)) problems.push({ key: n.node.id, text: `${n.path} has entity_id ${id}, which points at no live entity.`, target: nodeTarget(n.node.id) });
      for (const id of related) if (!resolves(id)) problems.push({ key: n.node.id, text: `${n.path} names related entity ${id}, which points at no live entity.`, target: nodeTarget(n.node.id) });
    }
    return { subjects, problems };
  },
};
