// Viewpoint validity (01 · Health checks: viewpoints that name things that no longer exist).
// Reads the saved viewpoints in model/viewpoints/ and checks every type, relation, domain,
// expectation and node they name against the model and the graph.
import { isLive } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";
import { loadExpectations, loadViewpoints } from "../engine/health/model-files.ts";

// The viewpoint file format is not settled yet (FEAT-037), so the check reads these keys only.
const KINDS = {
  type: ["types", "entity_type", "entity_types"],
  relation: ["relations"],
  domain: ["domain", "domains"],
  node: ["nodes", "node_ids", "root"],
  expectation: ["expectations"],
} as const;

/** Every string under one of `keys`, anywhere in the document. */
function named(doc: unknown, keys: readonly string[], out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(doc)) for (const item of doc) named(item, keys, out);
  else if (typeof doc === "object" && doc !== null) {
    for (const [k, v] of Object.entries(doc)) {
      if (keys.includes(k)) {
        for (const s of Array.isArray(v) ? v : [v]) if (typeof s === "string" && s.trim() !== "") out.add(s.trim());
      }
      if (typeof v === "object" && v !== null) named(v, keys, out);
    }
  }
  return out;
}

export const viewpointValidity: HealthCheckDef = {
  id: "viewpoint-validity",
  title: "Viewpoint validity",
  detail: "Saved viewpoints that name a missing type, relation, domain, expectation or node.",
  group: "validity",
  run(ctx) {
    const exists = {
      type: new Set(ctx.model.types.map((t) => t.name)),
      relation: new Set(ctx.model.relations.map((r) => r.type)),
      domain: new Set(ctx.model.domains.map((d) => d.id)),
      expectation: new Set(loadExpectations(ctx.workspaceDir).map((e) => e.id)),
    };
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    for (const vp of loadViewpoints(ctx.workspaceDir)) {
      subjects.push({ key: vp.id, domain: vp.domain });
      const target = { kind: "viewpoint" as const, id: vp.id };
      if (vp.error) {
        problems.push({ key: vp.id, text: `${vp.file} cannot be read: ${vp.error}`, target });
        continue;
      }
      for (const kind of ["type", "relation", "domain", "expectation"] as const) {
        for (const name of named(vp.doc, KINDS[kind])) {
          if (!exists[kind].has(name)) problems.push({ key: vp.id, text: `${vp.id} names ${kind} ${name}, which the model does not have.`, target });
        }
      }
      for (const id of named(vp.doc, KINDS.node)) {
        const n = ctx.byId.get(id);
        if (!n || !isLive(n)) problems.push({ key: vp.id, text: `${vp.id} names node ${id}, which no longer exists.`, target });
      }
    }
    return { subjects, problems };
  },
};
