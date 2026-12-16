import { describe, expect, it, vi } from "vitest";
import { EXPLORER_PARAMS, EXPLORER_QUERY, loadExplorerGraph, NO_DOMAIN, readModel, toExplorerGraph } from "./read.ts";

const MODEL = {
  domains: [{ id: "systems", title: "Systems" }, { id: "org" }],
  types: [{ name: "App", label: "Application" }, { name: "Team", label: "Team" }],
  relations: [{ type: "RUNS_ON", vocabulary: "serving" }, { type: "LIKES" }],
};

const node = (id: string, over: Record<string, unknown> = {}) => ({
  element: "node",
  id,
  kind: "entity",
  layer: "core",
  type: "App",
  type_label: null,
  domain: "systems",
  state: "baseline",
  title: `Title ${id}`,
  confidence: 0.9,
  status: "active",
  path: null,
  ...over,
});
const edge = (id: string, from: string, to: string, over: Record<string, unknown> = {}) => ({
  element: "edge",
  id,
  type: "RUNS_ON",
  from,
  to,
  layer: "core",
  state: "baseline",
  confidence: 0.9,
  status: null,
  valid_from: "2026-03-01T10:00:00.000Z",
  valid_to: null,
  ...over,
});

describe("live graph read (FEAT-051)", () => {
  it("reads domains in model order with their titles, type labels and relation terms", () => {
    const model = readModel(MODEL);
    expect(model.domains).toEqual([{ id: "systems", label: "Systems" }, { id: "org", label: "org" }]);
    expect(model.typeLabels.get("App")).toBe("Application");
    expect([model.terms.get("RUNS_ON"), model.terms.get("LIKES")]).toEqual(["serving", null]);
  });

  it("maps nodes and edges to the explorer's graph", () => {
    const graph = toExplorerGraph(readModel(MODEL), {
      rows: [
        node("APP-1"),
        node("APP-2", { state: "target", type_label: "Booking app" }),
        node("TEAM-1", { type: "Team", domain: "org" }),
        node("MEM-1", { layer: "working", type: "preference", domain: null, state: null }),
        node("NOTE-1", { kind: "note", type: "Note", domain: null, state: null, path: "systems/app-1.md" }),
        node("SRC-1", { kind: "source", type: "Source", domain: null, state: null, path: "https://example.com" }),
        edge("E-1", "APP-1", "TEAM-1"),
        edge("E-2", "APP-2", "TEAM-1", { state: "target", confidence: 0.5 }),
        edge("E-3", "MEM-1", "APP-1", { layer: "working", type: "is about", state: null }),
        edge("E-4", "NOTE-1", "APP-1", { type: "DESCRIBES", confidence: null }),
        edge("E-5", "TEAM-1", "APP-1", { type: "LIKES", valid_to: "2026-04-02T00:00:00.000Z" }),
      ],
    });
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    expect(byId.get("APP-1")).toEqual({
      id: "APP-1",
      title: "Title APP-1",
      kind: "entity",
      layer: "core",
      type: "Application",
      domain: "systems",
      state: "baseline",
      confidence: 0.9,
      status: "active",
    });
    expect(byId.get("MEM-1")).toMatchObject({ confidence: 0.9, status: "active" });
    expect(byId.get("APP-2")).toMatchObject({ type: "Booking app", state: "target" });
    expect(byId.get("MEM-1")).toMatchObject({ kind: "working", layer: "working", type: "Working item", domain: "systems", state: "baseline" });
    expect(byId.get("NOTE-1")).toMatchObject({ kind: "note", type: "Note", domain: "systems", path: "systems/app-1.md" });
    // A source that touches no node with a domain is placed under "No domain".
    expect(byId.get("SRC-1")).toMatchObject({ kind: "source", domain: NO_DOMAIN.id, path: "https://example.com" });
    expect(graph.domains.map((d) => d.id)).toEqual(["systems", "org", NO_DOMAIN.id]);

    const edges = new Map(graph.edges.map((e) => [e.id, e]));
    expect(edges.get("E-1")).toEqual({
      id: "E-1",
      from: "APP-1",
      to: "TEAM-1",
      relation: "RUNS_ON",
      term: "serving",
      layer: "core",
      state: "baseline",
      confidence: 0.9,
      status: "confirmed",
      validFrom: "2026-03-01",
      validTo: null,
    });
    expect(edges.get("E-2")).toMatchObject({ state: "target", status: "confirmed" });
    expect(edges.get("E-3")).toMatchObject({ layer: "working", term: null, status: "confirmed" });
    // covers: AC-070.22 (the explorer does not treat a missing confidence as 1)
    expect(edges.get("E-4")).toMatchObject({ term: "engine", confidence: null, status: "confirmed" });
    expect(edges.get("E-5")).toMatchObject({ term: null, validTo: "2026-04-02" });
    expect(graph.truncated).toBe(false);
  });

  // covers: AC-062.11
  it("AC-062.11 takes an edge's proposed status from its status column, not from a low confidence", () => {
    const graph = toExplorerGraph(readModel(MODEL), {
      rows: [node("APP-1"), node("APP-2"), edge("WEAK", "APP-1", "APP-2", { confidence: 0.1, status: "active" }), edge("PROP", "APP-2", "APP-1", { confidence: 0.95, status: "proposed" })],
    });
    const status = Object.fromEntries(graph.edges.map((e) => [e.id, e.status]));
    expect(status).toEqual({ WEAK: "confirmed", PROP: "proposed" });
  });

  it("AC-071.11 keeps a source related to two domains under No domain", () => {
    // covers: AC-071.11
    const graph = toExplorerGraph(readModel(MODEL), {
      rows: [
        node("APP-1"),
        node("TEAM-1", { type: "Team", domain: "org" }),
        node("SRC-1", { kind: "source", type: "Source", domain: null, state: null, path: "https://bi.example/ops" }),
        edge("E-1", "SRC-1", "APP-1", { type: "FEEDS" }),
        edge("E-2", "SRC-1", "TEAM-1", { type: "FEEDS" }),
      ],
    });
    expect(graph.nodes.find((n) => n.id === "SRC-1")!.domain).toBe(NO_DOMAIN.id);
    expect(graph.domains.map((d) => d.id)).toContain(NO_DOMAIN.id);
  });

  it("AC-051.5: says when caid cut the result", () => {
    expect(toExplorerGraph(readModel(MODEL), { rows: [node("APP-1")], truncated: true }).truncated).toBe(true);
  });

  it("asks caid for the model and the whole explorer-graph read", async () => {
    const call = vi.fn(async (method: string, path: string) => (path === "/model" ? MODEL : { rows: [node("APP-1")] }));
    const graph = await loadExplorerGraph(call);
    expect(call.mock.calls).toEqual([
      ["GET", "/model"],
      ["POST", "/graph/query", { name: EXPLORER_QUERY, params: EXPLORER_PARAMS }],
      ["GET", "/workspace"],
    ]);
    expect(graph.nodes.map((n) => n.id)).toEqual(["APP-1"]);
  });

  it("takes the low-confidence colour minimum from the workspace's minimum_confidence.explorer (FEAT-070)", async () => {
    const call = vi.fn(async (method: string, path: string) =>
      path === "/model" ? MODEL : path === "/workspace" ? { minimum_confidence: { explorer: 0.5 } } : { rows: [node("APP-1")] },
    );
    const graph = await loadExplorerGraph(call);
    expect(graph.lowConfidence).toBe(0.5);
  });

  // covers: AC-052.3
  it("AC-052.3 passes an as-of date to caid", async () => {
    const call = vi.fn(async (method: string, path: string) => (path === "/model" ? MODEL : { rows: [] }));
    await loadExplorerGraph(call, "2025-03-01");
    expect(call.mock.calls[1]).toEqual([
      "POST",
      "/graph/query",
      { name: EXPLORER_QUERY, params: { ...EXPLORER_PARAMS, as_of: "2025-03-01" } },
    ]);
  });
});
