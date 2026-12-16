// Baseline and target (FEAT-011; 03 · Baseline and target, Realization). The state rules on
// writing an edge live in proposeEdge; this module holds realization, which a person confirms.
import type { ModelLoadResult } from "../model/load.ts";
import type { Store } from "../store/index.ts";
import { currentRivals, EdgeError } from "./edges.ts";

export interface RealizeResult {
  kind: "node" | "edge";
  id: string;
  /** The moment the element became baseline; an edge's new `valid_from`. */
  at: string;
  /** Baseline edges the realized edge replaced (cardinality one). */
  superseded: string[];
}

/**
 * Flip a target node or edge to baseline (03 · Realization). The engine stamps the moment;
 * nobody enters a date. A realized edge supersedes the current baseline edge it replaces when
 * its relation has cardinality one. An edge cannot become baseline while an endpoint is target.
 */
export async function realize(store: Store, model: ModelLoadResult, id: string, at = new Date().toISOString()): Promise<RealizeResult> {
  // One transaction: the realized edge and the baseline edge it replaces change together.
  return store.graph.atomic(() => realizeIn(store, model, id, at));
}

async function realizeIn(store: Store, model: ModelLoadResult, id: string, at: string): Promise<RealizeResult> {
  const edge = await store.graph.getEdge(id);
  if (edge) {
    if (edge.layer !== "core" || edge.state !== "target" || edge.valid_to !== null) throw new EdgeError("not-target", `Edge "${id}" is not a current target edge.`);
    if (edge.status === "rejected") throw new EdgeError("not-current", `Edge "${id}" is rejected; a rejected edge is not realized.`);
    const ends = await store.graph.getNodes([edge.from, edge.to]);
    const target = ends.find((n) => n.state === "target");
    if (target) throw new EdgeError("endpoint-is-target", `Edge "${id}" cannot become baseline while ${target.id} is a target node; realize the node first.`);
    const superseded =
      model.relations.find((r) => r.type === edge.type)?.cardinality === "one" ? (await currentRivals(store, { ...edge, state: "baseline" })).map((e) => e.id) : [];
    await store.graph.updateEdge(id, { state: "baseline", valid_from: at, props: superseded.length > 0 ? { supersedes: superseded[0], replaces: superseded[0] } : undefined });
    for (const old of superseded) await store.graph.updateEdge(old, { valid_to: at, props: { superseded_by: id } });
    return { kind: "edge", id, at, superseded };
  }
  const node = await store.graph.getNode(id);
  if (!node) throw new EdgeError("not-found", `There is no node or edge "${id}".`);
  if (node.layer !== "core" || node.kind !== "entity" || node.state !== "target") throw new EdgeError("not-target", `Node "${id}" is not a target node.`);
  await store.graph.updateNode(id, { state: "baseline", last_modified: at });
  return { kind: "node", id, at, superseded: [] };
}
