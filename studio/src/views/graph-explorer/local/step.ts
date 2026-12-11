import type { ExplorerGraph } from "../graph.ts";
import type { ExplorerState } from "../state.ts";

/**
 * Node ids within `depth` edges of `centerId`, walking edges in both directions.
 * Empty when the center is not in the graph.
 */
export function neighborhood(graph: Pick<ExplorerGraph, "nodes" | "edges">, centerId: string, depth: number): Set<string> {
  if (!graph.nodes.some((node) => node.id === centerId)) return new Set();
  const adjacent = new Map<string, string[]>();
  const link = (from: string, to: string) => {
    const list = adjacent.get(from);
    if (list) list.push(to);
    else adjacent.set(from, [to]);
  };
  for (const edge of graph.edges) {
    link(edge.from, edge.to);
    link(edge.to, edge.from);
  }
  const seen = new Set([centerId]);
  let frontier = [centerId];
  for (let step = 0; step < depth && frontier.length > 0; step++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const other of adjacent.get(id) ?? []) {
        if (seen.has(other)) continue;
        seen.add(other);
        next.push(other);
      }
    }
    frontier = next;
  }
  return seen;
}

/**
 * Scope step of the visible-graph pipeline (FEAT-055). Runs after the filter step, so the walk
 * only follows edges the filters leave and nodes reachable only through a hidden edge drop out
 * (AC-055.3). The whole graph passes through unchanged.
 */
export function scopeStep(graph: ExplorerGraph, state: ExplorerState): ExplorerGraph {
  const { mode, centerId, depth } = state.scope;
  if (mode !== "local" || !centerId) return graph;
  const keep = neighborhood(graph, centerId, depth);
  return { ...graph, nodes: graph.nodes.filter((node) => keep.has(node.id)) };
}
