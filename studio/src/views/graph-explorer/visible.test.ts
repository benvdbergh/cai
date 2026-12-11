import { describe, expect, it } from "vitest";
import { FIXTURE, LEDGER_ID } from "./fixture.ts";
import { initialExplorerState } from "./state.ts";
import { closeEdges, visibleGraph, type VisibleStep } from "./visible.ts";

describe("Visible-graph pipeline", () => {
  it("shows the whole loaded graph when no filter or scope hides anything", () => {
    const state = initialExplorerState();
    const showAll = { ...state, filters: { ...state.filters, show: { ...state.filters.show, target: true, notes: true, sources: true } } };
    const visible = visibleGraph(FIXTURE, showAll);
    expect(visible.nodes).toHaveLength(FIXTURE.nodes.length);
    expect(visible.edges).toHaveLength(FIXTURE.edges.length);
  });

  it("runs steps in order and drops edges whose ends a step removed", () => {
    const seen: string[] = [];
    const dropLedger: VisibleStep = (graph) => {
      seen.push("filter");
      return { ...graph, nodes: graph.nodes.filter((node) => node.id !== LEDGER_ID) };
    };
    const scope: VisibleStep = (graph) => {
      seen.push("scope");
      expect(graph.edges.some((edge) => edge.from === LEDGER_ID || edge.to === LEDGER_ID)).toBe(false);
      return graph;
    };
    const visible = visibleGraph(FIXTURE, initialExplorerState(), [dropLedger, scope]);
    expect(seen).toEqual(["filter", "scope"]);
    expect(visible.nodes.some((node) => node.id === LEDGER_ID)).toBe(false);
  });

  it("returns the same graph when no edge dangles", () => {
    expect(closeEdges(FIXTURE)).toBe(FIXTURE);
  });
});
