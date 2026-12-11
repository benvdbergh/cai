/** Panel slice: the node detail panel. FEAT-053 owns this file. */

export type PanelState = Record<string, never>;

export type PanelAction = never;

export function initialPanel(): PanelState {
  return {};
}

export function panelReducer(state: PanelState, _action: { type: string }): PanelState {
  return state;
}
