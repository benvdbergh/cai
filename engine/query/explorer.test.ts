// The Graph explorer's read (FEAT-051). Runs on an in-memory read-only store: the read uses only
// findNodes and findEdges, so any write or use-count call would fail the test (AC-051.6).
import { describe, expect, it } from "vitest";
import type { EdgeFilter, NodeFilter, ReadOptions, Store, StoredEdge, StoredNode } from "../store/index.ts";
import { EXPLORER_EDGE_BOUND, EXPLORER_NODE_BOUND, ExplorerError, explorerGraph, parseExplorerRequest } from "./explorer.ts";

function node(id: string, over: Partial<StoredNode> = {}): StoredNode {
  return {
    id,
    kind: "entity",
    layer: "core",
    type: "App",
    type_label: "Application",
    domain: "systems",
    state: "baseline",
    title: `Title ${id}`,
    summary: null,
    aliases: [],
    confidence: 0.9,
    status: "active",
    evidence: [],
    created_by: null,
    created_at: null,
    last_modified: null,
    last_seen: null,
    use_count: 0,
    priority: null,
    props: {},
    ...over,
  };
}

function edge(id: string, from: string, to: string, over: Partial<StoredEdge> = {}): StoredEdge {
  return {
    id,
    type: "RUNS_ON",
    from,
    to,
    layer: "core",
    state: "baseline",
    confidence: 0.9,
    status: null,
    valid_from: "2026-01-01T00:00:00.000Z",
    valid_to: null,
    recorded_at: null,
    evidence: [],
    created_by: null,
    props: {},
    ...over,
  };
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A store that answers findNodes and findEdges like the real one (filters, projection, id order), and nothing else. */
function readOnlyStore(nodes: StoredNode[], edges: StoredEdge[]): Pick<Store, "graph"> {
  const graph = {
    async findNodes(f: NodeFilter, o: ReadOptions = {}) {
      return nodes
        .filter(
          (n) =>
            !(f.excludeStatus && n.status !== null && f.excludeStatus.includes(n.status)) &&
            (f.layer === undefined || n.layer === f.layer) &&
            (f.kind === undefined || n.kind === f.kind) &&
            (f.state === undefined || n.state === f.state) &&
            (f.excludeState === undefined || n.state !== f.excludeState),
        )
        .sort(byId)
        .map((n) => ({ ...structuredClone(n), ...(o.props === false ? { props: {} } : {}) }));
    },
    async findEdges(f: EdgeFilter, o: ReadOptions = {}) {
      return edges
        .filter(
          (e) =>
            !(f.current && e.valid_to !== null) &&
            !(f.excludeStatus && e.status !== null && f.excludeStatus.includes(e.status)) &&
            (f.layer === undefined || e.layer === f.layer) &&
            (f.excludeState === undefined || e.state !== f.excludeState) &&
            (f.types === undefined || f.types.includes(e.type)) &&
            (f.excludeTypes === undefined || !f.excludeTypes.includes(e.type)),
        )
        .sort(byId)
        .map((e) => ({ ...structuredClone(e), ...(o.props === false ? { props: {} } : {}) }));
    },
  };
  return { graph: new Proxy(graph, { get: (t, k) => (k in t ? t[k as keyof typeof t] : () => Promise.reject(new Error(`read touched ${String(k)}`))) }) as never };
}

const ids = (rows: { element: string; id: string }[], element: "node" | "edge") => rows.filter((r) => r.element === element).map((r) => r.id);

const NODES = [
  node("AP-1"),
  node("SV-1", { type: "Server", domain: "infra" }),
  node("AP-2", { state: "target" }),
  node("MEM-1", { layer: "working", type: "preference", state: null, domain: null }),
  node("NOTE-1", { kind: "note", type: "Note", state: null, props: { path: "systems/booking.md" } }),
  node("SRC-1", { kind: "source", type: "Source", state: null, props: { locator: "https://example.com/doc" } }),
  node("AP-9", { status: "archived" }),
  node("AP-3", { status: "deprecated" }),
];
const EDGES = [
  edge("E-1", "AP-1", "SV-1"),
  edge("E-2", "AP-2", "SV-1", { state: "target" }),
  edge("E-3", "MEM-1", "AP-1", { layer: "working", type: "is about", state: null }),
  edge("E-4", "NOTE-1", "AP-1", { type: "DESCRIBES" }),
  edge("E-5", "AP-1", "SRC-1", { type: "HAS_SOURCE" }),
  edge("E-6", "AP-3", "SV-1", { status: "rejected" }),
  edge("E-7", "AP-3", "AP-1", { type: "SERVES", valid_from: "2026-01-01T00:00:00.000Z", valid_to: "2026-06-01T00:00:00.000Z" }),
  edge("E-8", "AP-3", "AP-1", { type: "SERVES", valid_from: "2026-06-01T00:00:00.000Z", confidence: 0.5 }),
  edge("E-9", "AP-9", "AP-1"),
];

describe("explorer-graph (FEAT-051)", () => {
  it("returns identity, kind, layer, type, domain, state, title, confidence, status and validity", async () => {
    const { rows } = await explorerGraph(readOnlyStore(NODES, EDGES));
    expect(rows.find((r) => r.id === "SV-1")).toEqual({
      element: "node",
      id: "SV-1",
      kind: "entity",
      layer: "core",
      type: "Server",
      type_label: "Application",
      domain: "infra",
      state: "baseline",
      title: "Title SV-1",
      confidence: 0.9,
      status: "active",
      path: null,
    });
    expect(rows.find((r) => r.id === "E-1")).toEqual({
      element: "edge",
      id: "E-1",
      type: "RUNS_ON",
      from: "AP-1",
      to: "SV-1",
      layer: "core",
      state: "baseline",
      confidence: 0.9,
      status: null,
      valid_from: "2026-01-01T00:00:00.000Z",
      valid_to: null,
    });
    // Nodes first, then edges, each by id.
    expect(rows.map((r) => r.element)).toEqual([...rows.filter((r) => r.element === "node"), ...rows.filter((r) => r.element === "edge")].map((r) => r.element));
  });

  it("AC-051.2: without a request for working items or target elements, it holds core baseline only", async () => {
    const { rows, truncated } = await explorerGraph(readOnlyStore(NODES, EDGES));
    expect(ids(rows, "node")).toEqual(["AP-1", "AP-3", "SV-1"]);
    expect(ids(rows, "edge")).toEqual(["E-1", "E-8"]);
    expect(truncated).toBeUndefined();
  });

  it("adds working items, target elements, and notes and sources only when asked", async () => {
    const store = readOnlyStore(NODES, EDGES);
    const working = await explorerGraph(store, { include_working: true });
    expect([ids(working.rows, "node"), ids(working.rows, "edge")]).toEqual([["AP-1", "AP-3", "MEM-1", "SV-1"], ["E-1", "E-3", "E-8"]]);
    const target = await explorerGraph(store, { include_target: true });
    expect([ids(target.rows, "node"), ids(target.rows, "edge")]).toEqual([["AP-1", "AP-2", "AP-3", "SV-1"], ["E-1", "E-2", "E-8"]]);
    const notes = await explorerGraph(store, { include_notes: true });
    expect([ids(notes.rows, "node"), ids(notes.rows, "edge")]).toEqual([["AP-1", "AP-3", "NOTE-1", "SRC-1", "SV-1"], ["E-1", "E-4", "E-5", "E-8"]]);
    const paths = notes.rows.flatMap((r) => (r.element === "node" && r.path !== null ? [[r.id, r.path]] : []));
    expect(paths).toEqual([["NOTE-1", "systems/booking.md"], ["SRC-1", "https://example.com/doc"]]);
  });

  it("AC-051.3: a rejected edge and an edge that is no longer current are absent for today", async () => {
    const { rows } = await explorerGraph(readOnlyStore(NODES, EDGES), { include_working: true, include_target: true, include_notes: true });
    expect(ids(rows, "edge")).not.toContain("E-6");
    expect(ids(rows, "edge")).not.toContain("E-7");
    // An archived node and its edges are absent too.
    expect(ids(rows, "node")).not.toContain("AP-9");
    expect(ids(rows, "edge")).not.toContain("E-9");
  });

  it("AC-051.4: given an as-of date, it holds the edges that held on that date", async () => {
    const store = readOnlyStore(NODES, EDGES);
    expect(ids((await explorerGraph(store, { as_of: "2026-03-15" })).rows, "edge")).toEqual(["E-1", "E-7"]);
    expect(ids((await explorerGraph(store, { as_of: "2026-06-01" })).rows, "edge")).toEqual(["E-1", "E-8"]);
    expect(ids((await explorerGraph(store, { as_of: "2025-12-31" })).rows, "edge")).toEqual([]);
    // Rejected edges stay absent on any date.
    expect(ids((await explorerGraph(store, { as_of: "2026-03-15T12:00:00Z" })).rows, "edge")).not.toContain("E-6");
  });

  it("AC-051.5: more nodes or edges than the bound cut the result and say so", async () => {
    const many = Array.from({ length: EXPLORER_NODE_BOUND + 10 }, (_, i) => node(`AP-${String(i).padStart(5, "0")}`));
    // The hub is last by id but best connected, so it survives the cut.
    const hub = node("ZZ-HUB");
    const spokes = many.slice(0, 3).map((n, i) => edge(`E-${i}`, n.id, hub.id));
    const cut = await explorerGraph(readOnlyStore([...many, hub], spokes));
    expect(cut.truncated).toBe(true);
    expect(ids(cut.rows, "node")).toHaveLength(EXPLORER_NODE_BOUND);
    expect(ids(cut.rows, "node")).toContain("ZZ-HUB");
    expect(ids(cut.rows, "edge")).toEqual(["E-0", "E-1", "E-2"]);
    // Every edge kept has both ends in the result.
    const kept = new Set(ids(cut.rows, "node"));
    for (const r of cut.rows) if (r.element === "edge") expect(kept.has(r.from) && kept.has(r.to)).toBe(true);

    const pair = [node("AP-1"), node("SV-1")];
    const dense = Array.from({ length: EXPLORER_EDGE_BOUND + 1 }, (_, i) => edge(`E-${String(i).padStart(6, "0")}`, "AP-1", "SV-1"));
    const cutEdges = await explorerGraph(readOnlyStore(pair, dense));
    expect(cutEdges.truncated).toBe(true);
    expect(ids(cutEdges.rows, "edge")).toHaveLength(EXPLORER_EDGE_BOUND);
  });

  it("AC-051.6: the read changes no node or edge and moves no use count", async () => {
    const nodes = NODES.map((n) => structuredClone(n));
    const edges = EDGES.map((e) => structuredClone(e));
    // readOnlyStore rejects any call other than findNodes and findEdges.
    await explorerGraph(readOnlyStore(nodes, edges), { include_working: true, include_target: true, include_notes: true, as_of: "2026-03-15" });
    expect([nodes, edges]).toEqual([NODES, EDGES]);
  });

  it("checks its parameters", () => {
    expect(parseExplorerRequest({})).toEqual({});
    expect(parseExplorerRequest({ include_working: true, as_of: "2026-03-15" })).toEqual({ include_working: true, as_of: "2026-03-15" });
    expect(() => parseExplorerRequest({ include_target: "yes" })).toThrow(ExplorerError);
    expect(() => parseExplorerRequest({ as_of: "last week" })).toThrow(ExplorerError);
    expect(() => parseExplorerRequest({ depth: 2 })).toThrow(/no parameter "depth"/);
  });
});
