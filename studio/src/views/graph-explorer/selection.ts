/** Selection slice (FEAT-045): the selected node and the hovered node. */

export interface SelectionState {
  selectedId: string | null;
  hoverId: string | null;
}

export type SelectionAction =
  | { type: "selection/select"; id: string }
  | { type: "selection/clear" }
  | { type: "selection/hover"; id: string | null };

export function initialSelection(selectedId: string | null = null): SelectionState {
  return { selectedId, hoverId: null };
}

export function selectionReducer(state: SelectionState, action: { type: string }): SelectionState {
  const a = action as SelectionAction;
  switch (a.type) {
    case "selection/select":
      return state.selectedId === a.id ? state : { ...state, selectedId: a.id };
    case "selection/clear":
      return state.selectedId === null ? state : { ...state, selectedId: null };
    case "selection/hover":
      return state.hoverId === a.id ? state : { ...state, hoverId: a.id };
    default:
      return state;
  }
}
