import { describe, expect, it } from "vitest";
import { explorerReducer, initialExplorerState } from "../state.ts";
import { HISTORY_LIMIT, initialPanel, panelReducer, previousNode } from "./state.ts";

describe("Panel state", () => {
  // covers: AC-053.4
  it("AC-053.4 remembers visited nodes and steps back", () => {
    let state = panelReducer(initialPanel(), { type: "panel/visit", from: "A" } as never);
    state = panelReducer(state, { type: "panel/visit", from: "B" } as never);
    expect(previousNode(state)).toBe("B");
    state = panelReducer(state, { type: "panel/back" });
    expect(previousNode(state)).toBe("A");
    state = panelReducer(state, { type: "panel/back" });
    expect(previousNode(state)).toBeNull();
    expect(panelReducer(state, { type: "panel/back" })).toBe(state);
  });

  it("keeps a bounded history and clears the report on a move", () => {
    let state = panelReducer(initialPanel(), { type: "panel/report", text: "Copied X." } as never);
    expect(state.report).toBe("Copied X.");
    for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) state = panelReducer(state, { type: "panel/visit", from: `N${i}` } as never);
    expect(state.history).toHaveLength(HISTORY_LIMIT);
    expect(state.report).toBeNull();
  });

  // covers: AC-053.8
  it("AC-053.8 forgets history and report when the selection clears", () => {
    let state = initialExplorerState("A");
    state = explorerReducer(state, { type: "panel/visit", from: "Z" });
    state = explorerReducer(state, { type: "panel/report", text: "hi" });
    const cleared = explorerReducer(state, { type: "selection/clear" });
    expect(cleared.selection.selectedId).toBeNull();
    expect(cleared.panel).toEqual(initialPanel());
  });
});
