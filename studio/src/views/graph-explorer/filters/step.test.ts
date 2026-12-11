import { describe, expect, it } from "vitest";
import type { ExplorerEdge, ExplorerGraph, ExplorerNode } from "../graph.ts";
import { explorerReducer, initialExplorerState, type ExplorerAction, type ExplorerState } from "../state.ts";
import { visibleGraph } from "../visible.ts";
import { filterStep, heldAt, searchNodes, termOptions, typeOptions } from "./step.ts";
import { filtersTouched, initialFilters, UNMAPPED_TERM } from "./state.ts";

function node(id: string, extra: Partial<ExplorerNode> = {}): ExplorerNode {
  return { id, title: id, kind: "entity", layer: "core", type: "Application", domain: "app", state: "baseline", ...extra };
}

function edge(id: string, from: string, to: string, extra: Partial<ExplorerEdge> = {}): ExplorerEdge {
  return {
    id,
    from,
    to,
    relation: "SERVES",
    term: "serving",
    layer: "core",
    state: "baseline",
    confidence: 1,
    status: "confirmed",
    validFrom: "2025-01-01",
    validTo: null,
    ...extra,
  };
}

const GRAPH: ExplorerGraph = {
  domains: [
    { id: "app", label: "Applications" },
    { id: "data", label: "Data" },
  ],
  nodes: [
    node("APP-00000001-0001", { title: "Ledger Service" }),
    node("APP-00000002-0002", { title: "Payments Gateway" }),
    node("DST-00000003-0003", { title: "Ledger DB", type: "Data store", domain: "data" }),
    node("APP-00000004-0004", { title: "Instant Hub", state: "target" }),
    node("MEM-00000005-0005", { title: "Settlement chat", kind: "working", layer: "working", type: "Working item" }),
    node("NOTE-00000006-0006", { title: "ledger.md", kind: "note", type: "Note" }),
    node("SRC-00000007-0007", { title: "PAY-2144", kind: "source", type: "Source" }),
    node("APP-00000008-0008", { title: "Lonely App" }),
  ],
  edges: [
    edge("E1", "APP-00000002-0002", "APP-00000001-0001", { confidence: 0.91 }),
    edge("E2", "APP-00000001-0001", "DST-00000003-0003", { relation: "ACCESSES", term: "access", confidence: 0.62 }),
    edge("E3", "APP-00000004-0004", "APP-00000001-0001", { state: "target", validFrom: null }),
    edge("E4", "MEM-00000005-0005", "APP-00000001-0001", { relation: "mentions", term: null, layer: "working", validFrom: "2026-12-01" }),
    edge("E5", "NOTE-00000006-0006", "APP-00000001-0001", { relation: "DESCRIBES", term: "engine" }),
    edge("E6", "APP-00000001-0001", "SRC-00000007-0007", { relation: "HAS_SOURCE", term: "engine" }),
    edge("E7", "APP-00000002-0002", "DST-00000003-0003", { relation: "OWNS", term: null, validTo: "2025-06-30" }),
  ],
  truncated: false,
};

const NOW = Date.parse("2026-12-11T12:00:00Z");

function apply(...actions: ExplorerAction[]): ExplorerState {
  return actions.reduce(explorerReducer, initialExplorerState());
}

function ids(graph: ExplorerGraph): { nodes: string[]; edges: string[] } {
  return { nodes: graph.nodes.map((n) => n.id), edges: graph.edges.map((e) => e.id) };
}

describe("FEAT-052 filter step", () => {
  // covers: AC-052.4
  it("AC-052.4 hides target elements, notes and sources on first load", () => {
    const out = ids(filterStep(GRAPH, initialExplorerState(), NOW));
    expect(out.nodes).not.toContain("APP-00000004-0004");
    expect(out.nodes).not.toContain("NOTE-00000006-0006");
    expect(out.nodes).not.toContain("SRC-00000007-0007");
    expect(out.nodes).toContain("MEM-00000005-0005");
    expect(out.nodes).toContain("APP-00000008-0008");
    expect(out.edges.sort()).toEqual(["E1", "E2", "E4"]);
  });

  // covers: AC-052.1
  it("AC-052.1 drops nodes of a domain or type that is turned off, and edges of a relation term", () => {
    const noData = ids(filterStep(GRAPH, apply({ type: "filters/toggle-domain", id: "data" }), NOW));
    expect(noData.nodes).not.toContain("DST-00000003-0003");
    expect(noData.edges).not.toContain("E2");

    const noApps = ids(filterStep(GRAPH, apply({ type: "filters/toggle-type", id: "Application" }), NOW));
    expect(noApps.nodes).toEqual(["DST-00000003-0003", "MEM-00000005-0005"]);

    const noServing = ids(filterStep(GRAPH, apply({ type: "filters/toggle-term", id: "serving" }), NOW));
    expect(noServing.edges).not.toContain("E1");
    expect(noServing.nodes).toContain("APP-00000002-0002");

    const noUnmapped = ids(filterStep(GRAPH, apply({ type: "filters/toggle-term", id: UNMAPPED_TERM }), NOW));
    expect(noUnmapped.edges).not.toContain("E4");
  });

  // covers: AC-052.2
  it("AC-052.2 keeps only edges at or above the minimum confidence", () => {
    const out = ids(filterStep(GRAPH, apply({ type: "filters/set-min-confidence", value: 0.91 }), NOW));
    expect(out.edges.sort()).toEqual(["E1", "E4"]);
    const exact = ids(filterStep(GRAPH, apply({ type: "filters/set-min-confidence", value: 0.62 }), NOW));
    expect(exact.edges).toContain("E2");
  });

  // covers: AC-052.3
  it("AC-052.3 keeps only edges that held on the as-of date", () => {
    const past = ids(filterStep(GRAPH, apply({ type: "filters/set-as-of", date: "2025-03-01" }), NOW));
    expect(past.edges.sort()).toEqual(["E1", "E2", "E7"]);
    const later = ids(filterStep(GRAPH, apply({ type: "filters/set-as-of", date: "2026-12-01" }), NOW));
    expect(later.edges.sort()).toEqual(["E1", "E2", "E4"]);
    expect(heldAt({ validFrom: "2025-06-30", validTo: null }, Date.parse("2025-06-30T23:59:59.999Z"))).toBe(true);
    expect(heldAt({ validFrom: null, validTo: "2025-06-30" }, Date.parse("2025-07-01T00:00:00Z"))).toBe(false);
  });

  it("shows targets, notes and sources when their switches are on", () => {
    const out = ids(
      filterStep(
        GRAPH,
        apply(
          { type: "filters/toggle-show", id: "target" },
          { type: "filters/toggle-show", id: "notes" },
          { type: "filters/toggle-show", id: "sources" },
        ),
        NOW,
      ),
    );
    expect(out.nodes).toHaveLength(GRAPH.nodes.length);
    expect(out.edges.sort()).toEqual(["E1", "E2", "E3", "E4", "E5", "E6"]);
  });

  it("hides the working layer and orphans when their switches are off, but keeps the selected node", () => {
    const noWorking = ids(filterStep(GRAPH, apply({ type: "filters/toggle-show", id: "working" }), NOW));
    expect(noWorking.nodes).not.toContain("MEM-00000005-0005");
    expect(noWorking.edges).not.toContain("E4");

    const noOrphans = apply({ type: "filters/toggle-show", id: "orphans" });
    expect(ids(filterStep(GRAPH, noOrphans, NOW)).nodes).not.toContain("APP-00000008-0008");
    const selected = explorerReducer(noOrphans, { type: "selection/select", id: "APP-00000008-0008" });
    expect(ids(filterStep(GRAPH, selected, NOW)).nodes).toContain("APP-00000008-0008");
  });

  it("runs as the first step of the visible-graph pipeline", () => {
    expect(ids(visibleGraph(GRAPH, initialExplorerState())).nodes).not.toContain("NOTE-00000006-0006");
  });
});

describe("FEAT-052 filter state and options", () => {
  // covers: AC-052.5
  it("AC-052.5 reveal loosens exactly the filters that hide a node", () => {
    const hidden = apply(
      { type: "filters/toggle-domain", id: "app" },
      { type: "filters/toggle-type", id: "Application" },
      { type: "filters/toggle-domain", id: "data" },
    );
    const target = GRAPH.nodes.find((n) => n.id === "APP-00000004-0004")!;
    const revealed = explorerReducer(hidden, { type: "filters/reveal", node: target });
    expect(revealed.filters.hiddenDomains).toEqual(["data"]);
    expect(revealed.filters.hiddenTypes).toEqual([]);
    expect(revealed.filters.show.target).toBe(true);
    expect(ids(filterStep(GRAPH, revealed, NOW)).nodes).toContain("APP-00000004-0004");

    const plain = GRAPH.nodes.find((n) => n.id === "APP-00000001-0001")!;
    const untouched = initialExplorerState();
    expect(explorerReducer(untouched, { type: "filters/reveal", node: plain })).toBe(untouched);
  });

  it("resets to the first-load defaults and says when filters are touched", () => {
    const touched = apply({ type: "filters/set-min-confidence", value: 0.5 }, { type: "filters/toggle-show", id: "notes" });
    expect(filtersTouched(touched.filters)).toBe(true);
    const reset = explorerReducer(touched, { type: "filters/reset" });
    expect(reset.filters).toEqual(initialFilters());
    expect(filtersTouched(reset.filters)).toBe(false);
  });

  it("clamps confidence and ignores a malformed as-of date", () => {
    expect(apply({ type: "filters/set-min-confidence", value: 3 }).filters.minConfidence).toBe(1);
    expect(apply({ type: "filters/set-as-of", date: "last week" }).filters.asOf).toBeNull();
  });

  it("lists relation terms with unmapped last and no engine term", () => {
    expect(termOptions(GRAPH)).toEqual(["access", "serving", UNMAPPED_TERM]);
  });

  it("lists entity types of the domains that are on", () => {
    expect(typeOptions(GRAPH, initialFilters())).toEqual(["Application", "Data store"]);
    expect(typeOptions(GRAPH, apply({ type: "filters/toggle-domain", id: "data" }).filters)).toEqual(["Application"]);
  });

  it("searches titles and IDs, hidden nodes included, exact and prefix matches first", () => {
    expect(searchNodes(GRAPH, "").length).toBe(0);
    expect(searchNodes(GRAPH, "ledger").map((n) => n.title)).toEqual(["Ledger DB", "Ledger Service", "ledger.md"]);
    expect(searchNodes(GRAPH, "app-00000004-0004").map((n) => n.title)).toEqual(["Instant Hub"]);
    expect(searchNodes(GRAPH, "0000").length).toBe(8);
    expect(searchNodes(GRAPH, "0000", 3).length).toBe(3);
  });
});
