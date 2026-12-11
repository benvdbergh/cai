import { describe, expect, it } from "vitest";
import type { ExplorerEdge, ExplorerGraph, ExplorerNode } from "../graph.ts";
import { FIXTURE, LEDGER_ID } from "../fixture.ts";
import { explorerReducer, initialExplorerState, type ExplorerState } from "../state.ts";
import { visibleGraph, type VisibleStep } from "../visible.ts";
import { neighborhood, scopeStep } from "./step.ts";

function node(id: string): ExplorerNode {
  return { id, title: id, kind: "entity", layer: "core", type: "Application", domain: "systems", state: "baseline" };
}

function edge(id: string, from: string, to: string): ExplorerEdge {
  return {
    id,
    from,
    to,
    relation: "DEPENDS_ON",
    term: "DEPENDS_ON",
    layer: "core",
    state: "baseline",
    confidence: 1,
    status: "confirmed",
    validFrom: null,
    validTo: null,
  };
}

// A - B - C - D - E in a chain, and A - X - Y on a side branch.
const CHAIN: ExplorerGraph = {
  domains: [{ id: "systems", label: "Systems" }],
  nodes: ["A", "B", "C", "D", "E", "X", "Y"].map(node),
  edges: [edge("ab", "A", "B"), edge("bc", "B", "C"), edge("cd", "C", "D"), edge("de", "D", "E"), edge("ax", "A", "X"), edge("xy", "X", "Y")],
  truncated: false,
};

function localAt(center: string, depth = 2): ExplorerState {
  let state = explorerReducer(initialExplorerState(center), { type: "scope/local" });
  state = explorerReducer(state, { type: "scope/depth", depth });
  return state;
}

const ids = (graph: ExplorerGraph) => graph.nodes.map((n) => n.id).sort();

describe("Local neighborhood scope step", () => {
  it("walks edges both ways up to the depth", () => {
    expect([...neighborhood(CHAIN, "C", 1)].sort()).toEqual(["B", "C", "D"]);
    expect([...neighborhood(CHAIN, "C", 2)].sort()).toEqual(["A", "B", "C", "D", "E"]);
    expect([...neighborhood(CHAIN, "Q", 2)]).toEqual([]);
  });

  // covers: AC-055.1
  it("AC-055.1 shows only nodes within the depth of the selected node", () => {
    const visible = visibleGraph(CHAIN, localAt("A", 2));
    expect(ids(visible)).toEqual(["A", "B", "C", "X", "Y"]);
    expect(visible.edges.map((e) => e.id).sort()).toEqual(["ab", "ax", "bc", "xy"]);
  });

  // covers: AC-055.2
  it("AC-055.2 changes the shown nodes when the depth changes", () => {
    expect(ids(visibleGraph(CHAIN, localAt("A", 1)))).toEqual(["A", "B", "X"]);
    expect(ids(visibleGraph(CHAIN, localAt("A", 3)))).toEqual(["A", "B", "C", "D", "X", "Y"]);
    expect(ids(visibleGraph(CHAIN, localAt("A", 4)))).toEqual(["A", "B", "C", "D", "E", "X", "Y"]);
  });

  // covers: AC-055.3
  it("AC-055.3 leaves out nodes reachable only through an edge the filters hide", () => {
    // The filter step is still a stand-in (FEAT-052 fills it): this stub hides the A - X edge.
    const hideAx: VisibleStep = (graph) => ({ ...graph, edges: graph.edges.filter((e) => e.id !== "ax") });
    const visible = visibleGraph(CHAIN, localAt("A", 4), [hideAx, scopeStep]);
    expect(ids(visible)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("passes the whole graph through unchanged", () => {
    const state = initialExplorerState();
    expect(scopeStep(FIXTURE, state)).toBe(FIXTURE);
  });

  it("shows a smaller part of the sample graph around a node", () => {
    const visible = visibleGraph(FIXTURE, localAt(LEDGER_ID, 1));
    expect(visible.nodes.some((n) => n.id === LEDGER_ID)).toBe(true);
    expect(visible.nodes.length).toBeLessThan(FIXTURE.nodes.length);
    expect(visible.nodes.length).toBeGreaterThan(1);
  });
});
