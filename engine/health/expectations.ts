// Evaluate expectations (03 · Expectations): nodes of type X reach at least N nodes of type Y
// along a path of up to three relations. Only current, confident, unrejected baseline edges count,
// and an expectation evaluates within one state (D12): here the baseline.
import type { StoredNode } from "../store/index.ts";
import type { Expectation } from "./model-files.ts";
import type { CheckContext } from "./types.ts";

export interface ExpectationResult {
  expectation: Expectation;
  /** Baseline nodes of the `for` type. */
  nodes: StoredNode[];
  /** Ids of the nodes that fall short. */
  failing: Set<string>;
}

export const baselineEntities = (ctx: CheckContext) => ctx.entities.filter((n) => n.state !== "target");

export function evaluateExpectations(ctx: CheckContext, expectations: Expectation[]): Map<string, ExpectationResult> {
  // Each step follows the relation in either direction, so a path can be written from either end.
  const adjacent = new Map<string, Map<string, Set<string>>>();
  const link = (rel: string, a: string, b: string) => {
    const byNode = adjacent.get(rel) ?? new Map<string, Set<string>>();
    adjacent.set(rel, byNode);
    const set = byNode.get(a) ?? new Set<string>();
    set.add(b);
    byNode.set(a, set);
  };
  for (const e of ctx.catalogEdges) {
    if (e.state === "target" || e.confidence === null || e.confidence < ctx.graph.trusted) continue;
    link(e.type, e.from, e.to);
    link(e.type, e.to, e.from);
  }
  const live = new Map(baselineEntities(ctx).map((n) => [n.id, n]));
  const out = new Map<string, ExpectationResult>();
  for (const x of expectations) {
    const nodes = [...live.values()].filter((n) => n.type === x.for);
    const failing = new Set<string>();
    for (const n of nodes) {
      let frontier = new Set([n.id]);
      for (const rel of x.path) {
        const next = new Set<string>();
        for (const id of frontier) for (const to of adjacent.get(rel)?.get(id) ?? []) if (to !== n.id && live.has(to)) next.add(to);
        frontier = next;
      }
      const reached = [...frontier].filter((id) => live.get(id)?.type === x.to).length;
      if (reached < x.min) failing.add(n.id);
    }
    out.set(x.id, { expectation: x, nodes, failing });
  }
  return out;
}
