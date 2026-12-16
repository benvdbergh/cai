/**
 * The viewpoint run in the shared graph vocabulary (FEAT-062, FEAT-067): node cards and edge
 * views for the tree, graph and diagram layouts, and a detail panel read for an element that caid
 * cannot show, such as a staged add or a sample node.
 */
import { NO_DOMAIN_LABEL, type ChangeTone, type DetailEdge, type EdgeView, type NodeDetail, type NodeView } from "../../../graph/index.ts";
import { diagramColumns, diagramEdgesOf, diagramItems, domainTitle, graphScope, treeRows, type DiagramItem } from "../model.ts";
import type { CatalogEntry, DiagramEdit, Domain, GraphNode, NodeState, ScopeRow, Viewpoint, ViewpointBundle } from "../types.ts";

export interface Cards {
  nodes: NodeView[];
  edges: EdgeView[];
}

/** One element as a card: the name, else the ID; the type label; the domain as text. */
export function cardOf(
  element: { id: string; name: string; type: string; domain: string; state: NodeState; layer?: GraphNode["layer"]; status?: string },
  domains: Domain[],
  change?: ChangeTone,
): NodeView {
  return {
    id: element.id,
    title: element.name || element.id,
    named: element.name !== "",
    typeLabel: element.type,
    domain: element.domain || null,
    domainTitle: element.domain ? domainTitle(domains, element.domain) : NO_DOMAIN_LABEL,
    kind: element.layer === "working" ? "working" : "entity",
    layer: element.layer ?? "core",
    state: element.state,
    status: element.status ?? null,
    confidence: null,
    ...(change ? { change } : {}),
  };
}

export function lineOf(
  edge: { from: string; to: string; relation: string; state: NodeState },
  catalog: CatalogEntry[],
  change?: ChangeTone,
  id = `${edge.from}:${edge.relation}:${edge.to}`,
): EdgeView {
  return {
    id,
    relation: edge.relation,
    term: catalog.find((entry) => entry.relation === edge.relation)?.term || null,
    from: edge.from,
    to: edge.to,
    layer: "core",
    state: edge.state,
    status: null,
    confidence: null,
    ...(change ? { change } : {}),
  };
}

/** The tree rows as cards, with an edge from each parent to its child for the tree layout. */
export function treeCards(vp: Viewpoint, bundle: ViewpointBundle): Cards {
  const byId = new Map(bundle.nodes.map((node) => [node.id, node]));
  const rows = treeRows(vp, bundle);
  const shown = new Set(rows.map((row) => row.id));
  const nodes = rows.flatMap((row) => {
    const node = byId.get(row.id);
    return node ? [cardOf(node, bundle.domains)] : [];
  });
  const edges = rows.flatMap((row) => {
    const node = byId.get(row.id);
    if (!node || !shown.has(node.parent)) return [];
    const relation = bundle.domains.find((domain) => domain.id === node.domain)?.hierarchy ?? "";
    return [lineOf({ from: node.parent, to: node.id, relation, state: node.state }, bundle.catalog)];
  });
  return { nodes, edges };
}

export function graphCards(vp: Viewpoint, bundle: ViewpointBundle): Cards {
  const scope = graphScope(vp, bundle);
  return {
    nodes: scope.nodes.map((node) => cardOf(node, bundle.domains)),
    edges: scope.edges.map((edge) => lineOf(edge, bundle.catalog)),
  };
}

export interface DiagramCards extends Cards {
  items: DiagramItem[];
  columns: Map<string, number>;
}

/** The diagram's cards in column order: by domain in the model's order, then type, then name. */
export function diagramCards(vp: Viewpoint, bundle: ViewpointBundle, edit: DiagramEdit, rows: ScopeRow[]): DiagramCards {
  const items = diagramItems(edit, rows);
  const columns = diagramColumns(items, bundle.domains);
  const ordered = [...items].sort(
    (a, b) => (columns.get(a.id) ?? 0) - (columns.get(b.id) ?? 0) || a.type.localeCompare(b.type) || a.name.localeCompare(b.name),
  );
  const edges = [
    ...diagramEdgesOf(vp, bundle).map((edge) => lineOf(edge, bundle.catalog)),
    ...edit.addedEdges.map((edge) =>
      lineOf({ ...edge, state: "baseline" }, bundle.catalog, edge.applied ? undefined : "added", `new:${edge.from}:${edge.relation}:${edge.to}`),
    ),
  ];
  return { items, columns, nodes: ordered.map((item) => cardOf(item, bundle.domains, item.change)), edges };
}

/** What the detail panel shows for a drawn element without a caid read: its card and its drawn edges. */
export function localDetail(id: string, cards: Cards): NodeDetail | null {
  const byId = new Map(cards.nodes.map((node) => [node.id, node]));
  const node = byId.get(id);
  if (!node) return null;
  const edges: DetailEdge[] = cards.edges.flatMap((edge) => {
    if (edge.from !== id && edge.to !== id) return [];
    const other = byId.get(edge.from === id ? edge.to : edge.from);
    if (!other) return [];
    return [{ ...edge, direction: edge.from === id ? ("out" as const) : ("in" as const), other, evidence: null, validFrom: null }];
  });
  return { node, summary: null, evidenceCount: null, edges, notes: [], sources: [], readings: new Map() };
}

/** The saved or moved positions as the canvas takes them: the coordinates the file stores, unchanged. */
export function pinnedPositions(points: Record<string, { x: number; y: number }>): Map<string, { x: number; y: number }> {
  return new Map(Object.entries(points));
}
