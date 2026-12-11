import { directNeighbors, type ExplorerGraph } from "../graph.ts";
import type { ExplorerState } from "../state.ts";

/** The nodes and edges that stand out; everything else is dimmed. Null means nothing is dimmed. */
export interface Emphasis {
  nodes: ReadonlySet<string>;
  edges: ReadonlySet<string>;
}

/**
 * A set highlight wins. Otherwise the selected node and its direct neighbors stand out (AC-045.16),
 * counted over the visible graph so hidden neighbors do not count.
 */
export function emphasis(visible: ExplorerGraph, state: ExplorerState): Emphasis | null {
  const highlight = state.highlight;
  if (highlight !== null) {
    return { nodes: new Set(highlight.nodes), edges: new Set(highlight.edges) };
  }
  const id = state.selection.selectedId;
  if (!id || !visible.nodes.some((node) => node.id === id)) return null;
  return directNeighbors(visible.edges, id);
}
