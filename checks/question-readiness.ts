// Question readiness (01 · Health checks; 01 · Viewpoints: a viewpoint that names its question is
// measured by Question readiness). For each saved viewpoint with a question, the share of nodes
// that satisfy the expectations the viewpoint lists.
import { evaluateExpectations } from "../engine/health/expectations.ts";
import { loadExpectations, loadViewpoints } from "../engine/health/model-files.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";

export const questionReadiness: HealthCheckDef = {
  id: "question-readiness",
  title: "Question readiness",
  detail: "Share of nodes that satisfy the expectations a viewpoint's question is measured by.",
  group: "model",
  defaults: { warn: 80, fail: 50 },
  run(ctx) {
    const all = loadExpectations(ctx.workspaceDir);
    const results = evaluateExpectations(ctx, all);
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    for (const vp of loadViewpoints(ctx.workspaceDir)) {
      if (!vp.question) continue;
      const target = { kind: "viewpoint" as const, id: vp.id };
      const covering = vp.expectations.map((id) => results.get(id)).filter((r) => r !== undefined);
      if (covering.length === 0) {
        subjects.push({ key: vp.id, domain: vp.domain });
        problems.push({ key: vp.id, text: `${vp.id} asks a question that no declared expectation measures.`, target });
        continue;
      }
      const missing = new Map<string, string[]>();
      const nodes = new Map<string, { domain: string | null; type: string }>();
      for (const r of covering) {
        for (const n of r.nodes) {
          nodes.set(n.id, { domain: n.domain, type: n.type });
          if (r.failing.has(n.id)) missing.set(n.id, [...(missing.get(n.id) ?? []), r.expectation.id]);
        }
      }
      for (const [id, n] of nodes) {
        const key = `${vp.id}:${id}`;
        subjects.push({ key, domain: n.domain, type: n.type });
        const miss = missing.get(id);
        if (miss) problems.push({ key, text: `${vp.id}: ${id} misses ${miss.join(", ")}.`, target });
      }
    }
    return { subjects, problems };
  },
};
