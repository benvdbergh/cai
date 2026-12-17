// FEAT-074: get_node reads current links by default, with history, note link IDs, a relation filter
// and paging on request. Runs on the in-memory store; api.test.ts checks the query string on caid.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acceptEdge, DEFAULT_GRAPH_SETTINGS as S, proposeEdge, proposeEdgeChange } from "../graph/index.ts";
import { entities, openTestGraph, type TestGraph } from "../graph/testing.ts";
import { nodeView } from "./node.ts";
import { operation, validate } from "./index.ts";

let g: TestGraph;
beforeEach(async () => {
  g = await openTestGraph();
});
afterEach(async () => {
  await g.cleanup();
});

const CLOSED_AT = "2026-11-01T00:00:00.000Z";

async function note(id: string, path: string): Promise<void> {
  await g.store.graph.writeNode({ id, kind: "note", layer: "core", title: path, note: { path } });
}

async function link(id: string, from: string, to: string, role: "primary" | "supporting", over: { confidence?: number; valid_to?: string } = {}): Promise<void> {
  await g.store.graph.writeEdge({ id, type: "DESCRIBES", from, to, layer: "core", valid_from: "2026-10-01T00:00:00.000Z", props: { role }, ...over });
}

/** A process whose RUNS_ON edge an accepted change of end moved from AP-1 to AP-2. */
async function movedEdge(): Promise<{ old: string; next: string }> {
  await entities(g.store, ["PR-1", "AP-1", "AP-2"]);
  const old = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.7, by_person: true });
  const change = await proposeEdgeChange(g.store, g.model, S, { id: old.edge_id!, values: { to: "AP-2" } });
  await acceptEdge(g.store, change.edge_id!);
  return { old: old.edge_id!, next: change.edge_id! };
}

describe("get_node reads current links (FEAT-074)", () => {
  // covers: AC-074.1
  it("AC-074.1: without options, an edge that an accepted change of end closed is left out", async () => {
    const { next } = await movedEdge();
    const view = await nodeView(g.store, "PR-1", { flagBelow: 0.7 });
    expect(view.edges.map((e) => [e.id, e.node.id, e.valid_to])).toEqual([[next, "AP-2", null]]);
    expect(view.totals).toEqual({ notes: 0, sources: 0, edges: 1 });
    // The other end of the closed edge sees no link either.
    expect((await nodeView(g.store, "AP-1", { flagBelow: 0.7 })).edges).toEqual([]);
  });

  // covers: AC-074.2
  it("AC-074.2: include_history returns the closed edge with valid_to and superseded_by, and the current edge with replaces", async () => {
    const { old, next } = await movedEdge();
    const view = await nodeView(g.store, "PR-1", { flagBelow: 0.7, include_history: true });
    const closed = (await g.store.graph.getEdge(old))!;
    expect(view.edges.map((e) => e.id).sort()).toEqual([old, next].sort());
    expect(view.edges.find((e) => e.id === old)).toMatchObject({ valid_to: closed.valid_to, superseded_by: next, replaces: null });
    expect(view.edges.find((e) => e.id === next)).toMatchObject({ valid_to: null, superseded_by: null, replaces: old });
    expect(closed.valid_to).not.toBeNull();
    expect(view.totals.edges).toBe(2);
  });

  // covers: AC-074.3
  it("AC-074.3: each note row has its DESCRIBES edge's ID, role, confidence, valid_from and valid_to; only current links by default", async () => {
    await entities(g.store, ["AP-1"]);
    await note("NOTE-1", "vault/systems/ticketing.md");
    await note("NOTE-2", "vault/systems/ops.md");
    await note("NOTE-3", "vault/systems/old.md");
    await link("EDG-n1", "NOTE-1", "AP-1", "primary");
    await link("EDG-n2", "NOTE-2", "AP-1", "supporting", { confidence: 0.6 });
    await link("EDG-n3", "NOTE-3", "AP-1", "supporting", { valid_to: CLOSED_AT });

    const view = await nodeView(g.store, "AP-1", { flagBelow: 0.7 });
    expect(view.notes).toEqual([
      { id: "NOTE-1", title: "vault/systems/ticketing.md", path: "vault/systems/ticketing.md", role: "primary", edge_id: "EDG-n1", confidence: null, valid_from: "2026-10-01T00:00:00.000Z", valid_to: null },
      { id: "NOTE-2", title: "vault/systems/ops.md", path: "vault/systems/ops.md", role: "supporting", edge_id: "EDG-n2", confidence: 0.6, valid_from: "2026-10-01T00:00:00.000Z", valid_to: null },
    ]);
    expect(validate(operation("node.get").response, view)).toEqual([]);

    const history = await nodeView(g.store, "AP-1", { flagBelow: 0.7, include_history: true });
    expect(history.notes.map((n) => [n.edge_id, n.valid_to])).toEqual([
      ["EDG-n1", null],
      ["EDG-n2", null],
      ["EDG-n3", CLOSED_AT],
    ]);
  });

  // covers: AC-074.4
  it("AC-074.4: get_node of a note gives each DESCRIBES edge row its role", async () => {
    await entities(g.store, ["AP-1", "AP-2"]);
    await note("NOTE-1", "vault/systems/ticketing.md");
    await link("EDG-n1", "NOTE-1", "AP-1", "primary");
    await link("EDG-n2", "NOTE-1", "AP-2", "supporting");
    const view = await nodeView(g.store, "NOTE-1", { flagBelow: 0.7 });
    expect(view.edges.map((e) => [e.id, e.type, e.direction, e.node.id, e.role])).toEqual([
      ["EDG-n1", "DESCRIBES", "out", "AP-1", "primary"],
      ["EDG-n2", "DESCRIBES", "out", "AP-2", "supporting"],
    ]);
  });

  // covers: AC-074.5
  it("AC-074.5: relation DESCRIBES returns only note links; a catalog relation returns only its edges", async () => {
    await entities(g.store, ["AP-1", "PR-1", "TM-1"]);
    await note("NOTE-1", "vault/systems/ticketing.md");
    await link("EDG-n1", "NOTE-1", "AP-1", "primary");
    await g.store.graph.writeNode({ id: "SRC-1", kind: "source", layer: "core", title: "Wiki", source: { source_kind: "web", locator: "https://wiki.example/p/1" } });
    await g.store.graph.writeEdge({ id: "EDG-s1", type: "HAS_SOURCE", from: "AP-1", to: "SRC-1", layer: "core", props: { direction: "linked" } });
    await proposeEdge(g.store, g.model, S, { type: "OWNED_BY", from: "AP-1", to: "TM-1", by_person: true });
    await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", by_person: true });

    const all = await nodeView(g.store, "AP-1", { flagBelow: 0.7 });
    expect(all.totals).toEqual({ notes: 1, sources: 1, edges: 2 });
    expect(all.edges.map((e) => [e.type, e.role])).toEqual([
      ["OWNED_BY", null],
      ["RUNS_ON", null],
    ]);

    const links = await nodeView(g.store, "AP-1", { flagBelow: 0.7, relation: "DESCRIBES" });
    expect([links.notes.map((n) => n.edge_id), links.sources, links.edges, links.totals]).toEqual([["EDG-n1"], [], [], { notes: 1, sources: 0, edges: 0 }]);

    const owned = await nodeView(g.store, "AP-1", { flagBelow: 0.7, relation: "OWNED_BY" });
    expect([owned.notes, owned.sources, owned.edges.map((e) => [e.type, e.node.id]), owned.totals]).toEqual([[], [], [["OWNED_BY", "TM-1"]], { notes: 0, sources: 0, edges: 1 }]);
  });

  // covers: AC-074.6
  it("AC-074.6: limit 10 and offset 10 return notes 11 to 20 in the stable order, and totals counts all 30", async () => {
    await entities(g.store, ["AP-1"]);
    const ids = Array.from({ length: 30 }, (_, i) => `NOTE-${String(i + 1).padStart(2, "0")}`);
    for (const id of ids) {
      await note(id, `vault/systems/${id}.md`);
      await link(`EDG-${id}`, id, "AP-1", "supporting");
    }
    const page = await nodeView(g.store, "AP-1", { flagBelow: 0.7, limit: 10, offset: 10 });
    expect(page.notes.map((n) => n.id)).toEqual(ids.slice(10, 20));
    expect(page.totals.notes).toBe(30);
    const all = await nodeView(g.store, "AP-1", { flagBelow: 0.7 });
    expect(all.notes.map((n) => n.id)).toEqual(ids);
  });
});
