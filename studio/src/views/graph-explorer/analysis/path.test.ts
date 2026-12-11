import { describe, expect, it } from "vitest";
import type { ExplorerEdge, ExplorerGraph, ExplorerNode } from "../graph.ts";
import { explorerReducer, initialExplorerState, type ExplorerAction, type ExplorerState } from "../state.ts";
import { visibleGraph } from "../visible.ts";
import { findPath, NO_PATH_FILTERED, pathHighlight, pathLabel, requestPath, shortestPath } from "./path.ts";

function node(id: string): ExplorerNode {
  return { id, title: `Node ${id}`, kind: "entity", layer: "core", type: "Application", domain: "systems", state: "baseline" };
}

function edge(id: string, from: string, to: string, layer: "core" | "working" = "core"): ExplorerEdge {
  return {
    id,
    from,
    to,
    relation: "DEPENDS_ON",
    term: "serving",
    layer,
    state: "baseline",
    confidence: 1,
    status: "confirmed",
    validFrom: null,
    validTo: null,
  };
}

// A -> B -> C -> D, and a working shortcut A - D. Q stands alone.
const GRAPH: ExplorerGraph = {
  domains: [{ id: "systems", label: "Systems" }],
  nodes: ["A", "B", "C", "D", "Q"].map(node),
  edges: [edge("ab", "A", "B"), edge("cb", "C", "B"), edge("cd", "C", "D"), edge("ad", "A", "D", "working")],
  truncated: false,
};

function run(state: ExplorerState, from: string, to: string, graph = GRAPH): ExplorerState {
  let next = state;
  const dispatch = (action: ExplorerAction) => {
    next = explorerReducer(next, action);
  };
  requestPath({ graph, visible: visibleGraph(graph, state), state, dispatch }, from, to);
  return next;
}

describe("Path (FEAT-056)", () => {
  it("AC-056.1: highlights the path's edges and lists them in order, each read in its own direction", () => {
    const state = run(initialExplorerState("A"), "A", "D");
    expect(state.highlight?.kind).toBe("path");
    expect(state.highlight?.anchor).toBe("A");
    expect(state.highlight?.nodes).toEqual(["A", "B", "C", "D"]);
    expect(state.highlight?.edges).toEqual(["ab", "cb", "cd"]);
    expect(state.highlight?.rows?.map((row) => row.text)).toEqual([
      "Node A —DEPENDS_ON→ Node B",
      "Node C —DEPENDS_ON→ Node B",
      "Node C —DEPENDS_ON→ Node D",
    ]);
    expect(state.highlight?.label).toBe(pathLabel(3));
    expect(pathLabel(1)).toBe("Shortest path · 1 hop");
  });

  it("AC-056.3: uses core edges only, so a working edge is no shortcut", () => {
    const path = shortestPath(GRAPH, "A", "D");
    expect(path?.edges.map((e) => e.id)).toEqual(["ab", "cb", "cd"]);
    const onlyWorking: ExplorerGraph = { ...GRAPH, edges: [edge("ad", "A", "D", "working")] };
    expect(shortestPath(onlyWorking, "A", "D")).toBeNull();
  });

  it("AC-056.2: says that no path matches when the filters block every path", () => {
    const filtered: ExplorerGraph = { ...GRAPH, edges: GRAPH.edges.filter((e) => e.id !== "cb") };
    expect(findPath(GRAPH, filtered, "A", "D")).toEqual({ kind: "filtered" });
    expect(findPath(GRAPH, GRAPH, "A", "Q")).toEqual({ kind: "unlinked" });
  });

  it("AC-056.2: through the view, a blocked path leaves a message and no highlight", () => {
    // Without the filters of FEAT-052 a path can only be blocked by a missing link: say which.
    const state = run(initialExplorerState("A"), "A", "Q");
    expect(state.highlight).toBeNull();
    expect(state.analysis.message?.text).toContain("No path links Node A and Node Q");
    expect(NO_PATH_FILTERED).toBe("No path matches the current filters.");
  });

  it("builds the highlight from a found path", () => {
    const path = shortestPath(GRAPH, "B", "D")!;
    expect(pathHighlight(GRAPH, "B", path).nodes).toEqual(["B", "C", "D"]);
  });
});
