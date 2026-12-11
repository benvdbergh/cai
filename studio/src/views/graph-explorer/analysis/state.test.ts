import { describe, expect, it } from "vitest";
import { explorerReducer, initialExplorerState, type ExplorerState } from "../state.ts";

const PATH = { kind: "path", label: "Shortest path · 1 hop", anchor: "A", nodes: ["A", "B"], edges: ["ab"] };

function withPath(): ExplorerState {
  return explorerReducer(initialExplorerState("A"), { type: "highlight/set", highlight: PATH });
}

describe("Analysis slice (FEAT-056)", () => {
  it("AC-056.6: clearing a highlight returns to the selection highlight", () => {
    const cleared = explorerReducer(withPath(), { type: "highlight/clear" });
    expect(cleared.highlight).toBeNull();
    expect(cleared.selection.selectedId).toBe("A");
  });

  it("AC-056.6: one highlight at a time: impact replaces a path", () => {
    const impact = explorerReducer(withPath(), {
      type: "highlight/set",
      highlight: { kind: "impact", label: "Impact", anchor: "A", nodes: ["A", "C"], edges: [] },
    });
    expect(impact.highlight?.kind).toBe("impact");
  });

  it("drops a path or impact when the selection moves to another node or closes", () => {
    expect(explorerReducer(withPath(), { type: "selection/select", id: "A" }).highlight?.kind).toBe("path");
    expect(explorerReducer(withPath(), { type: "selection/select", id: "B" }).highlight).toBeNull();
    expect(explorerReducer(withPath(), { type: "selection/clear" }).highlight).toBeNull();
  });

  it("keeps a highlight without an anchor when the selection moves", () => {
    const edge = explorerReducer(initialExplorerState("A"), {
      type: "highlight/set",
      highlight: { kind: "edge", label: "Edge", nodes: ["A", "B"], edges: ["ab"] },
    });
    expect(explorerReducer(edge, { type: "selection/select", id: "B" }).highlight?.kind).toBe("edge");
  });

  it("picks, cancels, and ends picking on a result", () => {
    const picking = explorerReducer(initialExplorerState("A"), { type: "analysis/pick", from: "A" });
    expect(picking.analysis.picking).toBe("A");
    expect(explorerReducer(picking, { type: "analysis/cancel" }).analysis.picking).toBeNull();
    expect(explorerReducer(picking, { type: "highlight/set", highlight: PATH }).analysis.picking).toBeNull();
    // An edge hovered in the panel passes over the request.
    const hovered = explorerReducer(picking, {
      type: "highlight/set",
      highlight: { kind: "edge", label: "Edge", nodes: [], edges: [] },
    });
    expect(hovered.analysis.picking).toBe("A");
  });

  it("drops an impact answer that arrives after a clear, a new request or a new selection", () => {
    const pending = explorerReducer(initialExplorerState("A"), { type: "analysis/pending", from: "A", token: 7 });
    const answer = { type: "highlight/set" as const, token: 7, highlight: { ...PATH, kind: "impact" } };
    expect(explorerReducer(pending, answer).highlight?.kind).toBe("impact");
    expect(explorerReducer(pending, answer).analysis.pending).toBeNull();

    const cleared = explorerReducer(pending, { type: "highlight/clear" });
    expect(explorerReducer(cleared, answer)).toBe(cleared);

    const newer = explorerReducer(pending, { type: "analysis/pending", from: "A", token: 8 });
    expect(explorerReducer(newer, answer)).toBe(newer);

    const moved = explorerReducer(pending, { type: "selection/select", id: "B" });
    expect(explorerReducer(moved, answer).highlight).toBeNull();
  });
});
