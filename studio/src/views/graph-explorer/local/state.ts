/** Scope slice: whole graph or a local neighborhood. FEAT-055 owns this file and the scope step. */

export interface ScopeState {
  mode: "whole";
}

export type ScopeAction = never;

export function initialScope(): ScopeState {
  return { mode: "whole" };
}

export function scopeReducer(state: ScopeState, _action: { type: string }): ScopeState {
  return state;
}
