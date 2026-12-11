/**
 * Highlight slice: the one shared way to make part of the graph stand out.
 *
 * With no highlight set, the selection highlight applies (the selected node and its direct neighbors).
 * Path and impact (FEAT-056) and hovering an edge in the detail panel (FEAT-053) set a highlight;
 * `highlight/clear` returns to the selection highlight. Only one highlight is active at a time (AC-056.6).
 * A highlight with an `anchor` belongs to that node: selecting another node, or none, clears it.
 */

/** One line of a highlight's result list, such as a hop of a path or an affected node. */
export interface HighlightRow {
  /** Stable key: the edge of a hop, or the affected node. */
  id: string;
  text: string;
}

export interface Highlight {
  /** Who set it, such as "path", "impact" or "edge". */
  kind: string;
  /** Short text for a banner, such as "Shortest path · 3 hops". */
  label: string;
  nodes: readonly string[];
  edges: readonly string[];
  /** The node the highlight was asked for. Moving the selection away clears it. */
  anchor?: string;
  /** The result, line by line, for the banner (FEAT-056). */
  rows?: readonly HighlightRow[];
}

/** Null: no highlight is set, so the selection highlight applies. */
export type HighlightState = Highlight | null;

/**
 * `token` marks the answer to an asynchronous request, such as impact from caid. The explorer drops
 * it when that request is no longer the one waiting (see `analysis/state.ts`).
 */
export type HighlightAction =
  | { type: "highlight/set"; highlight: Highlight; token?: number }
  | { type: "highlight/clear" };

export const NO_HIGHLIGHT: HighlightState = null;

export function highlightReducer(state: HighlightState, action: { type: string }): HighlightState {
  const a = action as HighlightAction | { type: "selection/select"; id: string } | { type: "selection/clear" };
  switch (a.type) {
    case "highlight/set":
      return a.highlight;
    case "highlight/clear":
      return NO_HIGHLIGHT;
    case "selection/select":
      return state?.anchor !== undefined && state.anchor !== a.id ? NO_HIGHLIGHT : state;
    case "selection/clear":
      return state?.anchor !== undefined ? NO_HIGHLIGHT : state;
    default:
      return state;
  }
}
