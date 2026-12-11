import type { ExplorerGraph } from "../graph.ts";
import type { ExplorerState } from "../state.ts";

/** Scope step of the visible-graph pipeline (FEAT-055). Runs after the filter step. Whole graph for now. */
export function scopeStep(graph: ExplorerGraph, _state: ExplorerState): ExplorerGraph {
  return graph;
}
