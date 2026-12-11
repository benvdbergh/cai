/**
 * Analysis slice: path and impact (FEAT-056) while they are asked for, before a result is a highlight.
 *
 * - `picking`: the node a path starts from, while the user picks the second node.
 * - `pending`: an impact request waiting for caid. Its token tells a late answer from the current one.
 * - `message`: an answer with nothing to highlight, such as "no path matches" (AC-056.2) or
 *   "none affected" (AC-056.5).
 *
 * The result itself lives in the `highlight` slice, anchored to the node it was asked for, so there is
 * one highlight at a time and one clear (AC-056.6). A clear, a new selection or a new request empties
 * this slice too.
 */
import type { Highlight } from "../highlight/state.ts";

export interface AnalysisMessage {
  /** The node the request was for. */
  from: string;
  text: string;
}

export interface AnalysisState {
  picking: string | null;
  pending: { token: number; from: string } | null;
  message: AnalysisMessage | null;
}

export type AnalysisAction =
  | { type: "analysis/pick"; from: string }
  | { type: "analysis/cancel" }
  | { type: "analysis/pending"; from: string; token: number }
  | { type: "analysis/message"; message: AnalysisMessage; token?: number };

/** Highlight kinds that path and impact set. */
export const PATH_KIND = "path";
export const IMPACT_KIND = "impact";

const IDLE: AnalysisState = { picking: null, pending: null, message: null };

export function initialAnalysis(): AnalysisState {
  return IDLE;
}

function isIdle(state: AnalysisState): boolean {
  return state.picking === null && state.pending === null && state.message === null;
}

/** The node the slice is busy with, if any. */
function busyWith(state: AnalysisState): string | null {
  return state.picking ?? state.pending?.from ?? state.message?.from ?? null;
}

type Seen =
  | AnalysisAction
  | { type: "highlight/set"; highlight: Highlight; token?: number }
  | { type: "highlight/clear" }
  | { type: "selection/select"; id: string }
  | { type: "selection/clear" };

export function analysisReducer(state: AnalysisState, action: { type: string }): AnalysisState {
  const a = action as Seen;
  switch (a.type) {
    case "analysis/pick":
      return { picking: a.from, pending: null, message: null };
    case "analysis/cancel":
      return state.picking === null ? state : { ...state, picking: null };
    case "analysis/pending":
      return { picking: null, pending: { token: a.token, from: a.from }, message: null };
    case "analysis/message":
      return { picking: null, pending: null, message: a.message };
    case "highlight/set":
      // A path or impact result replaces whatever was asked before. Other highlights (an edge hovered
      // in the panel) pass over it and leave the request alone.
      if (a.token !== undefined || a.highlight.kind === PATH_KIND || a.highlight.kind === IMPACT_KIND) {
        return isIdle(state) ? state : IDLE;
      }
      return state;
    case "highlight/clear":
    case "selection/clear":
      return isIdle(state) ? state : IDLE;
    case "selection/select": {
      const from = busyWith(state);
      return from !== null && from !== a.id ? IDLE : state;
    }
    default:
      return state;
  }
}

/**
 * True for the answer to an impact request that is no longer waiting: cleared, replaced or moved
 * away from. The explorer reducer drops such an action whole, so it changes no slice.
 */
export function isStaleAnswer(state: AnalysisState, action: { type: string }): boolean {
  if (action.type === "analysis/pending") return false;
  const token = (action as { token?: unknown }).token;
  if (typeof token !== "number") return false;
  return state.pending?.token !== token;
}

let lastToken = 0;

/** A fresh token for an asynchronous request. */
export function nextToken(): number {
  lastToken += 1;
  return lastToken;
}
