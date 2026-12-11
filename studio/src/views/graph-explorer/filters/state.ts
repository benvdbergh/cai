/**
 * Filters slice (FEAT-052). This feature owns this file, the filter step and the left panel.
 *
 * Filters live while the tab is open and are not remembered after (FEAT-052 · Open questions, default).
 * FEAT-057 reads this slice to draft a viewpoint.
 */
import type { ExplorerNode } from "../graph.ts";

/** What the "Show" switches turn on or off. */
export type ShowSwitch = "target" | "working" | "notes" | "sources" | "orphans";

/** The entry that stands for every relation without a vocabulary term. */
export const UNMAPPED_TERM = "unmapped";

export interface FiltersState {
  /** Domain ids turned off. */
  hiddenDomains: readonly string[];
  /** Entity type labels turned off. */
  hiddenTypes: readonly string[];
  /** Relation vocabulary terms turned off; `UNMAPPED_TERM` for relations without one. */
  hiddenTerms: readonly string[];
  /** Edges below this confidence leave the view (0 to 1). */
  minConfidence: number;
  /** `YYYY-MM-DD`: only edges that held on that day. Null: the current edges. */
  asOf: string | null;
  show: Readonly<Record<ShowSwitch, boolean>>;
}

export type FiltersAction =
  | { type: "filters/toggle-domain"; id: string }
  | { type: "filters/toggle-type"; id: string }
  | { type: "filters/toggle-term"; id: string }
  | { type: "filters/set-min-confidence"; value: number }
  | { type: "filters/set-as-of"; date: string | null }
  | { type: "filters/toggle-show"; id: ShowSwitch }
  /** Loosen the filters that hide this node, so a search hit can be shown (AC-052.5). */
  | { type: "filters/reveal"; node: ExplorerNode }
  | { type: "filters/reset" };

/** First load: target elements, notes and sources hidden (AC-052.4). */
export function initialFilters(): FiltersState {
  return {
    hiddenDomains: [],
    hiddenTypes: [],
    hiddenTerms: [],
    minConfidence: 0,
    asOf: null,
    show: { target: false, working: true, notes: false, sources: false, orphans: true },
  };
}

function toggle(list: readonly string[], id: string): readonly string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

function without(list: readonly string[], id: string): readonly string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : list;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function filtersReducer(state: FiltersState, action: { type: string }): FiltersState {
  const a = action as FiltersAction;
  switch (a.type) {
    case "filters/toggle-domain":
      return { ...state, hiddenDomains: toggle(state.hiddenDomains, a.id) };
    case "filters/toggle-type":
      return { ...state, hiddenTypes: toggle(state.hiddenTypes, a.id) };
    case "filters/toggle-term":
      return { ...state, hiddenTerms: toggle(state.hiddenTerms, a.id) };
    case "filters/set-min-confidence": {
      const value = Number.isFinite(a.value) ? Math.min(1, Math.max(0, a.value)) : 0;
      return value === state.minConfidence ? state : { ...state, minConfidence: value };
    }
    case "filters/set-as-of": {
      const date = a.date && DATE.test(a.date) ? a.date : null;
      return date === state.asOf ? state : { ...state, asOf: date };
    }
    case "filters/toggle-show":
      return { ...state, show: { ...state.show, [a.id]: !state.show[a.id] } };
    case "filters/reveal":
      return reveal(state, a.node);
    case "filters/reset":
      return initialFilters();
    default:
      return state;
  }
}

function reveal(state: FiltersState, node: ExplorerNode): FiltersState {
  const show = { ...state.show };
  if (node.kind === "working") show.working = true;
  if (node.kind === "note") show.notes = true;
  if (node.kind === "source") show.sources = true;
  if (node.state === "target") show.target = true;
  const next: FiltersState = {
    ...state,
    hiddenDomains: node.kind === "working" ? state.hiddenDomains : without(state.hiddenDomains, node.domain),
    hiddenTypes: node.kind === "entity" ? without(state.hiddenTypes, node.type) : state.hiddenTypes,
    show: (Object.keys(show) as ShowSwitch[]).every((key) => show[key] === state.show[key]) ? state.show : show,
  };
  return next.hiddenDomains === state.hiddenDomains && next.hiddenTypes === state.hiddenTypes && next.show === state.show
    ? state
    : next;
}

/** True when any filter differs from the first-load defaults. */
export function filtersTouched(state: FiltersState): boolean {
  const first = initialFilters();
  return (
    state.hiddenDomains.length > 0 ||
    state.hiddenTypes.length > 0 ||
    state.hiddenTerms.length > 0 ||
    state.minConfidence !== first.minConfidence ||
    state.asOf !== first.asOf ||
    (Object.keys(first.show) as ShowSwitch[]).some((key) => state.show[key] !== first.show[key])
  );
}
