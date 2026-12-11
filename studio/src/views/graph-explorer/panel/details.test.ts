import { describe, expect, it } from "vitest";
import type { ExplorerEdge, ExplorerGraph, ExplorerNode } from "../graph.ts";
import { directionLabel, formatConfidence, nodeDetails } from "./details.ts";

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
    node("A", { status: "active", confidence: 0.8 }),
    node("B", { title: "Bravo" }),
    node("C", { title: "Charlie" }),
    node("D", { title: "Delta" }),
    node("N", { kind: "note", type: "Note", path: "vault/a.md" }),
    node("S", { kind: "source", type: "Source", path: "jira/X-1" }),
  ],
  edges: [
    edge("e1", "A", "B", "DEPENDS_ON", { confidence: 0.6 }),
    edge("e2", "A", "C", "DEPENDS_ON", { confidence: 0.95 }),
    edge("e3", "D", "A", "DEPENDS_ON"),
    edge("e4", "A", "D", "RUNS_ON"),
    edge("e5", "N", "A", "DESCRIBES", { term: "engine" }),
    edge("e6", "A", "S", "HAS_SOURCE", { term: "engine" }),
  ],
  truncated: false,
};

describe("Node details", () => {
  // covers: AC-053.1
  it("AC-053.1 lists properties, edges by direction and relation, notes and sources", () => {
    const details = nodeDetails(GRAPH, GRAPH, "A");
    expect(details?.properties.map((p) => [p.label, p.value])).toEqual([
      ["Type", "Application"],
      ["Domain", "Systems"],
      ["Layer", "core"],
      ["State", "baseline"],
      ["Status", "active"],
      ["Confidence", "0.80"],
      ["Evidence", "1 note, 1 source"],
    ]);
    expect(details?.groups.map((g) => `${directionLabel(g.direction)} ${g.relation} ${g.rows.map((r) => r.other.id).join(",")}`)).toEqual([
      "Outgoing DEPENDS_ON C,B",
      "Outgoing RUNS_ON D",
      "Incoming DEPENDS_ON D",
    ]);
    expect(details?.edgeCount).toBe(4);
    expect(details?.notes.map((n) => n.path)).toEqual(["vault/a.md"]);
    expect(details?.sources.map((n) => n.path)).toEqual(["jira/X-1"]);
  });

  it("follows the filters for edges but still names notes and sources", () => {
    const visible: ExplorerGraph = {
      ...GRAPH,
      nodes: GRAPH.nodes.filter((n) => n.id !== "B" && n.kind === "entity"),
      edges: GRAPH.edges.filter((e) => e.id === "e2" || e.id === "e4"),
    };
    const details = nodeDetails(GRAPH, visible, "A");
    expect(details?.edgeCount).toBe(2);
    expect(details?.notes).toHaveLength(1);
    expect(details?.sources).toHaveLength(1);
  });

  // covers: AC-053.7
  it("AC-053.7 has no notes or sources for a node without them", () => {
    const details = nodeDetails(GRAPH, GRAPH, "B");
    expect(details?.notes).toEqual([]);
    expect(details?.sources).toEqual([]);
    expect(details?.properties.find((p) => p.label === "Evidence")?.value).toBe("none linked");
    expect(details?.properties.find((p) => p.label === "Status")?.value).toBe("not recorded");
  });

  it("lists a note's own path and its DESCRIBES edge, so it links back to its node", () => {
    const details = nodeDetails(GRAPH, GRAPH, "N");
    expect(details?.notes.map((n) => n.id)).toEqual(["N"]);
    expect(details?.groups.map((g) => g.relation)).toEqual(["DESCRIBES"]);
  });

  it("returns null for an unknown node", () => {
    expect(nodeDetails(GRAPH, GRAPH, "missing")).toBeNull();
    expect(formatConfidence(undefined)).toBe("unknown");
  });
});
