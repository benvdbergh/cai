import { describe, expect, it } from "vitest";
import type { DetailEdge, Direction } from "../detail/data.ts";
import type { NodeView } from "../model.ts";
import { isDashedEdge } from "../rules.ts";
import type { ChangeSet } from "../change/model.ts";
import { buildNeighborhood, buildSnippet, GROUP_SIZE, groupId, snippetLayout, snippetSummary, withChange } from "./data.ts";

const node = (id: string, extra: Partial<NodeView> = {}): NodeView => ({
  id,
  title: `Node ${id}`,
  named: true,
  typeLabel: "Application",
  domain: "systems",
  domainTitle: "Systems",
  kind: "entity",
  layer: "core",
  state: "baseline",
  status: "active",
  confidence: 1,
  ...extra,
});

const START = node("S");

function edge(id: string, other: NodeView, direction: Direction = "out", relation = "DEPENDS_ON", extra: Partial<DetailEdge> = {}): DetailEdge {
  return {
    id,
    relation,
    term: "serving",
    from: direction === "out" ? START.id : other.id,
    to: direction === "out" ? other.id : START.id,
    layer: "core",
    state: "baseline",
    status: "active",
    confidence: 1,
    direction,
    other,
    evidence: null,
    validFrom: null,
    ...extra,
  };
}

const many = (count: number, relation = "OWNED_BY", direction: Direction = "out") =>
  Array.from({ length: count }, (_, i) => edge(`${relation}-${i}`, node(`${relation}-N${i}`), direction, relation));

describe("buildSnippet", () => {
  // covers: AC-065.1
  it("AC-065.1 draws the start node, its direct neighbors and the edges between them", () => {
    const snippet = buildSnippet(START, [edge("E1", node("A")), edge("E2", node("B"), "in", "USES")]);
    expect(snippet.nodes.map((n) => n.id)).toEqual(["S", "A", "B"]);
    expect(snippet.edges.map((e) => [e.id, e.from, e.to])).toEqual([
      ["E1", "S", "A"],
      ["E2", "B", "S"],
    ]);
    expect([...snippet.side]).toEqual([
      ["S", "start"],
      ["A", "out"],
      ["B", "in"],
    ]);
  });

  // covers: AC-065.6
  it("AC-065.6 folds more than five neighbors through one relation and direction into a group, and unfolds it", () => {
    const edges = [...many(GROUP_SIZE + 2), ...many(GROUP_SIZE, "USES")];
    const folded = buildSnippet(START, edges);
    const id = groupId("S", "out", "OWNED_BY");
    expect(folded.groups).toEqual([{ id, direction: "out", relation: "OWNED_BY", count: 7, unfolded: false }]);
    expect(folded.nodes.find((n) => n.id === id)).toMatchObject({ title: "7 linked nodes", typeLabel: "Group", domainTitle: "Outgoing OWNED_BY" });
    expect(folded.nodes).toHaveLength(1 + 1 + GROUP_SIZE);
    expect(folded.edges.filter((e) => e.relation === "OWNED_BY")).toEqual([expect.objectContaining({ id, from: "S", to: id })]);
    expect(folded.neighborCount).toBe(12);

    const open = buildSnippet(START, edges, { unfolded: new Set([id]) });
    expect(open.groups[0]!.unfolded).toBe(true);
    expect(open.nodes).toHaveLength(1 + 12);
    expect(open.nodes.some((n) => n.id === id)).toBe(false);
  });

  // covers: AC-065.10
  it("AC-065.10 leaves out target and working neighbors unless the host view shows them", () => {
    const edges = [edge("E1", node("A")), edge("E2", node("T", { state: "target" })), edge("E3", node("U"), "out", "PLANS", { state: "target" }), edge("E4", node("W", { layer: "working", kind: "working" }))];
    expect(buildSnippet(START, edges).nodes.map((n) => n.id)).toEqual(["S", "A"]);
    const withTarget = buildSnippet(START, edges, { includeTarget: true });
    expect(withTarget.nodes.map((n) => n.id).sort()).toEqual(["A", "S", "T", "U"]);
    expect(withTarget.edges.filter(isDashedEdge).map((e) => e.id)).toEqual(["E3"]);
    expect(buildSnippet(START, edges, { includeWorking: true }).nodes.map((n) => n.id)).toEqual(["S", "A", "W"]);
  });

  it("draws a neighbor once when two edges reach it, and skips an edge to the start node itself", () => {
    const a = node("A");
    const snippet = buildSnippet(START, [edge("E1", a), edge("E2", a, "in", "USES"), edge("E3", START, "out", "SELF")]);
    expect(snippet.nodes.map((n) => n.id)).toEqual(["S", "A"]);
    expect(snippet.edges.map((e) => e.id)).toEqual(["E1", "E2"]);
    expect(snippet.neighborCount).toBe(1);
    expect(snippet.relationCount).toBe(2);
  });
});

describe("the current context of a change", () => {
  const T = node("T");
  const fromS = (id: string, other: NodeView, direction: Direction = "out", relation = "USES"): DetailEdge => edge(id, other, direction, relation);
  const fromT = (id: string, other: NodeView, direction: Direction = "out", relation = "USES"): DetailEdge => ({
    ...edge(id, other, direction, relation),
    from: direction === "out" ? T.id : other.id,
    to: direction === "out" ? other.id : T.id,
  });

  // covers: AC-065.8
  it("AC-065.8 draws both nodes a change names with their current direct edges, each edge once", () => {
    const a = node("A");
    const snippet = buildNeighborhood([
      { start: START, edges: [fromS("E1", a), fromS("E2", T)] },
      { start: T, edges: [fromT("E2", START, "in"), fromT("E3", node("B"), "in", "OWNS")] },
    ]);
    expect(snippet.nodes.map((n) => n.id)).toEqual(["S", "T", "A", "B"]);
    expect(snippet.edges.map((e) => e.id)).toEqual(["E1", "E2", "E3"]);
    expect(snippet.side.get("T")).toBe("start");
    expect(snippetSummary(snippet)).toBe("Neighborhood of Node S and Node T: 2 neighbors through 2 relations.");
  });

  // covers: AC-065.8
  it("AC-065.8 keeps the proposed change in its change tone over the current edges", () => {
    const current = buildNeighborhood([
      { start: START, edges: [fromS("OLD", node("A"))] },
      { start: T, edges: [] },
    ]);
    const change: ChangeSet = {
      nodes: [
        { ...START, change: "unchanged", ref: "S" },
        { ...T, id: "T#1", change: "changed", ref: "T" },
        { ...node("new"), change: "added", ref: null },
      ],
      edges: [
        { id: "OLD", relation: "USES", term: null, from: "S", to: "A", layer: "core", state: "baseline", status: null, confidence: null, change: "removed" },
        { id: "NEW", relation: "USES", term: null, from: "S", to: "T#1", layer: "core", state: "baseline", status: "proposed", confidence: 0.6, change: "added" },
        { id: "TO-NEW", relation: "USES", term: null, from: "S", to: "new", layer: "core", state: "baseline", status: "proposed", confidence: 0.6, change: "added" },
      ],
    };
    const drawn = withChange(current, change);
    expect(drawn.nodes.map((n) => [n.id, n.change ?? null])).toEqual([
      ["S", null],
      ["T", "changed"],
      ["A", null],
    ]);
    expect(drawn.edges.map((e) => [e.id, e.from, e.to, e.change ?? null])).toEqual([
      ["OLD", "S", "A", "removed"],
      ["NEW", "S", "T", "added"],
    ]);
    expect(isDashedEdge(drawn.edges[1]!)).toBe(true);
  });

  // covers: AC-065.8, AC-065.11
  it("AC-065.11 counts a proposed edge between two start nodes with no current edges in the summary", () => {
    const current = buildNeighborhood([
      { start: START, edges: [] },
      { start: T, edges: [] },
    ]);
    expect(snippetSummary(current)).toBe("Neighborhood of Node S and Node T: no edges.");
    const change: ChangeSet = {
      nodes: [
        { ...START, change: "unchanged", ref: "S" },
        { ...T, change: "unchanged", ref: "T" },
      ],
      edges: [{ id: "NEW", relation: "USES", term: null, from: "S", to: "T", layer: "core", state: "baseline", status: "proposed", confidence: 0.6, change: "added" }],
    };
    const drawn = withChange(current, change);
    expect(drawn.edges.map((e) => e.id)).toEqual(["NEW"]);
    expect(snippetSummary(drawn)).toBe("Neighborhood of Node S and Node T: no neighbors, 1 relation between them.");
  });
});

describe("snippetSummary", () => {
  // covers: AC-065.11
  it("AC-065.11 names the start node and the number of neighbors and relations", () => {
    expect(snippetSummary(buildSnippet(START, [edge("E1", node("A"))]))).toBe("Neighborhood of Node S: 1 neighbor through 1 relation.");
    expect(snippetSummary(buildSnippet(START, [edge("E1", node("A")), edge("E2", node("B"), "in", "USES")]))).toBe(
      "Neighborhood of Node S: 2 neighbors through 2 relations.",
    );
    expect(snippetSummary(buildSnippet(START, []))).toBe("Neighborhood of Node S: no edges.");
  });
});

describe("snippetLayout", () => {
  // covers: AC-065.13
  it("AC-065.13 places incoming neighbors left and outgoing right with a fixed layout", async () => {
    const snippet = buildSnippet(START, [edge("E1", node("A")), edge("E2", node("B"), "in", "USES"), edge("E3", node("C"))]);
    const size = { width: 180, height: 52 };
    const result = await snippetLayout(snippet.side).layout({ kind: "fan", nodes: snippet.nodes.map((n) => ({ id: n.id, ...size })), edges: [] });
    expect(result.ran).toBe("fixed");
    const x = Object.fromEntries(result.nodes.map((n) => [n.id, n.position.x]));
    expect(x.B).toBeLessThan(x.S!);
    expect(x.S).toBeLessThan(x.A!);
    expect(x.A).toBe(x.C);
    expect(result.nodes.map((n) => n.id)).toEqual(["S", "A", "C", "B"]);
  });
});
