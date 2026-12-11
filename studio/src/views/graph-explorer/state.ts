/**
 * Explorer state: one reducer made of named slices.
 *
 * Each slice lives in its feature's folder and is owned by that feature:
 * selection (FEAT-045), filters (FEAT-052), panel (FEAT-053), layout (FEAT-054),
 * scope (FEAT-055), highlight (shared; path and impact from FEAT-056) and analysis (FEAT-056).
 * Every slice reducer sees every action and ignores the ones it does not know.
 */
import { analysisReducer, initialAnalysis, isStaleAnswer, type AnalysisAction, type AnalysisState } from "./analysis/state.ts";
import { filtersReducer, initialFilters, type FiltersAction, type FiltersState } from "./filters/state.ts";
import { highlightReducer, NO_HIGHLIGHT, type HighlightAction, type HighlightState } from "./highlight/state.ts";
import { initialLayout, layoutReducer, type LayoutAction, type LayoutState } from "./layouts/state.ts";
import { initialScope, scopeReducer, type ScopeAction, type ScopeState } from "./local/state.ts";
import { initialPanel, panelReducer, type PanelAction, type PanelState } from "./panel/state.ts";
import { initialSelection, selectionReducer, type SelectionAction, type SelectionState } from "./selection.ts";

export interface ExplorerState {
  selection: SelectionState;
  filters: FiltersState;
  layout: LayoutState;
  scope: ScopeState;
  highlight: HighlightState;
  panel: PanelState;
  analysis: AnalysisState;
}

export type ExplorerAction =
  | SelectionAction
  | FiltersAction
  | LayoutAction
  | ScopeAction
  | HighlightAction
  | PanelAction
  | AnalysisAction;

export type ExplorerDispatch = (action: ExplorerAction) => void;

export function initialExplorerState(selectedId: string | null = null): ExplorerState {
  return {
    selection: initialSelection(selectedId),
    filters: initialFilters(),
    layout: initialLayout(),
    scope: initialScope(selectedId),
    highlight: NO_HIGHLIGHT,
    panel: initialPanel(),
    analysis: initialAnalysis(),
  };
}

export function explorerReducer(state: ExplorerState, action: ExplorerAction): ExplorerState {
  // A late answer to a request the user has since cleared or replaced changes nothing (AC-056.6).
  if (isStaleAnswer(state.analysis, action)) return state;
  const next: ExplorerState = {
    selection: selectionReducer(state.selection, action),
    filters: filtersReducer(state.filters, action),
    layout: layoutReducer(state.layout, action),
    scope: scopeReducer(state.scope, action, state.selection.selectedId),
    highlight: highlightReducer(state.highlight, action),
    panel: panelReducer(state.panel, action),
    analysis: analysisReducer(state.analysis, action),
  };
  const same = (Object.keys(next) as (keyof ExplorerState)[]).every((key) => next[key] === state[key]);
  return same ? state : next;
}
