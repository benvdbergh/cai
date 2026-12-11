/**
 * Panel slice: the node detail panel (FEAT-053).
 *
 * `history` holds the nodes visited before the current selection, newest last, so Back can return
 * to them (AC-053.4). `report` is the panel's last message, such as the copied ID (AC-053.5).
 * Clearing the selection (closing the panel) empties both (AC-053.8).
 */

export interface PanelState {
  history: readonly string[];
  report: string | null;
}

export type PanelAction =
  | { type: "panel/visit"; from: string }
  | { type: "panel/back" }
  | { type: "panel/report"; text: string | null };

/** Back keeps this many steps. */
export const HISTORY_LIMIT = 50;

const EMPTY: PanelState = { history: [], report: null };

export function initialPanel(): PanelState {
  return EMPTY;
}

export function panelReducer(state: PanelState, action: { type: string }): PanelState {
  const a = action as PanelAction | { type: "selection/clear" } | { type: "selection/select" };
  switch (a.type) {
    case "panel/visit":
      if (state.history[state.history.length - 1] === a.from) return state;
      return { history: [...state.history, a.from].slice(-HISTORY_LIMIT), report: null };
    case "panel/back":
      return state.history.length === 0 ? state : { history: state.history.slice(0, -1), report: null };
    case "panel/report":
      return state.report === a.text ? state : { ...state, report: a.text };
    case "selection/clear":
      return state.history.length === 0 && state.report === null ? state : EMPTY;
    default:
      return state;
  }
}

/** The node Back returns to, or null. */
export function previousNode(state: PanelState): string | null {
  return state.history[state.history.length - 1] ?? null;
}
