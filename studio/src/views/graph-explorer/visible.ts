/**
 * The visible-graph pipeline: one pure function from the loaded graph and the explorer state
 * to what the canvas draws. Each feature adds a step in its own folder; steps run in order.
 */
import { filterStep } from "./filters/step.ts";
import type { ExplorerGraph } from "./graph.ts";
import { scopeStep } from "./local/step.ts";
import type { ExplorerState } from "./state.ts";

export type VisibleStep = (graph: ExplorerGraph, state: ExplorerState) => ExplorerGraph;

/** Filters first (FEAT-052), then the local scope walks what the filters leave (FEAT-055, AC-055.3). */
export const VISIBLE_STEPS: readonly VisibleStep[] = [filterStep, scopeStep];

/** Drop edges whose ends a step removed. */
export function closeEdges(graph: ExplorerGraph): ExplorerGraph {
  const ids = new Set(graph.nodes.map((node) => node.id));
  const edges = graph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to));
  return edges.length === graph.edges.length ? graph : { ...graph, edges };
}

export function visibleGraph(
  graph: ExplorerGraph,
  state: ExplorerState,
  steps: readonly VisibleStep[] = VISIBLE_STEPS,
): ExplorerGraph {
  let out = graph;
  for (const step of steps) out = closeEdges(step(out, state));
  return closeEdges(out);
}
