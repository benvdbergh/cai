import { describe, expect, it } from "vitest";
import { explorerReducer, initialExplorerState } from "../state.ts";
import { DEFAULT_DEPTH, MAX_DEPTH, MIN_DEPTH } from "./state.ts";

describe("Scope slice", () => {
  it("starts on the whole graph at depth 2", () => {
    const start = initialExplorerState();
    expect(start.scope).toEqual({ mode: "whole", depth: DEFAULT_DEPTH, centerId: null });
    expect(DEFAULT_DEPTH).toBe(2);
  });

  // covers: AC-055.4
  it("AC-055.4 starts in the local view of a node named on open", () => {
    const start = initialExplorerState("A");
    expect(start.scope).toEqual({ mode: "local", depth: DEFAULT_DEPTH, centerId: "A" });
    expect(start.selection.selectedId).toBe("A");
  });

  it("needs a selected node to switch to the local view", () => {
    const start = initialExplorerState();
    expect(explorerReducer(start, { type: "scope/local" })).toBe(start);
    const selected = explorerReducer(start, { type: "selection/select", id: "B" });
    expect(explorerReducer(selected, { type: "scope/local" }).scope).toMatchObject({ mode: "local", centerId: "B" });
  });

  it("follows the selection in the local view and keeps the center when the selection clears", () => {
    let state = explorerReducer(initialExplorerState("A"), { type: "selection/select", id: "B" });
    expect(state.scope.centerId).toBe("B");
    state = explorerReducer(state, { type: "selection/clear" });
    expect(state.scope).toMatchObject({ mode: "local", centerId: "B" });
  });

  it("does not move the center while the whole graph shows", () => {
    let state = explorerReducer(initialExplorerState("A"), { type: "scope/whole" });
    state = explorerReducer(state, { type: "selection/select", id: "C" });
    expect(state.scope.centerId).toBe("A");
    expect(explorerReducer(state, { type: "scope/local" }).scope.centerId).toBe("C");
  });

  it("keeps the depth between 1 and 4", () => {
    const local = initialExplorerState("A");
    expect(explorerReducer(local, { type: "scope/depth", depth: 9 }).scope.depth).toBe(MAX_DEPTH);
    expect(explorerReducer(local, { type: "scope/depth", depth: 0 }).scope.depth).toBe(MIN_DEPTH);
    expect(explorerReducer(local, { type: "scope/depth", depth: 3 }).scope.depth).toBe(3);
  });

  // covers: AC-055.5
  it("AC-055.5 keeps the selection when returning to the whole graph", () => {
    const local = initialExplorerState("A");
    const whole = explorerReducer(local, { type: "scope/whole" });
    expect(whole.scope.mode).toBe("whole");
    expect(whole.selection).toBe(local.selection);
  });
});
