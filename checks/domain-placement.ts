// Domain placement (01 · Health checks: notes under the right domain root). A note that is the
// primary note of an entity belongs under the root of that entity's domain (01 · Ingest).
import { nodeTarget } from "../engine/health/context.ts";
import { withinFolder } from "../engine/paths.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";

export const domainPlacement: HealthCheckDef = {
  id: "domain-placement",
  title: "Domain placement",
  detail: "Share of primary entity notes under their entity's domain root.",
  group: "coverage",
  run(ctx) {
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    for (const n of ctx.notes) {
      if (n.archived || n.excluded || !n.primary) continue;
      const entity = ctx.byId.get(n.primary);
      const domain = entity?.domain;
      const root = domain ? ctx.domainRoots.get(domain) : undefined;
      if (!entity || !domain || root === undefined) continue;
      subjects.push({ key: n.node.id, domain, type: entity.type });
      if (!withinFolder(n.path, root)) {
        problems.push({ key: n.node.id, text: `${n.path} describes ${entity.id} but is outside the ${domain} root ${root || "(vault root)"}.`, target: nodeTarget(n.node.id) });
      }
    }
    return { subjects, problems };
  },
};
