/** Filters slice. FEAT-052 (filters and search) owns this file and the filter step. */

export type FiltersState = Record<string, never>;

export type FiltersAction = never;

export function initialFilters(): FiltersState {
  return {};
}

export function filtersReducer(state: FiltersState, _action: { type: string }): FiltersState {
  return state;
}
