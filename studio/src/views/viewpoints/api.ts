import { browserCall, CaidUnreachableError, isCaidDown, type CaidCall } from "../../caid/browser.ts";
import { callOperation, type OperationArgs } from "../../caid/operations.ts";
import { CAID_DOWN_DETAIL, SAMPLES } from "../../samples.ts";
import type { ConnectionMode } from "../../ui/useCaidLoad.ts";
import { fixtureBundle } from "./fixture.ts";
import type { CatalogEntry, Domain, GraphEdge, GraphNode, Viewpoint, ViewpointBundle } from "./types.ts";

// Viewpoint operations in engine/api/ops/viewpoints.ts (FEAT-037).
export const VIEWPOINT_ROUTES = ["GET /viewpoints", "PUT /viewpoints/{id}", "DELETE /viewpoints/{id}", "POST /viewpoints/{id}/run"];

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === "string");
const text = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);

/** The viewpoint document `PUT /viewpoints/{id}` takes (engine/api/ops/viewpoints.ts). */
export type ViewpointDocument = OperationArgs<"viewpoints.save">["viewpoint"];

/** A caid viewpoint document (03 · Viewpoint definition) in the view's shape. */
export function fromCaid(raw: unknown): Viewpoint {
  const doc = rec(raw);
  const scope = rec(doc.scope);
  const where = rec(scope.where);
  const whereText = typeof where.text === "string" ? where.text : Object.entries(where).map(([k, v]) => `${k}: ${String(v)}`).join(", ");
  const positions: Record<string, [number, number]> = {};
  for (const [id, pair] of Object.entries(rec(doc.positions))) {
    if (Array.isArray(pair) && typeof pair[0] === "number" && typeof pair[1] === "number") positions[id] = [pair[0], pair[1]];
  }
  return {
    id: text(doc.id),
    title: text(doc.title),
    question: text(doc.question),
    domains: strs(scope.domains),
    types: strs(scope.types),
    relations: strs(scope.relations),
    depth: typeof scope.depth === "number" ? scope.depth : 1,
    state: scope.state === "target" || scope.state === "both" ? scope.state : "baseline",
    layer: scope.layer === "core+working" ? "core+working" : "core",
    where: whereText,
    layout: (["tree", "list", "graph", "diagram", "matrix", "heatmap"].includes(text(doc.layout)) ? doc.layout : "list") as Viewpoint["layout"],
    groupBy: (["none", "parent", "type", "domain"].includes(text(doc.group_by)) ? doc.group_by : "none") as Viewpoint["groupBy"],
    measure: text(doc.measure),
    origin: doc.origin === "agent" ? "agent" : "user",
    draft: false,
    positions,
  };
}

/** The view's viewpoint as the body of `PUT /viewpoints/{id}`. */
export function toCaid(vp: Viewpoint): ViewpointDocument {
  const match = /^(\w+)\s*:\s*(.+)$/.exec(vp.where.trim());
  const where = match ? { [match[1]!]: match[2]!.trim() } : vp.where.trim() ? { text: vp.where.trim() } : {};
  return {
    title: vp.title,
    ...(vp.question.trim() ? { question: vp.question } : {}),
    origin: vp.origin === "agent" ? "agent" : "user",
    scope: { domains: vp.domains, types: vp.types, relations: vp.relations, depth: vp.depth, state: vp.state, layer: vp.layer, where },
    layout: vp.layout,
    group_by: vp.groupBy,
    ...(vp.measure.trim() ? { measure: vp.measure.trim() } : {}),
    ...(Object.keys(vp.positions).length > 0 ? { positions: vp.positions } : {}),
  };
}

/** Build the bundle from `GET /model`, `GET /viewpoints` and a run of each viewpoint. */
export async function liveBundle(run: CaidCall): Promise<ViewpointBundle> {
  const model = rec(await callOperation(run, "model.get"));
  const types = arr(model.types).map(rec);
  const domains: Domain[] = arr(model.domains).map(rec).map((d) => ({
    id: text(d.id),
    title: text(d.title, text(d.id)),
    hierarchy: text(d.hierarchy_relation),
    types: types.filter((t) => t.domain === d.id).map((t) => text(t.name)),
  }));
  const labelOf = new Map(types.map((t) => [text(t.name), text(t.label, text(t.name))]));
  const catalog: CatalogEntry[] = arr(model.relations).map(rec).flatMap((r) =>
    strs(r.from).flatMap((from) => strs(r.to).map((to) => ({ from: labelOf.get(from) ?? from, to: labelOf.get(to) ?? to, relation: text(r.type), term: text(r.vocabulary) }))),
  );
  const viewpoints = arr(rec(await callOperation(run, "viewpoints.list")).viewpoints).map(fromCaid);
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const hierarchy = new Set(domains.map((d) => d.hierarchy).filter((h) => h !== ""));
  for (const vp of viewpoints) {
    const result = rec(await callOperation(run, "viewpoints.run", { id: vp.id }));
    for (const n of arr(result.nodes).map(rec)) {
      const props = rec(n.props);
      const numeric: Record<string, number> = {};
      for (const [k, v] of Object.entries(props)) if (typeof v === "number") numeric[k] = v;
      nodes.set(text(n.id), {
        id: text(n.id),
        name: text(n.title, text(n.id)),
        type: text(n.type_label, labelOf.get(text(n.type)) ?? text(n.type)),
        domain: text(n.domain),
        parent: nodes.get(text(n.id))?.parent ?? "",
        state: n.state === "target" ? "target" : "baseline",
        layer: n.layer === "working" ? "working" : "core",
        status: text(n.status, "active"),
        properties: numeric,
      });
    }
    for (const e of arr(result.edges).map(rec)) {
      edges.set(text(e.id), { from: text(e.from), to: text(e.to), relation: text(e.type), state: e.state === "target" ? "target" : "baseline" });
    }
  }
  // A hierarchy edge (child to parent) gives the tree layout its parent.
  for (const e of edges.values()) {
    const child = nodes.get(e.from);
    if (child && hierarchy.has(e.relation)) child.parent = e.to;
  }
  return { domains, nodes: [...nodes.values()], edges: [...edges.values()], catalog, measurePresets: [], viewpoints, live: true };
}

/** The sample bundle in the preview; without samples (samples.ts), the "caid is not running" error. */
function sampleBundle(): ViewpointBundle {
  if (!SAMPLES) throw new CaidUnreachableError(CAID_DOWN_DETAIL);
  return structuredClone(fixtureBundle);
}

/** Live when caid answers; the fixture when the view is offline or caid is down. */
export async function loadViewpointBundle(connection: ConnectionMode = "offline", call?: CaidCall): Promise<ViewpointBundle> {
  if (connection === "offline") return sampleBundle();
  try {
    return await liveBundle(call ?? browserCall);
  } catch (error) {
    if (connection === "probe" && isCaidDown(error)) return sampleBundle();
    throw error;
  }
}
