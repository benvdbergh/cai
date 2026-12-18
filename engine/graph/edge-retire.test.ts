// FEAT-072: retire an edge and change a note link's role by proposal.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acceptEdge, DEFAULT_GRAPH_SETTINGS as S, editEdgeProposal, proposeEdge, proposeEdgeChange, rejectEdge } from "./index.ts";
import { entities, openTestGraph, type TestGraph } from "./testing.ts";

let g: TestGraph;
beforeEach(async () => {
  g = await openTestGraph();
});
afterEach(async () => {
  await g.cleanup();
});

const edge = (type: string, from: string, to: string, confidence = 0.9) =>
  proposeEdge(g.store, g.model, S, { type, from, to, confidence, evidence: ["vault/a.md"], by_person: true });
const note = (id: string, path: string) => g.store.graph.writeNode({ id, kind: "note", layer: "core", title: id, status: "active", note: { path, note_kind: "note" } });
const link = (id: string, from: string, to: string, role: "primary" | "supporting") =>
  g.store.graph.writeEdge({ id, type: "DESCRIBES", from, to, layer: "core", state: "baseline", evidence: ["systems/app.md"], props: { role } });
const change = (id: string, values: Record<string, unknown>, created_by = "agent") =>
  proposeEdgeChange(g.store, g.model, S, { id, values, evidence: ["vault/b.md"], created_by, rationale: "The evidence changed" });

describe("retire an edge by proposal (FEAT-072)", () => {
  it("AC-072.1: a retire proposal waits in review, names the edge, and the edge stays current", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const original = await edge("RUNS_ON", "PR-1", "AP-1");
    const r = await change(original.edge_id!, { retire: true });
    expect(r).toMatchObject({ outcome: "update", queued: true, proposes: original.edge_id });
    expect(await g.store.graph.getEdge(r.edge_id!)).toMatchObject({
      type: "RUNS_ON",
      from: "PR-1",
      to: "AP-1",
      status: "proposed",
      evidence: ["vault/a.md", "vault/b.md"],
      props: { retire: true, proposes: original.edge_id, rationale: "The evidence changed" },
    });
    expect(await g.store.graph.getEdge(original.edge_id!)).toMatchObject({ valid_to: null, status: null });
    expect((await g.store.graph.findEdges({ from: "PR-1", current: true })).map((e) => e.id)).toEqual([original.edge_id]);
  });

  it("AC-072.2: a retire with another value, or on an edge that is not current, is refused and writes nothing", async () => {
    await entities(g.store, ["PR-1", "AP-1", "AP-2"]);
    const original = await edge("RUNS_ON", "PR-1", "AP-1");
    await expect(change(original.edge_id!, { retire: true, confidence: 0.2 })).rejects.toMatchObject({ code: "bad-proposal", apiCode: "bad-param" });
    await expect(change(original.edge_id!, { retire: true, to: "AP-2" })).rejects.toMatchObject({ code: "bad-proposal" });
    await expect(change(original.edge_id!, { retire: false })).rejects.toMatchObject({ code: "bad-proposal" });
    expect(await g.store.graph.findEdges({ proposals: "only" })).toEqual([]);

    const moved = await change(original.edge_id!, { to: "AP-2" });
    await acceptEdge(g.store, moved.edge_id!);
    await expect(change(original.edge_id!, { retire: true })).rejects.toMatchObject({ code: "not-current", apiCode: "conflict" });
    await expect(change(moved.edge_id!, { retire: true }, "other")).resolves.toMatchObject({ queued: true });
    const proposal = (await g.store.graph.findEdges({ proposals: "only" }))[0]!;
    await expect(change(proposal.id, { retire: true })).rejects.toMatchObject({ code: "not-current" });
  });

  it("AC-072.3: accepting a retire closes the edge with no successor, keeps its earlier versions, and default reads leave it out", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const original = await edge("RUNS_ON", "PR-1", "AP-1");
    const weaker = await change(original.edge_id!, { confidence: 0.5 });
    await acceptEdge(g.store, weaker.edge_id!);
    const previous = (await g.store.graph.getEdge(original.edge_id!))!.props.previous_version as string;

    const retire = await change(original.edge_id!, { retire: true });
    expect(await acceptEdge(g.store, retire.edge_id!)).toEqual({ edge_id: original.edge_id, superseded: [original.edge_id] });
    const closed = (await g.store.graph.getEdge(original.edge_id!))!;
    expect(closed.valid_to).not.toBeNull();
    expect(closed).toMatchObject({ status: null, confidence: 0.5, evidence: ["vault/a.md", "vault/b.md"], props: { previous_version: previous, retired_at: closed.valid_to } });
    expect(closed.props.superseded_by).toBeUndefined();
    expect(await g.store.graph.getEdge(retire.edge_id!)).toBeUndefined();
    expect(await g.store.graph.getEdge(previous)).toMatchObject({ status: "superseded", confidence: 0.9 });
    expect(await g.store.graph.findEdges({ from: "PR-1", current: true })).toEqual([]);
    expect(await g.store.graph.findEdges({ from: "PR-1", current: true, proposals: "only" })).toEqual([]);
  });

  it("AC-072.4: a rejected retire is kept as rejected and the edge stays current", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const original = await edge("RUNS_ON", "PR-1", "AP-1");
    const retire = await change(original.edge_id!, { retire: true });
    await rejectEdge(g.store, retire.edge_id!);
    expect(await g.store.graph.getEdge(retire.edge_id!)).toMatchObject({ status: "rejected", props: { retire: true, proposes: original.edge_id } });
    expect(await g.store.graph.getEdge(original.edge_id!)).toMatchObject({ valid_to: null, status: null });
    expect((await g.store.graph.findEdges({ from: "PR-1", current: true })).map((e) => e.id)).toEqual([original.edge_id]);
  });

  it("AC-072.14: a second retire from the same proposer replaces the earlier open proposal; another proposer's stays", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const original = await edge("RUNS_ON", "PR-1", "AP-1");
    const first = await change(original.edge_id!, { retire: true });
    const other = await change(original.edge_id!, { retire: true }, "someone-else");
    const second = await change(original.edge_id!, { retire: true });
    expect(second.replaced).toEqual([first.edge_id]);
    expect(await g.store.graph.getEdge(first.edge_id!)).toBeUndefined();
    expect((await g.store.graph.findEdges({ proposals: "only" })).map((e) => e.id).sort()).toEqual([other.edge_id, second.edge_id].sort());
  });

  it("a retire proposal has no values to edit", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const original = await edge("RUNS_ON", "PR-1", "AP-1");
    const retire = await change(original.edge_id!, { retire: true });
    await expect(editEdgeProposal(g.store, g.model, S, retire.edge_id!, { confidence: 0.3 })).rejects.toMatchObject({ code: "bad-proposal" });
  });
});

describe("retire and role on the database store (FEAT-072)", () => {
  it("AC-072.3, AC-072.6: a retire and a role change apply on LadybugDB", async () => {
    const db = await openTestGraph({ store: "ladybug" });
    try {
      await entities(db.store, ["PR-1", "AP-1"]);
      await db.store.graph.writeNode({ id: "NOTE-A", kind: "note", layer: "core", title: "App", status: "active", note: { path: "systems/app.md", note_kind: "note" } });
      await db.store.graph.writeEdge({ id: "EDG-S", type: "DESCRIBES", from: "NOTE-A", to: "AP-1", layer: "core", state: "baseline", props: { role: "supporting" } });
      const role = await proposeEdgeChange(db.store, db.model, S, { id: "EDG-S", values: { role: "primary" }, created_by: "agent" });
      await acceptEdge(db.store, role.edge_id!);
      expect((await db.store.graph.getTypedEdge("EDG-S"))!.props.role).toBe("primary");

      const runs = await proposeEdge(db.store, db.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", by_person: true });
      const retire = await proposeEdgeChange(db.store, db.model, S, { id: runs.edge_id!, values: { retire: true }, created_by: "agent" });
      expect((await db.store.graph.getEdge(retire.edge_id!))!.props.retire).toBe(true);
      await acceptEdge(db.store, retire.edge_id!);
      expect((await db.store.graph.getEdge(runs.edge_id!))!.valid_to).not.toBeNull();
      expect(await db.store.graph.findEdges({ from: "PR-1", current: true, proposals: "include" })).toEqual([]);
    } finally {
      await db.cleanup();
    }
  });
});

describe("change a note link's role by proposal (FEAT-072)", () => {
  beforeEach(async () => {
    await entities(g.store, ["AP-1", "AP-2"]);
    await note("NOTE-A", "systems/app.md");
    await note("NOTE-B", "systems/other.md");
  });

  it("AC-072.6: accepting a role proposal writes the role onto the original, which keeps its ID, and keeps the replaced version", async () => {
    await link("EDG-S", "NOTE-A", "AP-1", "supporting");
    const r = await change("EDG-S", { role: "primary" });
    expect(r).toMatchObject({ queued: true, proposes: "EDG-S" });
    expect(await g.store.graph.getEdge(r.edge_id!)).toMatchObject({ type: "DESCRIBES", status: "proposed", props: { role: "primary", proposes: "EDG-S" } });
    expect((await g.store.graph.getEdge("EDG-S"))!.props.role).toBe("supporting");

    expect(await acceptEdge(g.store, r.edge_id!)).toEqual({ edge_id: "EDG-S", superseded: [] });
    expect(await g.store.graph.getEdge("EDG-S")).toMatchObject({ valid_to: null, status: null, props: { role: "primary" } });
    expect((await g.store.graph.getTypedEdge("EDG-S"))!.props.role).toBe("primary");
    const previous = (await g.store.graph.getEdge("EDG-S"))!.props.previous_version as string;
    expect(await g.store.graph.getEdge(previous)).toMatchObject({ status: "superseded", props: { role: "supporting", superseded_by: "EDG-S" } });
    // The same role again is the link as it is.
    expect(await change("EDG-S", { role: "primary" })).toMatchObject({ outcome: "ignore" });
  });

  it("AC-072.8: a primary role is refused while the note or the entity has a current primary link", async () => {
    await link("EDG-P", "NOTE-A", "AP-1", "primary");
    await link("EDG-S", "NOTE-A", "AP-2", "supporting");
    await link("EDG-B", "NOTE-B", "AP-1", "supporting");
    await expect(change("EDG-S", { role: "primary" })).rejects.toMatchObject({ code: "primary-taken", apiCode: "conflict", message: expect.stringContaining("EDG-P") });
    await expect(change("EDG-B", { role: "primary" })).rejects.toMatchObject({ code: "primary-taken", message: expect.stringContaining("entity AP-1") });
    expect(await g.store.graph.findEdges({ proposals: "only" })).toEqual([]);
  });

  it("AC-072.8: accepting re-checks the primary link; a refused accept leaves the item open", async () => {
    await link("EDG-1", "NOTE-A", "AP-1", "supporting");
    await link("EDG-2", "NOTE-A", "AP-2", "supporting");
    const first = await change("EDG-1", { role: "primary" });
    const second = await change("EDG-2", { role: "primary" });
    await acceptEdge(g.store, first.edge_id!);
    await expect(acceptEdge(g.store, second.edge_id!)).rejects.toMatchObject({ code: "primary-taken", message: expect.stringContaining("EDG-1") });
    expect(await g.store.graph.getEdge(second.edge_id!)).toMatchObject({ status: "proposed", props: { role: "primary" } });
    expect((await g.store.graph.getEdge("EDG-2"))!.props.role).toBe("supporting");
  });

  it("AC-072.9: a role on an edge that is not DESCRIBES is refused", async () => {
    await entities(g.store, ["PR-1"]);
    const runs = await edge("RUNS_ON", "PR-1", "AP-1");
    await expect(change(runs.edge_id!, { role: "primary" })).rejects.toMatchObject({ code: "bad-proposal", apiCode: "bad-param" });
    const proposed = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-2", propose: true });
    await expect(editEdgeProposal(g.store, g.model, S, proposed.edge_id!, { role: "primary" })).rejects.toMatchObject({ code: "bad-proposal" });
  });

  it("AC-072.11: editing a role onto a DESCRIBES proposal takes the role, with the primary check", async () => {
    const proposed = await proposeEdge(g.store, g.model, S, { type: "DESCRIBES", from: "NOTE-A", to: "AP-1", props: { role: "supporting" }, propose: true });
    expect(await editEdgeProposal(g.store, g.model, S, proposed.edge_id!, { role: "primary", by: "user" })).toEqual({ id: proposed.edge_id, replaced: null });
    expect(await g.store.graph.getEdge(proposed.edge_id!)).toMatchObject({ status: "proposed", props: { role: "primary", edited_by: "user" } });

    await link("EDG-P", "NOTE-B", "AP-2", "primary");
    const other = await proposeEdge(g.store, g.model, S, { type: "DESCRIBES", from: "NOTE-B", to: "AP-1", props: { role: "supporting" }, propose: true });
    await expect(editEdgeProposal(g.store, g.model, S, other.edge_id!, { role: "primary" })).rejects.toMatchObject({ code: "primary-taken", message: expect.stringContaining("EDG-P") });
    expect((await g.store.graph.getEdge(other.edge_id!))!.props.role).toBe("supporting");
  });
});
