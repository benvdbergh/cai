import type { ExplorerGraph } from "../graph.ts";
import type { ExplorerState } from "../state.ts";

/** Filter step of the visible-graph pipeline (FEAT-052). Shows everything until filters land. */
export function filterStep(graph: ExplorerGraph, _state: ExplorerState): ExplorerGraph {
  return graph;
}
