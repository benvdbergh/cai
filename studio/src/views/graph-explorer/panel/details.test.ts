import { describe, expect, it } from "vitest";
import { directionLabel, groupEdges, type NodeDetail } from "../../../graph/index.ts";
import type { ExplorerEdge, ExplorerGraph, ExplorerNode } from "../graph.ts";
import { nodeDetails, withNodeRead } from "./details.ts";

function node(id: string, extra: Partial<ExplorerNode> = {}): ExplorerNode {
  return { id, title: id, kind: "entity", layer: "core", type: "Application", domain: "sys", state: "baseline", ...extra };
}

function edge(id: string, from: string, to: string, relation: string, extra: Partial<ExplorerEdge> = {}): ExplorerEdge {
  return {
    id,
    from,
    to,
    relation,
    term: "serving",
    layer: "core",
    state: "baseline",
    confidence: 0.9,
    status: "confirmed",
    validFrom: null,
    validTo: null,
    ...extra,
  };
}

const GRAPH: ExplorerGraph = {
  domains: [{ id: "sys", label: "Systems" }],
  nodes: [
    node("A", { title: "Alpha", status: "active", confidence: 0.8 }),
    node("B", { title: "Bravo" }),
    node("C", { title: "Charlie" }),
    node("D", { title: "Delta" }),
    node("N", { kind: "note", type: "Note", path: "vault/a.md" }),
    node("S", { kind: "source", type: "Source", path: "jira/X-1" }),
  ],
  edges: [
    edge("e1", "A", "B", "DEPENDS_ON", { confidence: 0.6 }),
    edge("e2", "A", "C", "DEPENDS_ON", { confidence: 0.95 }),
    edge("e3", "D", "A", "DEPENDS_ON", { status: "proposed" }),
    edge("e4", "A", "D", "RUNS_ON"),
    edge("e5", "N", "A", "DESCRIBES", { term: "engine" }),
    edge("e6", "A", "S", "HAS_SOURCE", { term: "engine" }),
  ],
  truncated: false,
};

describe("Explorer data for the shared detail panel", () => {
  // covers: AC-053.1
  it("AC-053.1 gives the node in the shared vocabulary, its edges by direction and relation, notes and sources", () => {
    const details = nodeDetails(GRAPH, GRAPH, "A")!;
    expect(details.node).toMatchObject({ title: "Alpha", typeLabel: "Application", domainTitle: "Systems", confidence: 0.8 });
    expect(groupEdges(details.edges).map((g) => `${directionLabel(g.direction)} ${g.relation} ${g.rows.map((r) => r.other.id).join(",")}`)).toEqual([
      "Outgoing DEPENDS_ON C,B",
      "Outgoing RUNS_ON D",
      "Incoming DEPENDS_ON D",
    ]);
    expect(details.notes.map((n) => n.path)).toEqual(["vault/a.md"]);
    expect(details.sources.map((s) => s.locator)).toEqual(["jira/X-1"]);
    expect(details.edges.find((e) => e.id === "e3")?.status).toBe("proposed");
  });

  it("follows the filters for edges but still names notes and sources", () => {
    const visible: ExplorerGraph = {
      ...GRAPH,
      nodes: GRAPH.nodes.filter((n) => n.id !== "B" && n.kind === "entity"),
      edges: GRAPH.edges.filter((e) => e.id === "e2" || e.id === "e4"),
    };
    const details = nodeDetails(GRAPH, visible, "A")!;
    expect(details.edges).toHaveLength(2);
    expect(details.notes).toHaveLength(1);
    expect(details.sources).toHaveLength(1);
  });

  // covers: AC-053.7
  it("AC-053.7 has no notes or sources for a node without them", () => {
    const details = nodeDetails(GRAPH, GRAPH, "B")!;
    expect(details.notes).toEqual([]);
    expect(details.sources).toEqual([]);
  });

  it("lists a note's own path and its DESCRIBES edge, so it links back to its node", () => {
    const details = nodeDetails(GRAPH, GRAPH, "N")!;
    expect(details.notes.map((n) => n.id)).toEqual(["N"]);
    expect(details.edges.map((e) => e.relation)).toEqual(["DESCRIBES"]);
  });

  it("returns null for an unknown node", () => {
    expect(nodeDetails(GRAPH, GRAPH, "missing")).toBeNull();
  });

  it("adds the summary, edge evidence and the primary note from caid's node read, keeping the filtered edges", () => {
    const base = nodeDetails(GRAPH, GRAPH, "A")!;
    const read: NodeDetail = {
      ...base,
      summary: "The front door for payments.",
      evidenceCount: 2,
      edges: [{ ...base.edges[0]!, evidence: ["vault/a.md"], validFrom: "2026-01-02T00:00:00.000Z" }],
      notes: [{ ...base.notes[0]!, primary: true }],
      readings: new Map([["serving", "provides functionality to"]]),
    };
    const merged = withNodeRead(base, read);
    expect(merged.summary).toBe("The front door for payments.");
    expect(merged.edges).toHaveLength(base.edges.length);
    expect(merged.edges[0]).toMatchObject({ evidence: ["vault/a.md"], validFrom: "2026-01-02T00:00:00.000Z" });
    expect(merged.edges[1]!.evidence).toBeNull();
    expect(merged.notes[0]!.primary).toBe(true);
    expect(withNodeRead(base, { ...read, node: { ...read.node, id: "B" } })).toBe(base);
  });
});
