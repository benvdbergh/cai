// Expectations (01 · Health checks; 03 · Expectations). One subject per node and expectation it
// is measured by; the share that satisfies its expectation.
import { nodeTarget } from "../engine/health/context.ts";
import { evaluateExpectations } from "../engine/health/expectations.ts";
import { loadExpectations } from "../engine/health/model-files.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";

export const expectations: HealthCheckDef = {
  id: "expectations",
  title: "Expectations",
  detail: "Share of nodes that satisfy the expectations of their type.",
  group: "model",
  defaults: { warn: 80, fail: 50 },
  run(ctx) {
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    for (const r of evaluateExpectations(ctx, loadExpectations(ctx.workspaceDir)).values()) {
      const x = r.expectation;
      for (const n of r.nodes) {
        const key = `${x.id}:${n.id}`;
        subjects.push({ key, domain: n.domain, type: n.type });
        if (r.failing.has(n.id)) {
          problems.push({ key, text: `${n.id} reaches fewer than ${x.min} ${x.to} along ${x.path.join(", ")} (expectation ${x.id}).`, target: nodeTarget(n.id) });
        }
      }
    }
    return { subjects, problems };
  },
};
