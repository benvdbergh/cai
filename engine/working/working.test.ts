// FEAT-012 working layer: remember, resolution against the core, promotion and merge. Runs on LadybugDB.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_GRAPH_SETTINGS as S, proposeEdge } from "../graph/index.ts";
import { DIM, entities, openTestGraph, type TestGraph } from "../graph/testing.ts";
import { type MapRelation, mergeWorking, promote, promotionCandidates, rejectPromotion, remember, WorkingError } from "./index.ts";

let g: TestGraph;
beforeEach(async () => {
  g = await openTestGraph();
});
afterEach(async () => {
  await g.cleanup();
});

const rem = (req: Parameters<typeof remember>[3], options?: Parameters<typeof remember>[4]) => remember(g.store, g.model, S, req, options);
const vec = (...xs: number[]) => [...xs, ...Array(DIM - xs.length).fill(0)];

describe("working layer with remember, resolution and promotion (FEAT-012)", () => {
  it("AC-012.1: remember creates a working node with a MEM- ID, its evidence and writer, outside the core", async () => {
    const r = await rem({ title: "Vendor switch rumour", summary: "Heard at the town hall", evidence: ["session:abc"], created_by: "agent:claude" });
    expect(r.outcome).toBe("created");
    expect(r.node_id).toMatch(/^MEM-[0-9a-f]{8}-[0-9a-f]{4}$/);
    expect(await g.store.graph.getNode(r.node_id)).toMatchObject({ layer: "working", kind: "entity", domain: null, state: null, evidence: ["session:abc"], created_by: "agent:claude" });
    expect(await g.store.graph.getTypedNode(r.node_id)).toBeUndefined();
  });

  it("AC-012.2: an exact title or alias match, in any case, reuses the core node; the relation attaches to it and the use is counted", async () => {
    await entities(g.store, ["AP-1"], { title: "Billing Hub", aliases: ["BHub"] });
    await entities(g.store, ["PR-1"]);
    const r = await rem({ title: "billing hub", relations: [{ relation: "is slow during", to: "PR-1" }] });
    expect(r).toMatchObject({ outcome: "core", node_id: "AP-1", edges: [{ outcome: "add" }] });
    expect(await g.store.graph.findEdges({ from: "AP-1", layer: "working" })).toMatchObject([{ type: "is slow during", to: "PR-1" }]);
    expect((await rem({ title: "BHUB" })).node_id).toBe("AP-1");
    const reused = await g.store.graph.getNode("AP-1");
    expect(reused!.use_count).toBe(2);
    expect(reused!.last_seen).toBeTruthy();
    // The reuse is a use, so the stored priority matches that last_seen and use_count (03 · Priority).
    expect(reused!.priority).toBe(1);
    expect(await g.store.graph.findNodes({ layer: "working" })).toHaveLength(0);
  });

  it("AC-012.3: an exact match on a live working node reuses it, so its evidence grows", async () => {
    const a = await rem({ title: "Data lake idea", evidence: ["vault/a.md"] });
    const b = await rem({ title: "DATA LAKE IDEA", evidence: ["vault/b.md", "vault/a.md"] });
    expect(b).toMatchObject({ outcome: "working", node_id: a.node_id });
    expect((await g.store.graph.getNode(a.node_id))!.evidence).toEqual(["vault/a.md", "vault/b.md"]);
  });

  it.skipIf(process.env.CAI_LOCAL_NOEXT)("AC-012.4: similarity at or above resolution.merge_threshold creates the working node and a merge proposal", async () => {
    await entities(g.store, ["AP-1"], { title: "Billing Hub", embedding: vec(1, 0, 0, 0) });
    const near = await rem({ title: "The billing platform" }, { embed: async () => vec(0.99, 0.05, 0, 0) });
    expect(near.outcome).toBe("created");
    expect(near.merge_proposal).toMatchObject({ into: "AP-1" });
    expect((await g.store.graph.getNode(near.node_id))!.props.merge_proposal).toMatchObject({ into: "AP-1" });
    const far = await rem({ title: "Something else" }, { embed: async () => vec(0, 1, 0, 0) });
    expect(far.merge_proposal).toBeUndefined();
  });

  it("AC-012.5: a preference is a working node with the label preference", async () => {
    const r = await rem({ title: "Answer in short bullets", label: "preference" });
    expect(await g.store.graph.getNode(r.node_id)).toMatchObject({ layer: "working", type: "preference", type_label: "preference" });
  });

  it("AC-012.6: candidates need min_evidence and min_confidence; a rejected one returns only once its evidence grows by min_evidence", async () => {
    const one = await rem({ title: "Once", evidence: ["e1"] });
    const two = await rem({ title: "Twice", evidence: ["e1", "e2"] });
    const weak = await rem({ title: "Weak", evidence: ["e1", "e2"] });
    const classify = async (n: { id: string }) => ({ type: "App", confidence: n.id === weak.node_id ? 0.2 : 0.8 });
    expect((await promotionCandidates(g.store, S, classify)).map((c) => c.id)).toEqual([two.node_id]);
    expect(one.node_id).toBeDefined();
    await rejectPromotion(g.store, two.node_id);
    expect(await promotionCandidates(g.store, S, classify)).toEqual([]);
    await rem({ title: "Twice", evidence: ["e3"] });
    expect(await promotionCandidates(g.store, S, classify)).toEqual([]);
    await rem({ title: "Twice", evidence: ["e4"] });
    expect((await promotionCandidates(g.store, S, classify)).map((c) => c.id)).toEqual([two.node_id]);
  });

  it("AC-012.7: promotion creates the core node, archives the working one, maps working edges to core and re-points the rest", async () => {
    await entities(g.store, ["PR-1"]);
    const item = await rem({ title: "Ledger service", evidence: ["e1", "e2"], relations: [{ relation: "is used by", to: "PR-1" }] });
    const other = await rem({ title: "Loose thought", relations: [{ relation: "about", to: item.node_id }] });
    // The mapping names RUNS_ON, which the catalog allows only from Process to App: the core edge is
    // refused, so the working edge stays working and is re-pointed. The edge from "Loose thought" has a working end.
    const mapToCore: MapRelation = async () => ({ relation: "RUNS_ON", confidence: 0.8 });
    const r = await promote(g.store, g.model, S, { id: item.node_id, type: "App", confidence: 0.8, props: { vendor: "Acme" } }, mapToCore);
    expect(r.node_id).toMatch(/^AP-[0-9a-f]{8}-[0-9a-f]{4}$/);
    expect(await g.store.graph.getTypedNode(r.node_id)).toMatchObject({ layer: "core", type: "App", state: "baseline", aliases: [item.node_id], evidence: ["e1", "e2"], props: { vendor: "Acme" } });
    expect(await g.store.graph.getNode(item.node_id)).toMatchObject({ status: "archived", props: { promoted_to: r.node_id } });
    const fromNew = await g.store.graph.findEdges({ from: r.node_id, current: true });
    expect(fromNew).toMatchObject([{ layer: "working", type: "is used by", to: "PR-1" }]);
    expect(await g.store.graph.findEdges({ to: r.node_id, current: true })).toMatchObject([{ layer: "working", from: other.node_id, type: "about" }]);
    expect(await g.store.graph.findEdges({ from: item.node_id, current: true })).toHaveLength(0);
  });

  it("AC-012.8: a working edge between two nodes that are now core becomes a core edge through the relation mapping", async () => {
    await entities(g.store, ["AP-1"]);
    const item = await rem({ title: "Month-end close", relations: [{ relation: "runs on", to: "AP-1" }] });
    const r = await promote(g.store, g.model, S, { id: item.node_id, type: "Process", confidence: 0.9 }, async () => ({ relation: "RUNS_ON", confidence: 0.6 }));
    expect(r.edges).toMatchObject([{ outcome: "add", queued: true }]);
    expect(await g.store.graph.findEdges({ from: r.node_id, current: true, proposals: "include" })).toMatchObject([{ layer: "core", type: "RUNS_ON", to: "AP-1", confidence: 0.6 }]);
    const old = await g.store.graph.findEdges({ from: item.node_id });
    expect(old[0]!.valid_to).not.toBeNull();
    expect(old[0]!.props.promoted_to).toBe(r.edges[0]!.edge_id);
  });

  it("AC-012.14: promotion below confidence.floor is refused, and a promotion that fails half-way changes nothing", async () => {
    await entities(g.store, ["AP-1"]);
    const item = await rem({ title: "Month-end close", relations: [{ relation: "runs on", to: "AP-1" }] });
    await expect(promote(g.store, g.model, S, { id: item.node_id, type: "Process", confidence: S.floor - 0.1 })).rejects.toMatchObject({ code: "bad-request" });
    const failing: MapRelation = async () => {
      throw new Error("classifier unavailable");
    };
    await expect(promote(g.store, g.model, S, { id: item.node_id, type: "Process", confidence: 0.9 }, failing)).rejects.toThrow("classifier unavailable");
    expect(await g.store.graph.getNode(item.node_id)).toMatchObject({ status: "active" });
    expect(await g.store.graph.findNodes({ layer: "core", name: "Month-end close" })).toEqual([]);
    expect(await g.store.graph.findEdges({ from: item.node_id, current: true })).toHaveLength(1);
  });

  it("promotion writes an embedding from title and summary when an embedder is given, and stays full-text searchable without one", async () => {
    const plain = await rem({ title: "Unembedded service", summary: "Still findable" });
    const created = await promote(g.store, g.model, S, { id: plain.node_id, type: "App", confidence: 0.9 });
    expect((await g.store.vectors.textNodes("Unembedded", { k: 5 })).map((m) => m.id)).toContain(created.node_id);

    const item = await rem({ title: "Ledger service", summary: "Closes the month" });
    const seen: string[] = [];
    const embedded = await promote(g.store, g.model, S, { id: item.node_id, type: "App", confidence: 0.9 }, undefined, {
      embed: async (text) => {
        seen.push(text);
        return vec(1, 0, 0, 0);
      },
    });
    expect(seen).toEqual(["Ledger service\nCloses the month"]);
    expect((await g.store.vectors.nearestNodes(vec(1, 0, 0, 0), { k: 5, layer: "core", kind: "entity" })).map((n) => n.id)).toContain(embedded.node_id);
  });

  it("AC-012.9: merging makes the working ID an alias of the core node, appends its evidence and archives it", async () => {
    await entities(g.store, ["AP-1"], { evidence: ["vault/app.md"] });
    await entities(g.store, ["PR-1"]);
    const item = await rem({ title: "Billing thing", evidence: ["session:1"], relations: [{ relation: "slows", to: "PR-1" }] });
    await mergeWorking(g.store, g.model, S, item.node_id, "AP-1");
    expect(await g.store.graph.getTypedNode("AP-1")).toMatchObject({ aliases: [item.node_id], evidence: ["vault/app.md", "session:1"] });
    expect(await g.store.graph.getNode(item.node_id)).toMatchObject({ status: "archived", props: { merged_into: "AP-1" } });
    expect(await g.store.graph.findEdges({ from: "AP-1", current: true })).toMatchObject([{ layer: "working", type: "slows", to: "PR-1" }]);
    await expect(mergeWorking(g.store, g.model, S, item.node_id, "AP-1")).rejects.toBeInstanceOf(WorkingError);
  });

  it("AC-012.10: remember refuses a body without a title or with unknown fields", async () => {
    await expect(rem({ title: " " })).rejects.toMatchObject({ code: "bad-request" });
    await expect(rem({ title: "x", colour: "red" } as never)).rejects.toMatchObject({ code: "bad-request" });
    await expect(proposeEdge(g.store, g.model, S, { type: "x", from: "a", to: "b", confidence: 2 })).rejects.toMatchObject({ code: "bad-proposal" });
  });
});
