/**
 * Layout of the hierarchy view (FEAT-066): ELK.js lays out the elements on hierarchy edges, and the
 * elements with no hierarchy edge go in a grid below them, not in one wide row (AC-066.9).
 */
import { fixedLayout, type LayoutKind, type LayoutService, type PlacedNode } from "../../graph/index.ts";

const GRID_GAP = 48;

/** A tree with mrtree; the layered layout when an element has two parents (03: hierarchies need not be clean trees). */
export function hierarchyLayoutKind(edges: readonly { child: string }[]): LayoutKind {
  const children = edges.map((edge) => edge.child);
  return new Set(children).size < children.length ? "layered" : "mrtree";
}

export function hierarchyLayout(base: LayoutService): LayoutService {
  return {
    async layout(request) {
      const linked = new Set(request.edges.flatMap((edge) => [edge.source, edge.target]));
      const tree = request.nodes.filter((node) => linked.has(node.id));
      const loose = request.nodes.filter((node) => !linked.has(node.id));
      const result = tree.length > 0 ? await base.layout({ ...request, nodes: tree }) : { nodes: [], ran: "fixed" as const, failed: false };
      const top = result.nodes.length === 0 ? 0 : Math.max(...result.nodes.map((node) => node.position.y + node.height)) + GRID_GAP;
      const grid = fixedLayout("grid", loose).map((node) => ({ ...node, position: { x: node.position.x, y: node.position.y + top } }));
      const placed = new Map<string, PlacedNode>([...result.nodes, ...grid].map((node) => [node.id, node]));
      return { ...result, nodes: request.nodes.flatMap((node) => placed.get(node.id) ?? []) };
    },
  };
}
