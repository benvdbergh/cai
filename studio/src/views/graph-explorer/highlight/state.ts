/**
 * Highlight slice: the one shared way to make part of the graph stand out.
 *
 * With no highlight set, the selection highlight applies (the selected node and its direct neighbors).
 * Path and impact (FEAT-056) and hovering an edge in the detail panel (FEAT-053) set a highlight;
 * `highlight/clear` returns to the selection highlight. Only one highlight is active at a time (AC-056.6).
 */

export interface Highlight {
  /** Who set it, such as "path", "impact" or "edge". */
  kind: string;
  /** Short text for a banner, such as "Shortest path · 3 hops". */
  label: string;
  nodes: readonly string[];
  edges: readonly string[];
}

/** Null: no highlight is set, so the selection highlight applies. */
export type HighlightState = Highlight | null;

export type HighlightAction = { type: "highlight/set"; highlight: Highlight } | { type: "highlight/clear" };

export const NO_HIGHLIGHT: HighlightState = null;

export function highlightReducer(state: HighlightState, action: { type: string }): HighlightState {
  const a = action as HighlightAction;
  switch (a.type) {
    case "highlight/set":
      return a.highlight;
    case "highlight/clear":
      return NO_HIGHLIGHT;
    default:
      return state;
  }
}
