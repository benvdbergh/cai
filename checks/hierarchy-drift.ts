// Hierarchy drift (01 · Health checks: folders that drift from the domain hierarchy). Along a
// domain's hierarchy relation, a child's primary note sits in its parent's folder or below it.
// Folders are a convenience (00 · Principle 3), so drift is reported, never enforced.
import { nodeTarget } from "../engine/health/context.ts";
import { meetsMinimum } from "../engine/graph/settings.ts";
import { parentFolder, withinFolder } from "../engine/paths.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";

export const hierarchyDrift: HealthCheckDef = {
  id: "hierarchy-drift",
  title: "Hierarchy drift",
  detail: "Hierarchy children whose note folder is outside their parent's folder.",
  group: "coverage",
  defaults: { warn: 80, fail: 50 },
  run(ctx) {
    const hierarchy = new Map(ctx.model.domains.filter((d) => d.hierarchy_relation).map((d) => [d.hierarchy_relation!, d.id]));
    const notePath = new Map<string, string>();
    for (const n of ctx.notes) if (n.primary && !n.archived) notePath.set(n.primary, n.path);
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    const seen = new Set<string>();
    for (const e of ctx.catalogEdges) {
      const domain = hierarchy.get(e.type);
      if (!domain || e.state === "target" || !meetsMinimum(e.confidence, ctx.graph.minimums.health)) continue;
      const child = notePath.get(e.from);
      const parent = notePath.get(e.to);
      if (child === undefined || parent === undefined || seen.has(e.from)) continue;
      seen.add(e.from);
      const node = ctx.byId.get(e.from);
      subjects.push({ key: e.from, domain, type: node?.type ?? null });
      if (!withinFolder(parentFolder(child), parentFolder(parent))) {
        problems.push({ key: e.from, text: `${e.from} is filed in ${parentFolder(child) || "(vault root)"}, outside the folder of its parent ${e.to}.`, target: nodeTarget(e.from) });
      }
    }
    return { subjects, problems };
  },
};
