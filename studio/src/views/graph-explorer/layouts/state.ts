/** Layout slice: layout and display settings. FEAT-054 owns this file. */

export interface LayoutState {
  mode: "force-3d";
}

export type LayoutAction = never;

export function initialLayout(): LayoutState {
  return { mode: "force-3d" };
}

export function layoutReducer(state: LayoutState, _action: { type: string }): LayoutState {
  return state;
}
