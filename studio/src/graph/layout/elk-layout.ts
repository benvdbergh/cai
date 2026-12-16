import type { ELK, ElkNode, LayoutOptions } from "elkjs/lib/elk-api";

/**
 * A node as React Flow holds it: flat, with an optional `parentId` for a compound parent. A
 * `partition` puts the node in an ELK layered partition: lower partitions come first.
 */
export type FlatNode = { id: string; parentId?: string; width: number; height: number; partition?: number };
export type FlatEdge = { id: string; source: string; target: string };
/** `position` is relative to the parent, as React Flow expects for a node with `parentId`. */
export type PlacedNode = { id: string; position: { x: number; y: number }; width: number; height: number };

/**
 * Lay out flat nodes with ELK. ELK takes the `parentId` tree as nested children and sizes each
 * parent to fit them. All edges sit on the root, which `elk.hierarchyHandling: INCLUDE_CHILDREN`
 * needs for edges that cross a parent. Returns the nodes in input order, so a parent that comes
 * before its children (a React Flow rule) still does.
 */
export async function elkLayout(
  elk: Pick<ELK, "layout">,
  nodes: readonly FlatNode[],
  edges: readonly FlatEdge[],
  layoutOptions: LayoutOptions,
): Promise<PlacedNode[]> {
  const byId = new Map<string, ElkNode>();
  for (const node of nodes) {
    const partition = node.partition === undefined ? {} : { layoutOptions: { "elk.partitioning.partition": String(node.partition) } };
    byId.set(node.id, { id: node.id, width: node.width, height: node.height, ...partition });
  }
  const partitioned = nodes.some((node) => node.partition !== undefined);
  const root: ElkNode = {
    id: "__root__",
    layoutOptions: partitioned ? { ...layoutOptions, "elk.partitioning.activate": "true" } : layoutOptions,
    children: [],
    edges: [],
  };
  for (const node of nodes) {
    const parent = node.parentId === undefined ? root : byId.get(node.parentId);
    if (!parent) throw new Error(`Node ${node.id} names a missing parent ${node.parentId}.`);
    (parent.children ??= []).push(byId.get(node.id)!);
  }
  root.edges = edges.map((edge) => ({ id: edge.id, sources: [edge.source], targets: [edge.target] }));

  const placed = new Map<string, PlacedNode>();
  const collect = (node: ElkNode) => {
    for (const child of node.children ?? []) {
      placed.set(child.id, {
        id: child.id,
        position: { x: child.x ?? 0, y: child.y ?? 0 },
        width: child.width ?? 0,
        height: child.height ?? 0,
      });
      collect(child);
    }
  };
  collect(await elk.layout(root));
  return nodes.map((node) => placed.get(node.id)!);
}
