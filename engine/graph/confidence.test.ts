// FEAT-070: confidence means strength on an edge and relevance on an entity. Unrated items, the
// back link on replacement, clearing a value, and the one-time migration. Runs on the in-memory store.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeView } from "../api/node.ts";
import { normalize, runViewpoint, validate } from "../viewpoints/index.ts";
import { promote, remember } from "../working/index.ts";
import {
  acceptEdge,
  acceptNode,
  createEntity,
  DEFAULT_GRAPH_SETTINGS as S,
  editEdgeProposal,
  editNodeProposal,
  migrateConfidence,
  proposeEdge,
  proposeEdgeChange,
  proposeNodeChange,
} from "./index.ts";
import { entities, openTestGraph, type TestGraph } from "./testing.ts";

let g: TestGraph;
beforeEach(async () => {
  g = await openTestGraph();
});
afterEach(async () => {
  await g.cleanup();
});

describe("confidence as strength and relevance (FEAT-070)", () => {
  it("AC-070.5: an edge or a node written without a confidence is unrated", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const edge = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", by_person: true });
    expect(edge).toMatchObject({ outcome: "add", queued: false });
    expect((await g.store.graph.getEdge(edge.edge_id!))!.confidence).toBeNull();
    // An unrated write to a rated edge keeps the value; a rated write to an unrated edge sets it.
    expect(await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.6, by_person: true })).toMatchObject({ outcome: "update" });
    expect(await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", by_person: true, evidence: ["vault/b.md"] })).toMatchObject({ outcome: "update" });
    expect((await g.store.graph.getEdge(edge.edge_id!))!.confidence).toBe(0.6);
    const node = await createEntity(g.store, g.model, S, { type: "App", title: "Ledger" });
    expect((await g.store.graph.getNode(node.node_id))!.confidence).toBeNull();
  });

  it("AC-070.9: a working edge a promotion maps to a core relation is a proposal, whatever the mapper's score", async () => {
    await entities(g.store, ["AP-1"]);
    const item = await remember(g.store, g.model, S, { title: "Month-end close", relations: [{ relation: "runs on", to: "AP-1" }] });
    const r = await promote(g.store, g.model, S, { id: item.node_id, type: "Process" }, async () => ({ relation: "RUNS_ON", confidence: 0.95 }));
    expect(r.edges).toMatchObject([{ outcome: "add", queued: true }]);
    expect(await g.store.graph.findEdges({ from: r.node_id, current: true, proposals: "only" })).toMatchObject([{ type: "RUNS_ON", confidence: 0.95 }]);
    expect((await g.store.graph.getNode(r.node_id))!.confidence).toBeNull();
  });

  // covers: AC-070.21, AC-074.2
  it("AC-070.21: an accepted change of end closes the old edge; the new edge names it, and get_node with history returns both links", async () => {
    await entities(g.store, ["PR-1", "AP-1", "AP-2"]);
    const old = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.7, by_person: true });
    const change = await proposeEdgeChange(g.store, g.model, S, { id: old.edge_id!, values: { to: "AP-2" } });
    expect(change).toMatchObject({ queued: true, proposes: old.edge_id });
    await acceptEdge(g.store, change.edge_id!);
    const next = (await g.store.graph.getEdge(change.edge_id!))!;
    const closed = (await g.store.graph.getEdge(old.edge_id!))!;
    expect(next.props.replaces).toBe(old.edge_id);
    expect(closed).toMatchObject({ props: { superseded_by: change.edge_id } });
    expect(closed.valid_to).not.toBeNull();
    const view = await nodeView(g.store, "PR-1", { flagBelow: 0.7, include_history: true });
    expect(view.edges.find((e) => e.id === change.edge_id)).toMatchObject({ replaces: old.edge_id, superseded_by: null, valid_to: null });
    expect(view.edges.find((e) => e.id === old.edge_id)).toMatchObject({ replaces: null, superseded_by: change.edge_id, valid_to: closed.valid_to });
  });

  it("AC-070.22: get_node does not flag an unrated edge", async () => {
    await entities(g.store, ["PR-1", "AP-1", "AP-2"]);
    await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", by_person: true });
    await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-2", confidence: 0.2, by_person: true });
    const view = await nodeView(g.store, "PR-1", { flagBelow: 0.7 });
    expect(Object.fromEntries(view.edges.map((e) => [e.node.id, [e.confidence, e.flagged]]))).toEqual({ "AP-1": [null, false], "AP-2": [0.2, true] });
  });

  it("AC-070.23: a person clears a proposal's confidence and accepts it, so the item is unrated", async () => {
    await entities(g.store, ["PR-1", "AP-1", "AP-2"]);
    const proposed = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.5 });
    await editEdgeProposal(g.store, g.model, S, proposed.edge_id!, { confidence: null, by: "user" });
    await acceptEdge(g.store, proposed.edge_id!);
    expect(await g.store.graph.getEdge(proposed.edge_id!)).toMatchObject({ status: null, confidence: null });

    // A change proposal cleared to unrated makes the current edge unrated on accept.
    const rated = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-2", confidence: 0.8, by_person: true });
    const change = await proposeEdgeChange(g.store, g.model, S, { id: rated.edge_id!, values: { confidence: 0.4 } });
    await editEdgeProposal(g.store, g.model, S, change.edge_id!, { confidence: null });
    await acceptEdge(g.store, change.edge_id!);
    expect((await g.store.graph.getEdge(rated.edge_id!))!.confidence).toBeNull();

    // The same for a node.
    await g.store.graph.updateNode("AP-1", { confidence: 0.9 });
    const nodeChange = await proposeNodeChange(g.store, g.model, { id: "AP-1", values: { confidence: 0.5 } });
    await editNodeProposal(g.store, g.model, nodeChange.node_id, { confidence: null });
    await acceptNode(g.store, g.model, nodeChange.node_id);
    expect((await g.store.graph.getNode("AP-1"))!.confidence).toBeNull();
  });

  it("AC-070.3, AC-070.4: the one-time migration clears existence flags and keeps values people and agents wrote", async () => {
    const since = "2026-12-01T00:00:00.000Z";
    await entities(g.store, ["PR-1", "AP-1", "AP-2", "AP-3"]);
    await g.store.graph.writeNode({ id: "AP-9", kind: "entity", layer: "core", type: "App", state: "baseline", title: "Made by ingest", confidence: 1, created_by: "ingest" });
    await g.store.graph.writeNode({ id: "AP-8", kind: "entity", layer: "core", type: "App", state: "baseline", title: "Set by an agent", confidence: 1, created_by: "agent" });
    await g.store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "A note", confidence: 1, created_by: "ingest", note: { path: "systems/a.md" } });
    await g.store.graph.writeNode({ id: "SRC-1", kind: "source", layer: "core", title: "A link", confidence: 1, source: { source_kind: "web", locator: "https://example.com" } });
    await g.store.graph.writeNode({
      id: "MEM-1",
      kind: "entity",
      layer: "working",
      title: "Rosterline",
      props: { promotion_proposal: { type: "App", confidence: 0.6, by: "ingest" } },
    });
    const write = (id: string, to: string, confidence: number, over: Record<string, unknown> = {}) =>
      g.store.graph.writeEdge({ id, type: "RUNS_ON", from: "PR-1", to, layer: "core", state: "baseline", confidence, ...over });
    await g.store.graph.writeEdge({ id: "EDG-link", type: "DESCRIBES", from: "NOTE-1", to: "AP-9", layer: "core", state: "baseline", confidence: 1, created_by: "ingest", props: { role: "primary" } });
    await write("EDG-person", "AP-1", 0.6, { created_by: "user" });
    await write("EDG-d49", "AP-2", 1, { props: { accepted_at: "2026-11-01T00:00:00.000Z" } });
    await write("EDG-060", "AP-3", 1, { props: { accepted_at: "2026-12-05T00:00:00.000Z" } });

    const report = await migrateConfidence(g.store, { proposalsSince: since });
    expect(report).toEqual({ notes_and_sources: 2, entities: 1, links: 1, accepted_edges: 1, proposals: 1 });
    expect((await g.store.graph.getNode("NOTE-1"))!.confidence).toBeNull();
    expect((await g.store.graph.getNode("SRC-1"))!.confidence).toBeNull();
    expect((await g.store.graph.getNode("AP-9"))!.confidence).toBeNull();
    expect((await g.store.graph.getNode("AP-8"))!.confidence).toBe(1);
    expect((await g.store.graph.getEdge("EDG-link"))!.confidence).toBeNull();
    expect((await g.store.graph.getEdge("EDG-person"))!.confidence).toBe(0.6);
    expect((await g.store.graph.getEdge("EDG-d49"))!.confidence).toBeNull();
    expect((await g.store.graph.getEdge("EDG-060"))!.confidence).toBe(1);
    expect((await g.store.graph.getNode("MEM-1"))!.props.promotion_proposal).toEqual({ type: "App", score: 0.6, by: "ingest" });
    // A second run finds nothing.
    expect(await migrateConfidence(g.store, { proposalsSince: since })).toEqual({ notes_and_sources: 0, entities: 0, links: 0, accepted_edges: 0, proposals: 0 });
  });

  it("AC-070.17: a viewpoint with a minimum on one relation leaves out that relation's weak and unrated edges; other relations are unchanged", async () => {
    await entities(g.store, ["PR-1", "PR-2", "PR-3", "AP-1", "TM-1"]);
    const edge = (type: string, from: string, to: string, confidence?: number) =>
      proposeEdge(g.store, g.model, S, { type, from, to, ...(confidence !== undefined ? { confidence } : {}), by_person: true });
    const strong = await edge("RUNS_ON", "PR-1", "AP-1", 0.8);
    await edge("RUNS_ON", "PR-2", "AP-1", 0.4);
    await edge("RUNS_ON", "PR-3", "AP-1");
    const owned = await edge("OWNED_BY", "PR-2", "TM-1", 0.1);
    const raw = { title: "Apps", scope: { domains: ["processes", "systems", "org"], types: ["Process"], relations: ["RUNS_ON", "OWNED_BY"], min_confidence: { RUNS_ON: 0.6 } } };
    expect(validate(raw, g.model)).toEqual([]);
    expect(validate({ ...raw, scope: { ...raw.scope, min_confidence: { NOPE: 2 } } }, g.model)).toEqual(
      expect.arrayContaining(["scope.min_confidence names relation NOPE, which is not in the catalog.", "scope.min_confidence.NOPE must be a number from 0 to 1."]),
    );
    const run = await runViewpoint(g.store, g.model, normalize("apps", raw));
    expect(run.edges.map((e) => e.id).sort()).toEqual([strong.edge_id, owned.edge_id].sort());
  });
});
