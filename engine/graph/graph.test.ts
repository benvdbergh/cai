// FEAT-010 generic edge model with confidence and reconciliation, and FEAT-011 baseline and
// target state, the relation vocabulary and the impact query. Runs on the in-memory store, except
// the impact query, which runs named Cypher queries on LadybugDB.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadModel } from "../model/load.ts";
import { impact, parseImpactRequest, prepareQueries, QueryError, relationVocabulary } from "../query/index.ts";
import { acceptEdge, DEFAULT_GRAPH_SETTINGS as S, EdgeError, proposeEdge, movedSettings, readGraphSettings, realize, rejectEdge, supersedeEdge } from "./index.ts";
import { entities, openTestGraph, type TestGraph, testWorkspace } from "./testing.ts";

let g: TestGraph;
beforeEach(async () => {
  g = await openTestGraph();
});
afterEach(async () => {
  await g.cleanup();
});

// An agent's write at autonomy level auto: caid passes propose false (FEAT-060, FEAT-070).
const core = (type: string, from: string, to: string, confidence: number | null = 0.9, over = {}) =>
  proposeEdge(g.store, g.model, S, { type, from, to, confidence, evidence: ["vault/a.md"], propose: false, ...over });
// A pipeline's write: nobody set propose, so it is a proposal whatever its score (FEAT-070).
const piped = (type: string, from: string, to: string, confidence = 0.9, over = {}) => proposeEdge(g.store, g.model, S, { type, from, to, confidence, evidence: ["vault/a.md"], ...over });

describe("generic edge model with confidence and reconciliation (FEAT-010)", () => {
  it("AC-010.1: a new edge is added with valid_from equal to recorded_at, current, in the typed and generic tables", async () => {
    await entities(g.store, ["PR-1", "TM-1"]);
    const r = await core("OWNED_BY", "PR-1", "TM-1");
    expect(r).toMatchObject({ outcome: "add", queued: false });
    expect(r.edge_id).toMatch(/^EDG-[0-9a-f]{8}-[0-9a-f]{4}$/);
    const e = await g.store.graph.getEdge(r.edge_id!);
    expect(e).toMatchObject({ type: "OWNED_BY", from: "PR-1", to: "TM-1", layer: "core", state: "baseline", confidence: 0.9, valid_to: null });
    expect(e!.valid_from).toBe(e!.recorded_at);
    expect(await g.store.graph.getTypedEdge(r.edge_id!)).toMatchObject({ confidence: 0.9, valid_to: null, evidence: ["vault/a.md"] });
  });

  it("AC-060.1, AC-070.6: a weak edge is kept; a pipeline's edge is stored as a proposal at its confidence, whatever its score", async () => {
    await entities(g.store, ["PR-1", "AP-1", "AP-2", "AP-3"]);
    expect(await piped("RUNS_ON", "PR-1", "AP-3", 0.9)).toMatchObject({ outcome: "add", queued: true });
    const weak = await piped("RUNS_ON", "PR-1", "AP-1", 0.1);
    expect(weak).toMatchObject({ outcome: "add", queued: true });
    expect(await g.store.graph.getEdge(weak.edge_id!)).toMatchObject({ confidence: 0.1, status: "proposed" });
    // Proposals are left out of default reads.
    expect(await g.store.graph.findEdges({ from: "PR-1" })).toHaveLength(0);
    // A person's weak edge applies at once.
    expect(await core("RUNS_ON", "PR-1", "AP-2", 0.2, { by_person: true })).toMatchObject({ outcome: "add", queued: false });
    expect((await g.store.graph.findEdges({ from: "PR-1" })).map((e) => e.confidence)).toEqual([0.2]);
    // The same proposal again updates the open one instead of adding a second.
    expect(await piped("RUNS_ON", "PR-1", "AP-1", 0.15)).toMatchObject({ outcome: "update", edge_id: weak.edge_id, queued: true });
    expect(await g.store.graph.findEdges({ from: "PR-1", to: "AP-1", proposals: "only" })).toHaveLength(1);
  });

  it("AC-010.3: the same edge with new evidence is updated; with nothing new it is ignored", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const first = await core("RUNS_ON", "PR-1", "AP-1", 0.8);
    const again = await core("RUNS_ON", "PR-1", "AP-1", 0.8, { evidence: ["vault/b.md"] });
    expect(again).toMatchObject({ outcome: "update", edge_id: first.edge_id });
    expect(await g.store.graph.getEdge(first.edge_id!)).toMatchObject({ confidence: 0.8, evidence: ["vault/a.md", "vault/b.md"] });
    expect(await g.store.graph.getTypedEdge(first.edge_id!)).toMatchObject({ confidence: 0.8, evidence: ["vault/a.md", "vault/b.md"] });
    expect(await core("RUNS_ON", "PR-1", "AP-1", 0.8)).toMatchObject({ outcome: "ignore", edge_id: first.edge_id });
    expect(await g.store.graph.findEdges({ from: "PR-1" })).toHaveLength(1);
  });

  it("AC-060.2, AC-060.3: a lower confidence for a current edge is a proposed change; accepting it lowers the edge, which keeps its ID", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const first = await core("RUNS_ON", "PR-1", "AP-1", 0.9);
    const change = await piped("RUNS_ON", "PR-1", "AP-1", 0.85, { evidence: ["vault/meeting.md"] });
    expect(change).toMatchObject({ outcome: "update", queued: true, proposes: first.edge_id });
    expect(change.edge_id).not.toBe(first.edge_id);
    expect((await g.store.graph.getEdge(first.edge_id!))!.confidence).toBe(0.9);
    expect(await g.store.graph.getEdge(change.edge_id!)).toMatchObject({ status: "proposed", confidence: 0.85, props: { proposes: first.edge_id } });
    expect(await acceptEdge(g.store, change.edge_id!)).toEqual({ edge_id: first.edge_id, superseded: [] });
    const accepted = await g.store.graph.getEdge(first.edge_id!);
    expect(accepted).toMatchObject({ confidence: 0.85, status: null, evidence: ["vault/a.md", "vault/meeting.md"] });
    expect((await g.store.graph.getTypedEdge(first.edge_id!))!.confidence).toBe(0.85);
    expect(await g.store.graph.getEdge(change.edge_id!)).toBeUndefined();
    // AC-060.16: the replaced values are kept as a superseded version, out of default reads.
    const previous = await g.store.graph.getEdge(accepted!.props.previous_version as string);
    expect(previous).toMatchObject({ type: "RUNS_ON", confidence: 0.9, status: "superseded", evidence: ["vault/a.md"], props: { superseded_by: first.edge_id } });
    expect(previous!.valid_to).not.toBeNull();
    expect((await g.store.graph.findEdges({ from: "PR-1", type: "RUNS_ON" })).map((e) => e.id)).toEqual([first.edge_id]);
    // A person's write applies the new value directly, lower or higher.
    expect(await core("RUNS_ON", "PR-1", "AP-1", 0.6, { by_person: true })).toMatchObject({ outcome: "update", edge_id: first.edge_id, queued: false });
    expect((await g.store.graph.getEdge(first.edge_id!))!.confidence).toBe(0.6);
  });

  it("AC-010.4: a cardinality-one relation at or above trusted supersedes the current edge; both stay", async () => {
    await entities(g.store, ["PR-1", "TM-1", "TM-2"]);
    const old = await core("OWNED_BY", "PR-1", "TM-1");
    const next = await core("OWNED_BY", "PR-1", "TM-2", 0.8, { valid_from: "2026-11-01T00:00:00.000Z" });
    expect(next).toMatchObject({ outcome: "supersede", queued: false, superseded: [old.edge_id] });
    const closed = await g.store.graph.getEdge(old.edge_id!);
    expect(closed!.valid_to).toBe("2026-11-01T00:00:00.000Z");
    expect(closed!.props.superseded_by).toBe(next.edge_id);
    expect((await g.store.graph.getTypedEdge(old.edge_id!))!.valid_to).toBe("2026-11-01T00:00:00.000Z");
    expect((await g.store.graph.findEdges({ from: "PR-1", current: true })).map((e) => e.to)).toEqual(["TM-2"]);
  });

  it("AC-010.5: below trusted the successor waits in the review queue and the old edge stays current until a person decides", async () => {
    await entities(g.store, ["PR-1", "TM-1", "TM-2"]);
    const old = await core("OWNED_BY", "PR-1", "TM-1");
    const next = await piped("OWNED_BY", "PR-1", "TM-2", 0.6);
    expect(next).toMatchObject({ outcome: "supersede", queued: true, superseded: [], pending_supersede: old.edge_id });
    expect((await g.store.graph.getEdge(old.edge_id!))!.valid_to).toBeNull();
    expect((await g.store.graph.getEdge(next.edge_id!))!.props.supersedes).toBe(old.edge_id);
    await supersedeEdge(g.store, old.edge_id!, next.edge_id!);
    const accepted = (await g.store.graph.getEdge(next.edge_id!))!;
    expect((await g.store.graph.getEdge(old.edge_id!))!.valid_to).toBe(accepted.valid_from);
    // covers: AC-060.4 — accepted at its own confidence, no longer a proposal.
    expect(accepted).toMatchObject({ confidence: 0.6, status: null, props: { accepted_at: expect.any(String) } });
    expect((await g.store.graph.getTypedEdge(next.edge_id!))!.confidence).toBe(0.6);
  });

  it("AC-060.4: acceptEdge makes a proposed edge current at its own confidence and closes the edge a successor replaces", async () => {
    await entities(g.store, ["PR-1", "TM-1", "TM-2", "AP-1"]);
    const low = await piped("RUNS_ON", "PR-1", "AP-1", 0.3);
    expect(await acceptEdge(g.store, low.edge_id!)).toEqual({ edge_id: low.edge_id, superseded: [] });
    expect(await g.store.graph.getEdge(low.edge_id!)).toMatchObject({ confidence: 0.3, status: null });
    expect(await core("RUNS_ON", "PR-1", "AP-1", 0.3)).toMatchObject({ outcome: "ignore", queued: false });

    const old = await core("OWNED_BY", "PR-1", "TM-1");
    const next = await piped("OWNED_BY", "PR-1", "TM-2", 0.6);
    expect(await acceptEdge(g.store, next.edge_id!)).toEqual({ edge_id: next.edge_id, superseded: [old.edge_id] });
    // AC-070.21: the new edge names the edge it replaced.
    expect((await g.store.graph.getEdge(next.edge_id!))!.props.replaces).toBe(old.edge_id);
    expect((await g.store.graph.getEdge(old.edge_id!))!).toMatchObject({ valid_to: (await g.store.graph.getEdge(next.edge_id!))!.valid_from, props: { superseded_by: next.edge_id } });
    await expect(acceptEdge(g.store, old.edge_id!)).rejects.toMatchObject({ code: "not-current" });
  });

  it("AC-010.12: accepting a queued successor closes every current rival, as realization does, so one edge stays current", async () => {
    await entities(g.store, ["PR-1", "TM-1", "TM-2", "TM-3"]);
    const old = await core("OWNED_BY", "PR-1", "TM-1");
    const first = await core("OWNED_BY", "PR-1", "TM-2", 0.6, { by_person: true, propose: true });
    const second = await piped("OWNED_BY", "PR-1", "TM-3", 0.6);
    await acceptEdge(g.store, first.edge_id!);
    const { superseded } = await acceptEdge(g.store, second.edge_id!);
    expect(superseded).toEqual([first.edge_id]);
    expect((await g.store.graph.getEdge(old.edge_id!))!.valid_to).not.toBeNull();
    expect((await g.store.graph.findEdges({ from: "PR-1", type: "OWNED_BY", current: true })).map((e) => e.to)).toEqual(["TM-3"]);
  });

  it("AC-060.7: a rejected proposal is kept as rejected, out of default reads, and leaves the original unchanged", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const first = await core("RUNS_ON", "PR-1", "AP-1", 0.9);
    const change = await piped("RUNS_ON", "PR-1", "AP-1", 0.5);
    await rejectEdge(g.store, change.edge_id!);
    expect(await g.store.graph.getEdge(change.edge_id!)).toMatchObject({ status: "rejected", confidence: 0.5, props: { proposes: first.edge_id } });
    expect((await g.store.graph.getEdge(change.edge_id!))!.props.rejected_at).toEqual(expect.any(String));
    expect(await g.store.graph.getEdge(first.edge_id!)).toMatchObject({ confidence: 0.9, status: null });
    expect((await g.store.graph.findEdges({ from: "PR-1", type: "RUNS_ON" })).map((e) => e.id)).toEqual([first.edge_id]);
    expect((await g.store.graph.findEdges({ from: "PR-1", type: "RUNS_ON", proposals: "include" })).map((e) => e.id).sort()).toEqual([first.edge_id, change.edge_id].sort());
  });

  it("AC-060.15: automated writes do not propose a rejected change or a rejected new edge again", async () => {
    await entities(g.store, ["PR-1", "AP-1", "AP-2"]);
    const first = await core("RUNS_ON", "PR-1", "AP-1", 0.9);
    const change = await piped("RUNS_ON", "PR-1", "AP-1", 0.5);
    await rejectEdge(g.store, change.edge_id!);
    expect(await piped("RUNS_ON", "PR-1", "AP-1", 0.5)).toMatchObject({ outcome: "ignore", edge_id: first.edge_id, queued: false });
    // A different value is a new proposal.
    expect(await piped("RUNS_ON", "PR-1", "AP-1", 0.4)).toMatchObject({ outcome: "update", queued: true, proposes: first.edge_id });
    const added = await piped("RUNS_ON", "PR-1", "AP-2", 0.5);
    await rejectEdge(g.store, added.edge_id!);
    expect(await piped("RUNS_ON", "PR-1", "AP-2", 0.6)).toMatchObject({ outcome: "ignore", edge_id: added.edge_id });
    // A person's write revives it.
    expect(await core("RUNS_ON", "PR-1", "AP-2", 0.6, { by_person: true })).toMatchObject({ outcome: "update", edge_id: added.edge_id });
    expect((await g.store.graph.getEdge(added.edge_id!))!.status).toBeNull();
  });

  it("AC-060.4, AC-010.4: a write that applies an edge that waits as a new-edge proposal accepts the proposal instead of adding a second edge", async () => {
    await entities(g.store, ["PR-1", "AP-1", "TM-1", "TM-2"]);
    const waiting = await piped("RUNS_ON", "PR-1", "AP-1", 0.4);
    // An unrated write keeps the proposal's confidence.
    expect(await core("RUNS_ON", "PR-1", "AP-1", null, { by_person: true, evidence: ["vault/b.md"] })).toMatchObject({ outcome: "update", edge_id: waiting.edge_id, queued: false });
    expect(await g.store.graph.getEdge(waiting.edge_id!)).toMatchObject({ status: null, confidence: 0.4, evidence: ["vault/a.md", "vault/b.md"] });
    expect(await g.store.graph.findEdges({ from: "PR-1", to: "AP-1", proposals: "include" })).toHaveLength(1);

    // On a cardinality-one relation it supersedes the current edge, as a new edge would.
    const proposed = await piped("OWNED_BY", "PR-1", "TM-2", 0.6);
    const old = await core("OWNED_BY", "PR-1", "TM-1");
    expect(await core("OWNED_BY", "PR-1", "TM-2", 0.7, { by_person: true })).toMatchObject({ outcome: "supersede", edge_id: proposed.edge_id, superseded: [old.edge_id] });
    expect((await g.store.graph.findEdges({ from: "PR-1", type: "OWNED_BY", current: true })).map((e) => e.to)).toEqual(["TM-2"]);
    expect((await g.store.graph.getEdge(proposed.edge_id!))!.props.replaces).toBe(old.edge_id);
  });

  it("realize refuses a rejected target edge, as accept and supersede do", async () => {
    await entities(g.store, ["PR-1", "TM-1"]);
    const plan = await core("OWNED_BY", "PR-1", "TM-1", 0.9, { state: "target" });
    await rejectEdge(g.store, plan.edge_id!);
    await expect(realize(g.store, g.model, plan.edge_id!)).rejects.toMatchObject({ code: "not-current" });
  });

  it("AC-010.6, AC-070.12: an edge the catalog does not allow is refused as an error, at any confidence or with none", async () => {
    await entities(g.store, ["PR-1", "TM-1"]);
    expect(await core("RUNS_ON", "PR-1", "TM-1", 0.1)).toMatchObject({ outcome: "refused", finding: { severity: "error", rule: "endpoint-not-allowed" } });
    expect(await core("RUNS_ON", "PR-1", "TM-1", null)).toMatchObject({ outcome: "refused", finding: { severity: "error", rule: "endpoint-not-allowed" } });
    expect(await core("RUNS_ON", "PR-1", "TM-1", 0.9)).toMatchObject({ outcome: "refused", finding: { severity: "error", rule: "endpoint-not-allowed" } });
    expect(await core("INVENTED", "PR-1", "TM-1", 0.9)).toMatchObject({ outcome: "refused", finding: { rule: "unknown-relation" } });
    expect(await g.store.graph.findEdges({})).toHaveLength(0);
  });

  it("AC-010.7: a rejected edge is not revived by automated writes; a person writing it again revives it", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const e = await core("RUNS_ON", "PR-1", "AP-1");
    await rejectEdge(g.store, e.edge_id!);
    expect(await core("RUNS_ON", "PR-1", "AP-1", 0.95, { evidence: ["vault/c.md"] })).toMatchObject({ outcome: "ignore", edge_id: e.edge_id });
    expect((await g.store.graph.getEdge(e.edge_id!))!.status).toBe("rejected");
    expect(await core("RUNS_ON", "PR-1", "AP-1", 0.95, { by_person: true })).toMatchObject({ outcome: "update" });
    expect((await g.store.graph.getEdge(e.edge_id!))!.status).toBeNull();
  });

  it("a person re-adding a rejected edge revives it at the confidence they give", async () => {
    await entities(g.store, ["PR-1", "AP-1"]);
    const e = await core("RUNS_ON", "PR-1", "AP-1", 0.9);
    await g.store.graph.updateEdge(e.edge_id!, { status: "rejected" });
    expect(await core("RUNS_ON", "PR-1", "AP-1", 0.4, { by_person: true, evidence: ["vault/b.md"] })).toMatchObject({ outcome: "update", edge_id: e.edge_id });
    expect(await g.store.graph.getEdge(e.edge_id!)).toMatchObject({ status: null, confidence: 0.4, evidence: ["vault/a.md", "vault/b.md"] });
  });

  it("AC-010.8: a working edge may connect any nodes; a core edge to a working node is refused", async () => {
    await entities(g.store, ["PR-1"]);
    await g.store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "Idea" });
    expect(await proposeEdge(g.store, g.model, S, { type: "talked about", from: "MEM-1", to: "PR-1", layer: "working", confidence: 0.2 })).toMatchObject({ outcome: "add", queued: false });
    expect(await core("RUNS_ON", "MEM-1", "PR-1")).toMatchObject({ outcome: "refused", finding: { rule: "not-core", severity: "error" } });
    // AC-070.12: a catalog finding is an error at any confidence, or with none.
    expect(await core("RUNS_ON", "MEM-1", "PR-1", 0.5)).toMatchObject({ outcome: "refused", finding: { rule: "not-core", severity: "error" } });
    expect(await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "MEM-1", to: "PR-1" })).toMatchObject({ outcome: "refused", finding: { severity: "error" } });
  });

  it("AC-010.9: invalid score thresholds in workspace.yaml are refused; missing keys take the defaults", () => {
    expect(readGraphSettings({})).toEqual(S);
    expect(readGraphSettings({ classifier: { min_type_score: 0.3 } }).classifier.minTypeScore).toBe(0.3);
    expect(() => readGraphSettings({ classifier: { min_type_score: 2 } })).toThrow(/classifier.min_type_score/);
    expect(() => readGraphSettings({ classifier: { min_type_score: 0.8, sure_score: 0.7 } })).toThrow(/above/);
    expect(() => readGraphSettings({ minimum_confidence: { impact: -1 } })).toThrow(/minimum_confidence.impact/);
  });

  it("AC-070.13: a workspace.yaml with the old confidence keys loads, and the settings report names where each moved", () => {
    const old = { confidence: { floor: 0.3, trusted: 0.6, auto: 0.9 }, promotion: { auto_confidence: 0.8 } };
    const s = readGraphSettings(old);
    expect(s.classifier).toMatchObject({ minTypeScore: 0.3, sureScore: 0.6, autoApplyScore: 0.9 });
    expect(s.minimums).toMatchObject({ impact: 0.6, search_flag: 0.6, explorer: 0.6, health: 0.6, expectations: 0 });
    // A new key wins over the old one.
    expect(readGraphSettings({ ...old, minimum_confidence: { impact: 0.2 } }).minimums.impact).toBe(0.2);
    const report = movedSettings(old);
    expect(report.map((r) => r.key)).toEqual(["confidence.floor", "confidence.trusted", "confidence.auto", "promotion.auto_confidence"]);
    expect(report.find((r) => r.key === "confidence.floor")!.moved_to).toEqual(["classifier.min_type_score"]);
    expect(report.find((r) => r.key === "confidence.trusted")!.message).toMatch(/minimum_confidence.impact/);
    expect(report.find((r) => r.key === "promotion.auto_confidence")!.message).toMatch(/no longer/);
    expect(movedSettings({ classifier: { sure_score: 0.7 } })).toEqual([]);
  });
});

describe("baseline and target state, the relation vocabulary and the impact query (FEAT-011)", () => {
  it("AC-011.1: a baseline edge may not touch a target node; a target edge may connect baseline and target nodes", async () => {
    await entities(g.store, ["PR-1"]);
    await entities(g.store, ["AP-9"], { state: "target" });
    expect(await core("RUNS_ON", "PR-1", "AP-9")).toMatchObject({ outcome: "refused", finding: { rule: "baseline-depends-on-target" } });
    expect(await core("RUNS_ON", "PR-1", "AP-9", 0.9, { state: "target" })).toMatchObject({ outcome: "add" });
  });

  it("AC-011.2: cardinality is evaluated within one state; a target edge never supersedes a baseline edge", async () => {
    await entities(g.store, ["PR-1", "TM-1", "TM-2"]);
    const base = await core("OWNED_BY", "PR-1", "TM-1");
    expect(await core("OWNED_BY", "PR-1", "TM-2", 0.9, { state: "target" })).toMatchObject({ outcome: "add" });
    expect((await g.store.graph.getEdge(base.edge_id!))!.valid_to).toBeNull();
  });

  it("AC-011.3: realizing a target edge flips it to baseline, stamps valid_from and supersedes the baseline edge it replaces", async () => {
    await entities(g.store, ["PR-1", "TM-1", "TM-2"]);
    await entities(g.store, ["TM-3"], { state: "target" });
    const base = await core("OWNED_BY", "PR-1", "TM-1");
    const plan = await core("OWNED_BY", "PR-1", "TM-2", 0.9, { state: "target" });
    const at = "2026-11-21T12:00:00.000Z";
    expect(await realize(g.store, g.model, plan.edge_id!, at)).toMatchObject({ kind: "edge", superseded: [base.edge_id] });
    expect(await g.store.graph.getEdge(plan.edge_id!)).toMatchObject({ state: "baseline", valid_from: at });
    expect(await g.store.graph.getTypedEdge(plan.edge_id!)).toMatchObject({ state: "baseline", valid_from: at });
    expect((await g.store.graph.getEdge(base.edge_id!))!.valid_to).toBe(at);

    const blocked = await core("OWNED_BY", "PR-1", "TM-3", 0.9, { state: "target" });
    await expect(realize(g.store, g.model, blocked.edge_id!)).rejects.toBeInstanceOf(EdgeError);
    expect(await realize(g.store, g.model, "TM-3")).toMatchObject({ kind: "node" });
    expect((await g.store.graph.getTypedNode("TM-3"))!.state).toBe("baseline");
    expect(await realize(g.store, g.model, blocked.edge_id!)).toMatchObject({ kind: "edge" });
  });

  it("AC-011.4: the relation vocabulary lists the catalog by term with its impact travel, and the unmapped relations", () => {
    const v = relationVocabulary(loadModel(testWorkspace()));
    const serving = v.terms.find((t) => t.term === "serving")!;
    expect(serving).toMatchObject({ impact: "source-to-target", relations: [{ type: "RUNS_ON", inverse: true }] });
    expect(v.terms.find((t) => t.term === "assignment")!.impact).toBeNull();
    expect(v.terms.find((t) => t.term === "access")!.impact).toBe("target-to-source");
    expect(v.unmapped).toEqual(["MENTIONS"]);
  });

  describe("impact query (named queries, on LadybugDB)", () => {
    beforeEach(async () => {
      await g.cleanup();
      g = await openTestGraph({ store: "ladybug" });
    });

    async function landscape() {
      // AP-1 serves PR-1 (stored PR-1 RUNS_ON AP-1); PR-1 triggers PR-2; PR-1 uses DO-1;
      // TM-2 reports into TM-1; PR-1 is owned by TM-2.
      await entities(g.store, ["AP-1", "PR-1", "PR-2", "PR-3", "DO-1", "TM-1", "TM-2"]);
      await core("RUNS_ON", "PR-1", "AP-1");
      await core("TRIGGERS", "PR-1", "PR-2");
      await core("USES", "PR-1", "DO-1");
      await core("REPORTS_INTO", "TM-2", "TM-1");
      await core("OWNED_BY", "PR-1", "TM-2");
      await core("MENTIONS", "PR-3", "AP-1");
      return prepareQueries(g.model);
    }
    const run = (catalog: ReturnType<typeof prepareQueries>, params: Record<string, unknown>) => impact(catalog, g.store.graph, parseImpactRequest(params, S.minimums.impact));

    it("AC-011.5: impact follows serving, triggering, access and composition in the direction of 03 · Impact semantics, grouped by term", async () => {
      const catalog = await landscape();
      const fromApp = await run(catalog, { node_id: "AP-1" });
      expect(fromApp.groups.map((x) => [x.term, x.nodes.map((n) => [n.id, n.distance, n.via])])).toEqual([
        ["serving", [["PR-1", 1, "AP-1"]]],
        ["triggering", [["PR-2", 2, "PR-1"]]],
      ]);
      expect((await run(catalog, { node_id: "DO-1" })).groups.find((x) => x.term === "access")).toMatchObject({ nodes: [{ id: "PR-1", relation: "USES", distance: 1 }] });
      expect((await run(catalog, { node_id: "TM-1" })).groups).toMatchObject([{ term: "composition", nodes: [{ id: "TM-2" }] }]);
      expect((await run(catalog, { node_id: "AP-1", depth: 1 })).groups.map((x) => x.term)).toEqual(["serving"]);
    });

    it("AC-011.6: direction dependencies answers what the node depends on", async () => {
      const catalog = await landscape();
      const r = await run(catalog, { node_id: "PR-2", direction: "dependencies" });
      expect(r.groups.flatMap((x) => x.nodes.map((n) => n.id)).sort()).toEqual(["AP-1", "DO-1", "PR-1"]);
    });

    it("AC-011.7: impact leaves out target elements unless asked, edges below the minimum confidence, superseded and rejected edges", async () => {
      const catalog = await landscape();
      await entities(g.store, ["PR-9"], { state: "target" });
      await core("RUNS_ON", "PR-9", "AP-1", 0.9, { state: "target" });
      const low = await entities(g.store, ["PR-8"]).then(() => core("RUNS_ON", "PR-8", "AP-1", 0.5, { by_person: true }));
      const ids = async (p: Record<string, unknown>) => (await run(catalog, { node_id: "AP-1", depth: 1, ...p })).groups.flatMap((x) => x.nodes.map((n) => n.id)).sort();
      expect(await ids({})).toEqual(["PR-1"]);
      expect(await ids({ include_target: true })).toEqual(["PR-1", "PR-9"]);
      expect(await ids({ min_confidence: 0.4 })).toEqual(["PR-1", "PR-8"]);
      await rejectEdge(g.store, low.edge_id!);
      expect(await ids({ min_confidence: 0.4 })).toEqual(["PR-1"]);
    });

    it("AC-011.7, AC-070.14: a minimum above 0 follows only edges rated at or above it; at 0 every edge is followed, unrated too", async () => {
      const catalog = await landscape();
      await entities(g.store, ["PR-7", "PR-8", "PR-9", "AP-2"]);
      await g.store.graph.writeEdge({ id: "EDG-low", type: "RUNS_ON", from: "PR-7", to: "AP-2", layer: "core", state: "baseline", confidence: 0.3 });
      await g.store.graph.writeEdge({ id: "EDG-high", type: "RUNS_ON", from: "PR-8", to: "AP-2", layer: "core", state: "baseline", confidence: 0.8 });
      await g.store.graph.writeEdge({ id: "EDG-null", type: "RUNS_ON", from: "PR-9", to: "AP-2", layer: "core", state: "baseline" });
      expect((await g.store.graph.getEdge("EDG-null"))!.confidence).toBeNull();
      const reached = async (min: number) =>
        (await run(catalog, { node_id: "AP-2", depth: 1, min_confidence: min })).groups.flatMap((x) => x.nodes.map((n) => n.id)).filter((id) => ["PR-7", "PR-8", "PR-9"].includes(id)).sort();
      expect(await reached(0.5)).toEqual(["PR-8"]);
      expect(await reached(0)).toEqual(["PR-7", "PR-8", "PR-9"]);
    });

    it("AC-011.8: ownership questions follow assignment when asked for", async () => {
      const catalog = await landscape();
      const r = await run(catalog, { node_id: "TM-2", terms: ["assignment"] });
      expect(r.groups).toMatchObject([{ term: "assignment", nodes: [{ id: "PR-1", relation: "OWNED_BY" }] }]);
    });

    it("AC-011.9: an impact request with a bad parameter or an unknown node is refused", async () => {
      const catalog = await landscape();
      for (const bad of [{}, { node_id: "AP-1", depth: 9 }, { node_id: "AP-1", terms: ["influence"] }, { node_id: "AP-1", direction: "up" }, { node_id: "AP-1", extra: 1 }]) {
        expect(() => parseImpactRequest(bad, S.minimums.impact)).toThrow(QueryError);
      }
      await expect(run(catalog, { node_id: "XX-404" })).rejects.toMatchObject({ code: "bad-param" });
    });
  });
});
