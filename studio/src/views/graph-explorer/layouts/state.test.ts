import { describe, expect, it } from "vitest";
import { explorerReducer, initialExplorerState } from "../state.ts";
import { layoutReducer, initialLayout, SPREAD_MAX, SPREAD_MIN } from "./state.ts";

describe("Layout slice", () => {
  // covers: AC-054.4
  it("AC-054.4 keeps the selection and the filters when the layout changes", () => {
    const start = explorerReducer(initialExplorerState(), { type: "selection/select", id: "APP-00000000-0000" });
    for (const mode of ["layers", "flat", "force-3d"] as const) {
      const next = explorerReducer(start, { type: "layout/mode", mode });
      expect(next.selection).toBe(start.selection);
      expect(next.filters).toBe(start.filters);
      expect(next.scope).toBe(start.scope);
      expect(next.highlight).toBe(start.highlight);
    }
    expect(explorerReducer(start, { type: "layout/mode", mode: "layers" }).layout.mode).toBe("layers");
  });

  it("starts in 3D force, colored by domain, with automatic labels", () => {
    expect(initialLayout()).toEqual({ mode: "force-3d", colorBy: "domain", labels: "auto", spread: 1 });
  });

  it("sets color, labels and a spread kept within its range", () => {
    let state = initialLayout();
    state = layoutReducer(state, { type: "layout/color-by", colorBy: "state" });
    state = layoutReducer(state, { type: "layout/labels", labels: "off" });
    expect(state).toMatchObject({ colorBy: "state", labels: "off" });
    expect(layoutReducer(state, { type: "layout/spread", spread: 9 }).spread).toBe(SPREAD_MAX);
    expect(layoutReducer(state, { type: "layout/spread", spread: 0 }).spread).toBe(SPREAD_MIN);
    expect(layoutReducer(state, { type: "layout/spread", spread: 1.23 }).spread).toBe(1.2);
    expect(layoutReducer(state, { type: "layout/spread", spread: 1 })).toBe(state);
  });
});
