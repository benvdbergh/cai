/**
 * Scope slice: the whole graph or the local neighborhood around one node (FEAT-055).
 * FEAT-055 owns this file and the scope step.
 *
 * The local view centers on the selected node. Selecting another node in the local view moves
 * the center there; clearing the selection keeps the last center, so the view does not jump
 * back to the whole graph. Returning to the whole graph leaves the selection alone (AC-055.5).
 */

/** Depth range and start value: the FEAT-055 open question's default. */
export const MIN_DEPTH = 1;
export const MAX_DEPTH = 4;
export const DEFAULT_DEPTH = 2;

export interface ScopeState {
  mode: "whole" | "local";
  /** Edges walked from the center. Kept when switching back to the whole graph. */
  depth: number;
  /** The node the local view walks from; null until the local view is first used. */
  centerId: string | null;
}

export type ScopeAction =
  | { type: "scope/whole" }
  /** Show the neighborhood of `id`, or of the selected node when `id` is left out. */
  | { type: "scope/local"; id?: string }
  | { type: "scope/depth"; depth: number };

export function clampDepth(depth: number): number {
  if (!Number.isFinite(depth)) return DEFAULT_DEPTH;
  return Math.min(MAX_DEPTH, Math.max(MIN_DEPTH, Math.round(depth)));
}

/** A node named on open (another view's link) starts in its local view (AC-055.4). */
export function initialScope(centerId: string | null = null): ScopeState {
  return { mode: centerId ? "local" : "whole", depth: DEFAULT_DEPTH, centerId };
}

/**
 * Sees every explorer action. It reads `selection/select` to follow the selection, so it needs
 * the selected id for `scope/local` without an id: `explorerReducer` passes it in.
 */
export function scopeReducer(state: ScopeState, action: { type: string }, selectedId: string | null = null): ScopeState {
  const a = action as ScopeAction | { type: "selection/select"; id: string };
  switch (a.type) {
    case "scope/whole":
      return state.mode === "whole" ? state : { ...state, mode: "whole" };
    case "scope/local": {
      const center = a.id ?? selectedId ?? state.centerId;
      if (!center) return state;
      return state.mode === "local" && state.centerId === center ? state : { ...state, mode: "local", centerId: center };
    }
    case "scope/depth": {
      const depth = clampDepth(a.depth);
      return depth === state.depth ? state : { ...state, depth };
    }
    case "selection/select":
      return state.mode !== "local" || state.centerId === a.id ? state : { ...state, centerId: a.id };
    default:
      return state;
  }
}
