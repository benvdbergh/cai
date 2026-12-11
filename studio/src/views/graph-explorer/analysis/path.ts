/**
 * Path (FEAT-056): the shortest path from the selected node to a second node.
 *
 * Spec default for the open question "where the path is computed": in the Studio, over the graph
 * already loaded, so it matches what is on screen. It walks what the filters leave (AC-056.2) and
 * only core edges (AC-056.3), in either direction: the question is how two nodes are connected.
 */
import { filterStep } from "../filters/step.ts";
import { nodeIndex, type ExplorerEdge, type ExplorerGraph, type ExplorerNode } from "../graph.ts";
import type { Highlight } from "../highlight/state.ts";
import type { ExplorerSlotProps } from "../slots.ts";
import { closeEdges } from "../visible.ts";
import { PATH_KIND } from "./state.ts";

export interface FoundPath {
  /** Nodes in order, from the start node to the end node. */
  nodes: string[];
  /** Edges in order: edge i links nodes i and i + 1. */
  edges: ExplorerEdge[];
}

export type PathOutcome =
  | { kind: "found"; path: FoundPath }
  /** The loaded graph links the two nodes, but not through what the filters leave. */
  | { kind: "filtered" }
  /** No core path links the two nodes in the loaded graph. */
  | { kind: "unlinked" };

export const PICK_PROMPT = (title: string) => `Pick a second node in the graph, or find it below, for the path from ${title}.`;
export const NO_PATH_FILTERED = "No path matches the current filters.";
export const NO_PATH_UNLINKED = (from: string, to: string) => `No path links ${from} and ${to} in the loaded graph.`;
export const SAME_NODE = "Pick a node other than the start node.";

export function pathLabel(hops: number): string {
  return `Shortest path · ${hops} ${hops === 1 ? "hop" : "hops"}`;
}

/** Breadth first over core edges, both directions. Null when `to` cannot be reached. */
export function shortestPath(graph: ExplorerGraph, from: string, to: string): FoundPath | null {
  const ids = new Set(graph.nodes.map((node) => node.id));
  if (!ids.has(from) || !ids.has(to)) return null;
  if (from === to) return { nodes: [from], edges: [] };
  const touching = new Map<string, ExplorerEdge[]>();
  for (const edge of graph.edges) {
    if (edge.layer !== "core" || !ids.has(edge.from) || !ids.has(edge.to)) continue;
    for (const end of [edge.from, edge.to]) {
      const list = touching.get(end) ?? [];
      list.push(edge);
      touching.set(end, list);
    }
  }
  const reached = new Map<string, { prev: string; edge: ExplorerEdge } | null>([[from, null]]);
  let frontier = [from];
  while (frontier.length > 0 && !reached.has(to)) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const edge of touching.get(id) ?? []) {
        const other = edge.from === id ? edge.to : edge.from;
        if (reached.has(other)) continue;
        reached.set(other, { prev: id, edge });
        next.push(other);
      }
    }
    frontier = next;
  }
  if (!reached.has(to)) return null;
  const nodes = [to];
  const edges: ExplorerEdge[] = [];
  for (let step = reached.get(to); step; step = reached.get(step.prev)) {
    edges.unshift(step.edge);
    nodes.unshift(step.prev);
  }
  return { nodes, edges };
}

/** What the filters leave of the loaded graph, before the local scope narrows it. */
export function filteredGraph(props: Pick<ExplorerSlotProps, "graph" | "state">): ExplorerGraph {
  return closeEdges(filterStep(props.graph, props.state));
}

export function findPath(loaded: ExplorerGraph, filtered: ExplorerGraph, from: string, to: string): PathOutcome {
  const path = shortestPath(filtered, from, to);
  if (path) return { kind: "found", path };
  return shortestPath(loaded, from, to) ? { kind: "filtered" } : { kind: "unlinked" };
}

/** One line per hop, each edge read in its own direction: `Payments Gateway —DEPENDS_ON→ Ledger Service`. */
export function hopText(edge: ExplorerEdge, byId: ReadonlyMap<string, ExplorerNode>): string {
  const title = (id: string) => byId.get(id)?.title ?? id;
  return `${title(edge.from)} —${edge.relation}→ ${title(edge.to)}`;
}

export function pathHighlight(graph: ExplorerGraph, from: string, path: FoundPath): Highlight {
  const byId = nodeIndex(graph);
  return {
    kind: PATH_KIND,
    label: pathLabel(path.edges.length),
    anchor: from,
    nodes: path.nodes,
    edges: path.edges.map((edge) => edge.id),
    rows: path.edges.map((edge) => ({ id: edge.id, text: hopText(edge, byId) })),
  };
}

/** Find the path from `from` to `to` and show it, or say why there is none. */
export function requestPath(props: ExplorerSlotProps, from: string, to: string): void {
  const { graph, dispatch } = props;
  if (from === to) {
    dispatch({ type: "analysis/message", message: { from, text: SAME_NODE } });
    return;
  }
  const outcome = findPath(graph, filteredGraph(props), from, to);
  if (outcome.kind === "found") {
    dispatch({ type: "highlight/set", highlight: pathHighlight(graph, from, outcome.path) });
    return;
  }
  const byId = nodeIndex(graph);
  const text =
    outcome.kind === "filtered"
      ? NO_PATH_FILTERED
      : NO_PATH_UNLINKED(byId.get(from)?.title ?? from, byId.get(to)?.title ?? to);
  dispatch({ type: "analysis/message", message: { from, text } });
}

/** Nodes whose title or ID contains the query, case ignored, across the loaded graph. */
export function matchNodes(graph: ExplorerGraph, query: string, except: string | null, limit = 6): ExplorerNode[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [];
  return graph.nodes
    .filter((node) => node.id !== except && (node.title.toLowerCase().includes(q) || node.id.toLowerCase().includes(q)))
    .sort((a, b) => Number(!a.title.toLowerCase().startsWith(q)) - Number(!b.title.toLowerCase().startsWith(q)) || a.title.localeCompare(b.title))
    .slice(0, limit);
}
