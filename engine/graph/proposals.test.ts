// FEAT-060 proposals: changes to current edges and nodes, edits before accept, accept and reject.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  acceptEdge,
  acceptNode,
  convertLegacyQueue,
  createEntity,
  DEFAULT_GRAPH_SETTINGS as S,
  editEdgeProposal,
  editNodeProposal,
  ProposalEditRefused,
  proposeEdge,
  proposeEdgeChange,
  proposeNodeChange,
  rejectNode,
} from "./index.ts";
import { entities, openTestGraph, type TestGraph } from "./testing.ts";

let g: TestGraph;
beforeEach(async () => {
  g = await openTestGraph();
});
afterEach(async () => {
  await g.cleanup();
});

const edge = (type: string, from: string, to: string, confidence = 0.9, over = {}) =>
  proposeEdge(g.store, g.model, S, { type, from, to, confidence, evidence: ["vault/a.md"], by_person: true, ...over });

describe("proposals (FEAT-060)", () => {
  it("AC-060.5: a proposed change of relation or end closes the original on accept and makes the proposal current", async () => {
    await entities(g.store, ["PR-1", "AP-1", "AP-2"]);
    const original = await edge("RUNS_ON", "PR-1", "AP-1");
    const change = await proposeEdgeChange(g.store, g.model, S, { id: original.edge_id!, values: { to: "AP-2", confidence: 0.7 }, evidence: ["vault/b.md"], created_by: "agent", rationale: "Moved apps" });
    expect(change).toMatchObject({ outcome: "update", queued: true, proposes: original.edge_id });
    expect(await g.store.graph.getEdge(change.edge_id!)).toMatchObject({ to: "AP-2", confidence: 0.7, status: "proposed", props: { rationale: "Moved apps" } });
    const { superseded } = await acceptEdge(g.store, change.edge_id!);
    expect(superseded).toEqual([original.edge_id]);
    expect((await g.store.graph.getEdge(original.edge_id!))!.valid_to).not.toBeNull();
    expect(await g.store.graph.getEdge(change.edge_id!)).toMatchObject({ status: null, confidence: 0.7, props: { proposes: null, rationale: null } });
    expect((await g.store.graph.findEdges({ from: "PR-1", current: true })).map((e) => e.to)).toEqual(["AP-2"]);
  });

  it("AC-060.8: editing a proposed edge's confidence or state keeps its evidence and records the editor", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const p = await edge("RUNS_ON", "PR-1", "AP-1", 0.4, { propose: true });
    expect(await editEdgeProposal(g.store, g.model, S, p.edge_id!, { confidence: 0.55, state: "target", by: "user" })).toEqual({ id: p.edge_id, replaced: null });
    expect(await g.store.graph.getEdge(p.edge_id!)).toMatchObject({ confidence: 0.55, state: "target", evidence: ["vault/a.md"], props: { edited_by: "user" } });
    // covers: AC-061.8 — accepting applies the edited confidence.
    await acceptEdge(g.store, p.edge_id!);
    expect(await g.store.graph.getEdge(p.edge_id!)).toMatchObject({ confidence: 0.55, status: null });
  });

  it("AC-060.9: an edit to a relation or end the catalog refuses changes nothing; an allowed one writes the proposal again", async () => {
    await entities(g.store, ["PR-1", "AP-1", "TM-1"]);
    const p = await edge("RUNS_ON", "PR-1", "AP-1", 0.4, { propose: true });
    const refused = await editEdgeProposal(g.store, g.model, S, p.edge_id!, { to: "TM-1" }).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ProposalEditRefused);
    expect(refused).toMatchObject({ field: "to", finding: { rule: "endpoint-not-allowed" } });
    await expect(editEdgeProposal(g.store, g.model, S, p.edge_id!, { type: "INVENTED" })).rejects.toMatchObject({ field: "type", finding: { rule: "unknown-relation" } });
    expect(await g.store.graph.getEdge(p.edge_id!)).toMatchObject({ type: "RUNS_ON", to: "AP-1" });

    const moved = await editEdgeProposal(g.store, g.model, S, p.edge_id!, { type: "OWNED_BY", to: "TM-1", by: "user" });
    expect(moved.replaced).toBe(p.edge_id);
    expect(await g.store.graph.getEdge(p.edge_id!)).toBeUndefined();
    expect(await g.store.graph.getEdge(moved.id)).toMatchObject({ type: "OWNED_BY", to: "TM-1", status: "proposed", confidence: 0.4, evidence: ["vault/a.md"], props: { edited_by: "user" } });
    await expect(editEdgeProposal(g.store, g.model, S, "EDG-missing", { confidence: 1 })).rejects.toMatchObject({ code: "not-found" });
  });

  it("an edit of an item that is not a proposal is refused", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const current = await edge("RUNS_ON", "PR-1", "AP-1");
    await expect(editEdgeProposal(g.store, g.model, S, current.edge_id!, { confidence: 0.2 })).rejects.toMatchObject({ code: "not-proposal" });
  });

  it("AC-060.6: a node change is a proposed copy; accepting writes the values onto the original, which keeps its ID", async () => {
    const { node_id } = await createEntity(g.store, g.model, S, { type: "App", title: "CRM", confidence: 0.9, props: { vendor: "Acme" } });
    const p = await proposeNodeChange(g.store, g.model, { id: node_id, values: { title: "CRM Cloud", confidence: 0.8, props: { vendor: "Globex" } }, evidence: ["vault/m.md"], created_by: "agent" });
    expect(p.proposes).toBe(node_id);
    expect(await g.store.graph.getNode(node_id)).toMatchObject({ title: "CRM", confidence: 0.9 });
    expect((await g.store.graph.findNodes({ type: "App" })).map((n) => n.id)).toEqual([node_id]);
    // covers: AC-060.8 for nodes
    await editNodeProposal(g.store, g.model, p.node_id, { summary: "Customer system", by: "user" });
    expect(await acceptNode(g.store, g.model, p.node_id)).toEqual({ node_id });
    expect(await g.store.graph.getNode(node_id)).toMatchObject({ title: "CRM Cloud", summary: "Customer system", confidence: 0.8, status: "active", evidence: ["vault/m.md"], props: { vendor: "Globex" } });
    expect((await g.store.graph.getTypedNode(node_id))!.props.vendor).toBe("Globex");
    expect(await g.store.graph.getNode(p.node_id)).toBeUndefined();
    // AC-060.16: the replaced values are kept as a superseded version, out of default reads.
    const previousId = (await g.store.graph.getNode(node_id))!.props.previous_version as string;
    expect(await g.store.graph.getNode(previousId)).toMatchObject({ title: "CRM", confidence: 0.9, status: "superseded", props: { superseded_by: node_id } });
    expect((await g.store.graph.getTypedNode(previousId))!.props.vendor).toBe("Acme");
    expect((await g.store.graph.findNodes({ type: "App" })).map((n) => n.id)).toEqual([node_id]);
  });

  it("AC-060.7: a rejected node proposal is kept as rejected, out of default reads, and leaves the original unchanged", async () => {
    const { node_id } = await createEntity(g.store, g.model, S, { type: "App", title: "CRM" });
    const p = await proposeNodeChange(g.store, g.model, { id: node_id, values: { title: "Other" }, created_by: "agent" });
    await rejectNode(g.store, p.node_id);
    expect(await g.store.graph.getNode(p.node_id)).toMatchObject({ status: "rejected", title: "Other", props: { proposes: node_id } });
    expect((await g.store.graph.findNodes({ type: "App" })).map((n) => n.id)).toEqual([node_id]);
    expect((await g.store.graph.getNode(node_id))!.title).toBe("CRM");
  });

  it("a proposed new node waits until accepted, then is active", async () => {
    const { node_id, proposed } = await createEntity(g.store, g.model, S, { type: "Team", title: "Data team", confidence: 0.2, propose: true });
    expect(proposed).toBe(true);
    expect(await g.store.graph.findNodes({ type: "Team" })).toEqual([]);
    await acceptNode(g.store, g.model, node_id);
    expect(await g.store.graph.getNode(node_id)).toMatchObject({ status: "active", confidence: 0.2 });
  });

  it("convertLegacyQueue marks edges that waited in the old queue as proposals and leaves accepted ones", async () => {
    await entities(g.store, ["PR-1", "AP-1", "AP-2"]);
    await g.store.graph.writeEdge({ id: "EDG-old", type: "RUNS_ON", from: "PR-1", to: "AP-1", layer: "core", state: "baseline", confidence: 0.5 });
    await g.store.graph.writeEdge({ id: "EDG-ok", type: "RUNS_ON", from: "PR-1", to: "AP-2", layer: "core", state: "baseline", confidence: 0.5, props: { accepted_at: "2026-12-01T00:00:00.000Z" } });
    expect(await convertLegacyQueue(g.store, S.classifier.sureScore)).toEqual(["EDG-old"]);
    expect((await g.store.graph.getEdge("EDG-old"))!.status).toBe("proposed");
    expect((await g.store.graph.getEdge("EDG-ok"))!.status).toBeNull();
  });
});
