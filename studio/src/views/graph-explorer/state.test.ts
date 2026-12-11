import { describe, expect, it } from "vitest";
import { explorerReducer, initialExplorerState } from "./state.ts";

describe("Explorer state", () => {
  it("has one named slice per feature", () => {
    expect(Object.keys(initialExplorerState()).sort()).toEqual(
      ["analysis", "filters", "highlight", "layout", "panel", "scope", "selection"].sort(),
    );
  });

  it("selects, hovers and clears without touching other slices", () => {
    const start = initialExplorerState();
    const selected = explorerReducer(start, { type: "selection/select", id: "APP-00000000-0000" });
    expect(selected.selection.selectedId).toBe("APP-00000000-0000");
    expect(selected.filters).toBe(start.filters);
    expect(selected.highlight).toBe(start.highlight);
    const hovered = explorerReducer(selected, { type: "selection/hover", id: "X" });
    expect(hovered.selection.hoverId).toBe("X");
    expect(explorerReducer(hovered, { type: "selection/clear" }).selection.selectedId).toBeNull();
  });

  it("keeps the same state object when an action changes nothing", () => {
    const start = initialExplorerState();
    expect(explorerReducer(start, { type: "selection/clear" })).toBe(start);
    expect(explorerReducer(start, { type: "highlight/clear" })).toBe(start);
  });

  it("sets one highlight at a time and clears it", () => {
    const start = initialExplorerState("A");
    const path = explorerReducer(start, {
      type: "highlight/set",
      highlight: { kind: "path", label: "Path", nodes: ["A", "B"], edges: ["E1"] },
    });
    const impact = explorerReducer(path, {
      type: "highlight/set",
      highlight: { kind: "impact", label: "Impact", nodes: ["A"], edges: [] },
    });
    expect(impact.highlight?.kind).toBe("impact");
    const cleared = explorerReducer(impact, { type: "highlight/clear" });
    expect(cleared.highlight).toBeNull();
    expect(cleared.selection.selectedId).toBe("A");
  });
});
