// Agent change sets and agent batch review (FEAT-073): propose_change_set, the review filters, the batch accept
// order and the reject cascade, called through the caid handlers on the in-memory store.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OPERATIONS } from "../../api/index.ts";
import { AutonomyGate, readAutonomySettings } from "../../autonomy/index.ts";
import { DEFAULT_GRAPH_SETTINGS as S, proposeEdgeChange } from "../../graph/index.ts";
import { entities, openTestGraph, type TestGraph } from "../../graph/testing.ts";
import type { Handler, RequestContext } from "../dispatch.ts";
import { graphHandlers } from "./graph.ts";
import { reviewHandlers } from "./review.ts";

const open: TestGraph[] = [];
afterEach(async () => {
  for (const g of open.splice(0)) await g.cleanup();
});

interface Setup {
  g: TestGraph;
  set: (body: Record<string, unknown>) => Promise<any>;
  change: (body: Record<string, unknown>, actor?: RequestContext["actor"]) => Promise<any>;
  list: (query?: Record<string, unknown>) => Promise<any>;
  decide: (id: string, body: Record<string, unknown>, actor?: RequestContext["actor"]) => Promise<any>;
}

/** A test graph with `ids` as entities, and caid's graph and review handlers on it. */
async function setup(ids: string[], options: { autonomy?: Record<string, string>; workspace?: unknown; vault?: boolean } = {}): Promise<Setup> {
  const g = await openTestGraph();
  open.push(g);
  await entities(g.store, ids);
  const autonomy = new AutonomyGate(readAutonomySettings(options.autonomy ? { autonomy: options.autonomy } : {}), join(g.dir, ".state", "logs", "actions.jsonl"));
  const context = { store: g.store, model: g.model, settings: S, autonomy, ...(options.vault ? { workspaceDir: g.dir } : {}) };
  const graph = graphHandlers(context);
  const review = reviewHandlers({ ...context, ...(options.workspace ? { workspace: options.workspace } : {}) });
  const ctx = (body: Record<string, unknown>, actor: RequestContext["actor"], params: Record<string, string> = {}, query: Record<string, unknown> = {}): RequestContext => ({ params, query, body, actor });
  return {
    g,
    set: (body) => (graph["proposals.set"] as Handler)(ctx(body, "agent")),
    change: (body, actor = "agent") => (graph["proposals.change"] as Handler)(ctx(body, actor)),
    list: (query = {}) => review["review.list"]!(ctx({}, "user", {}, query)),
    decide: (id, body, actor = "user") => review["review.decide"]!(ctx(body, actor, { id })),
  };
}

const edge = (g: TestGraph, id: string, type: string, from: string, to: string, confidence?: number) =>
  g.store.graph.writeEdge({ id, type, from, to, layer: "core", state: "baseline", evidence: ["vault/start.md"], ...(confidence !== undefined ? { confidence } : {}) });

const SET = { title: "Ownership after the reorganization", rationale: "The meeting notes move two processes" };

describe("propose_change_set (FEAT-073)", () => {
  it("AC-073.1: three changes and two new edges wait as one agent batch with the title, rationale and proposer", async () => {
    const s = await setup(["PR-1", "PR-2", "AP-1", "AP-2", "TM-1", "TM-2", "DO-1"]);
    await edge(s.g, "EDG-RUN", "RUNS_ON", "PR-1", "AP-1", 0.9);
    await edge(s.g, "EDG-OWN", "OWNED_BY", "PR-1", "TM-1", 0.8);
    await edge(s.g, "EDG-USE", "USES", "PR-1", "DO-1", 0.5);
    const r = await s.set({
      ...SET,
      evidence: ["vault/meetings/reorg.md"],
      changes: [
        { target: "EDG-RUN", values: { confidence: 0.6 } },
        { target: "EDG-OWN", values: { to: "TM-2" } },
        { target: "EDG-USE", values: { retire: true }, rationale: "The process stopped using it" },
      ],
      edges: [
        { from: "PR-2", type: "RUNS_ON", to: "AP-2", confidence: 0.7 },
        { from: "PR-2", type: "OWNED_BY", to: "TM-1" },
      ],
    });
    expect(r.dry_run).toBe(false);
    expect(r.run_id).toMatch(/^RUN-/);
    expect(r.items.map((i: { list: string; index: number; outcome: string }) => `${i.list}/${i.index}:${i.outcome}`)).toEqual([
      "changes/0:proposed",
      "changes/1:proposed",
      "changes/2:proposed",
      "edges/0:proposed",
      "edges/1:proposed",
    ]);
    const queue = await s.list();
    expect(queue.items).toHaveLength(5);
    expect(queue.items.every((i: { batch: string; proposed_by: string }) => i.batch === r.run_id && i.proposed_by === "agent")).toBe(true);
    expect(queue.batches).toEqual([
      expect.objectContaining({ id: r.run_id, source_kind: "agent", title: SET.title, rationale: SET.rationale, created_by: "agent", source: "", part: 1, parts: 1, items: expect.any(Array) }),
    ]);
    expect(queue.batches[0].items).toHaveLength(5);
    // The shared evidence goes on every item; an item's own rationale wins over the set's.
    const retire = queue.items.find((i: { proposal: { retire?: boolean } }) => i.proposal.retire === true);
    expect(retire.evidence).toContain("vault/meetings/reorg.md");
    expect((await s.g.store.graph.getEdge(retire.target_id))?.props.rationale).toBe("The process stopped using it");
    // Nothing applied yet.
    expect((await s.g.store.graph.getEdge("EDG-RUN"))?.confidence).toBe(0.9);
  });

  it("AC-073.2: at core.write auto every item of a set is still a proposal", async () => {
    const s = await setup(["PR-1", "AP-1"], { autonomy: { "core.write": "auto" } });
    const r = await s.set({ ...SET, nodes: [{ ref: "ledger", type: "App", title: "Ledger" }], edges: [{ from: "PR-1", type: "RUNS_ON", to: "AP-1" }] });
    expect(r.items.map((i: { outcome: string }) => i.outcome)).toEqual(["proposed", "proposed"]);
    expect((await s.g.store.graph.getNode(r.refs.ledger))?.status).toBe("proposed");
    expect(await s.g.store.graph.findEdges({ from: "PR-1", current: true })).toEqual([]);
  });

  it("AC-073.3: one refused item writes nothing, and the answer names each refused item by list and position", async () => {
    const s = await setup(["PR-1", "AP-1", "TM-1"]);
    await edge(s.g, "EDG-RUN", "RUNS_ON", "PR-1", "AP-1", 0.9);
    const refused = s.set({
      ...SET,
      nodes: [{ ref: "ledger", type: "App", title: "Ledger" }],
      changes: [
        { target: "EDG-RUN", values: { confidence: 0.5 } },
        { target: "EDG-NOPE", values: { confidence: 0.5 } },
        { target: "AP-1", values: { retire: true } },
      ],
      edges: [
        { from: "PR-1", type: "RUNS_ON", to: "TM-1" },
        { from: "PR-1", type: "RUNS_ON", to: "ref:nope" },
        { from: "PR-1", type: "RUNS_ON", to: "ref:ledger" },
      ],
    });
    await expect(refused).rejects.toMatchObject({
      code: "conflict",
      status: 409,
      details: [
        { path: "/changes/1", rule: "not-found" },
        { path: "/changes/2", rule: "bad-param", message: expect.stringContaining("retire_node") },
        { path: "/edges/0", rule: "endpoint-not-allowed" },
        { path: "/edges/1", rule: "unknown-ref" },
      ],
    });
    expect((await s.list()).items).toEqual([]);
    expect(await s.g.store.graph.findNodes({ proposals: "only" })).toEqual([]);
  });

  it("AC-073.4: a dry run reports each item's outcome and writes nothing", async () => {
    const s = await setup(["PR-1", "AP-1", "TM-1"]);
    const r = await s.set({
      ...SET,
      dry_run: true,
      nodes: [{ ref: "ledger", type: "App", title: "Ledger" }],
      edges: [
        { from: "PR-1", type: "RUNS_ON", to: "ref:ledger" },
        { from: "PR-1", type: "RUNS_ON", to: "TM-1" },
      ],
    });
    expect(r).toMatchObject({ dry_run: true, run_id: null, refs: {} });
    expect(r.items.map((i: { outcome: string }) => i.outcome)).toEqual(["proposed", "proposed", "refused"]);
    expect(r.items.some((i: { id?: string }) => i.id !== undefined)).toBe(false);
    expect((await s.list()).items).toEqual([]);
    expect(await s.g.store.graph.findNodes({ proposals: "only" })).toEqual([]);
  });

  it("AC-073.5: an item equal to the graph is reported unchanged and the others are filed", async () => {
    const s = await setup(["PR-1", "AP-1", "AP-2"]);
    await edge(s.g, "EDG-RUN", "RUNS_ON", "PR-1", "AP-1", 0.9);
    const r = await s.set({
      ...SET,
      changes: [{ target: "EDG-RUN", values: { confidence: 0.9 } }],
      edges: [
        { from: "PR-1", type: "RUNS_ON", to: "AP-1", confidence: 0.9 },
        { from: "PR-1", type: "RUNS_ON", to: "AP-2" },
      ],
    });
    expect(r.items.map((i: { outcome: string }) => i.outcome)).toEqual(["unchanged", "unchanged", "proposed"]);
    expect((await s.list()).items).toHaveLength(1);
  });

  it("AC-073.6: with review.max_batch_size 15, a set of 17 items lists as parts 1 of 2 and 2 of 2", async () => {
    const processes = Array.from({ length: 17 }, (_, i) => `PR-${i + 1}`);
    const s = await setup([...processes, "AP-1"], { workspace: { review: { max_batch_size: 15 } } });
    const r = await s.set({ ...SET, edges: processes.map((p) => ({ from: p, type: "RUNS_ON", to: "AP-1" })) });
    const { batches } = await s.list();
    expect(batches.map((b: { id: string; part: number; parts: number; items: string[] }) => [b.id, b.part, b.parts, b.items.length])).toEqual([
      [`${r.run_id}.1`, 1, 2, 15],
      [`${r.run_id}.2`, 2, 2, 2],
    ]);
  });

  it("AC-073.11: a set with more than 100 items is refused with bad-param", async () => {
    const s = await setup(["PR-1", "AP-1"]);
    const nodes = Array.from({ length: 51 }, (_, i) => ({ ref: `n${i}`, type: "App", title: `App ${i}` }));
    const edges = Array.from({ length: 50 }, () => ({ from: "PR-1", type: "RUNS_ON", to: "AP-1" }));
    await expect(s.set({ ...SET, nodes, edges })).rejects.toMatchObject({ code: "bad-param", status: 400 });
    await expect(s.set({ ...SET })).rejects.toMatchObject({ code: "bad-param" });
    expect(await s.g.store.graph.findNodes({ proposals: "only" })).toEqual([]);
  });

  it("AC-073.12: a change to an edge with an open proposal from the same proposer replaces it, in a set and in propose_change", async () => {
    const s = await setup(["PR-1", "AP-1"]);
    await edge(s.g, "EDG-RUN", "RUNS_ON", "PR-1", "AP-1", 0.9);
    const first = await s.change({ target: "EDG-RUN", values: { confidence: 0.7 } });
    const second = await s.set({ ...SET, changes: [{ target: "EDG-RUN", values: { confidence: 0.6 } }] });
    expect(second.items[0]).toMatchObject({ outcome: "proposed", proposes: "EDG-RUN", replaced: [first.id] });
    const third = await s.change({ target: "EDG-RUN", values: { confidence: 0.5 } });
    expect(third).toMatchObject({ proposes: "EDG-RUN", replaced: [second.items[0].id] });
    expect((await s.list()).items.map((i: { target_id: string }) => i.target_id)).toEqual([third.id]);
  });

  it("AC-073.13: two new nodes and three edges that name them by ref wait as one batch, and the answer maps each ref", async () => {
    const s = await setup(["PR-1", "TM-1"]);
    const r = await s.set({
      ...SET,
      nodes: [
        { ref: "ledger", type: "App", title: "Ledger", confidence: 0.8, props: { vendor: "Harborline" } },
        { ref: "billing", type: "Process", title: "Billing" },
      ],
      edges: [
        { from: "ref:billing", type: "RUNS_ON", to: "ref:ledger" },
        { from: "PR-1", type: "RUNS_ON", to: "ref:ledger" },
        { from: "ref:billing", type: "OWNED_BY", to: "TM-1" },
      ],
    });
    expect(Object.keys(r.refs)).toEqual(["ledger", "billing"]);
    expect(r.refs.ledger).toMatch(/^AP-/);
    expect(r.refs.billing).toMatch(/^PR-/);
    expect(r.items.filter((i: { list: string }) => i.list === "nodes")).toEqual([
      expect.objectContaining({ index: 0, outcome: "proposed", ref: "ledger", id: r.refs.ledger }),
      expect.objectContaining({ index: 1, outcome: "proposed", ref: "billing", id: r.refs.billing }),
    ]);
    const queue = await s.list();
    expect(queue.items).toHaveLength(5);
    expect(queue.batches).toHaveLength(1);
    expect(queue.batches[0].items).toHaveLength(5);
    expect(queue.items.find((i: { target_id: string }) => i.target_id === r.refs.ledger).proposal).toMatchObject({ title: "Ledger", props: { vendor: "Harborline" } });
  });
});

describe("agent batch review (FEAT-073)", () => {
  async function batchWithNodes(s: Setup) {
    return s.set({
      ...SET,
      nodes: [
        { ref: "ledger", type: "App", title: "Ledger" },
        { ref: "billing", type: "Process", title: "Billing" },
      ],
      edges: [
        { from: "ref:billing", type: "RUNS_ON", to: "ref:ledger" },
        { from: "PR-1", type: "RUNS_ON", to: "ref:ledger" },
        { from: "ref:billing", type: "OWNED_BY", to: "TM-1" },
      ],
    });
  }

  it("AC-073.14: accepting the batch accepts its node proposals before its edge proposals, and all five apply", async () => {
    const s = await setup(["PR-1", "TM-1"]);
    const r = await batchWithNodes(s);
    const { batches } = await s.list();
    // The ids as listed put the edges first; the accept still decides the nodes first.
    const ids = [...batches[0].items].sort();
    expect(ids[0]).toMatch(/^edge:/);
    const decided = await s.decide("bulk", { decision: "confirm", ids });
    expect(decided.results.map((x: { kind: string }) => x.kind)).toEqual(["node", "node", "edge", "edge", "edge"]);
    expect(decided.skipped).toBeUndefined();
    expect((await s.g.store.graph.getNode(r.refs.ledger))?.status).toBe("active");
    expect((await s.g.store.graph.getNode(r.refs.billing))?.status).toBe("active");
    expect(await s.g.store.graph.findEdges({ from: r.refs.billing, current: true })).toHaveLength(2);
    expect(await s.g.store.graph.findEdges({ from: "PR-1", to: r.refs.ledger, current: true })).toHaveLength(1);
    expect((await s.list()).items).toEqual([]);
  });

  it("AC-073.15: accepting an edge alone while its end is a node proposal is refused, naming the node's review item", async () => {
    const s = await setup(["PR-1", "TM-1"]);
    const r = await batchWithNodes(s);
    const linking = r.items.find((i: { list: string; index: number }) => i.list === "edges" && i.index === 1);
    await expect(s.decide(`edge:${linking.id}`, { decision: "confirm" })).rejects.toMatchObject({ code: "conflict", message: expect.stringContaining(`node:${r.refs.ledger}`) });
    // A bulk decision without the node leaves the edge open and says so.
    const bulk = await s.decide("bulk", { decision: "confirm", ids: [`edge:${linking.id}`] });
    expect(bulk).toMatchObject({ applied: false, skipped: [`edge:${linking.id}`] });
    await s.decide(`node:${r.refs.ledger}`, { decision: "confirm" });
    expect((await s.decide(`edge:${linking.id}`, { decision: "confirm" })).results).toEqual([{ id: `edge:${linking.id}`, kind: "edge", outcome: "confirmed" }]);
  });

  it("AC-073.16: rejecting a node proposal of a change set also rejects the open edges of its batch that name it", async () => {
    const s = await setup(["PR-1", "TM-1"]);
    const r = await batchWithNodes(s);
    const edgeIds = r.items.filter((i: { list: string }) => i.list === "edges").map((i: { id: string }) => `edge:${i.id}`);
    const rejected = await s.decide(`node:${r.refs.ledger}`, { decision: "reject" });
    expect(rejected.results.map((x: { id: string }) => x.id).sort()).toEqual([`node:${r.refs.ledger}`, edgeIds[0], edgeIds[1]].sort());
    // The edge from the other new node to an existing team does not name the rejected node: it stays open.
    expect((await s.list()).items.map((i: { id: string }) => i.id).sort()).toEqual([`node:${r.refs.billing}`, edgeIds[2]].sort());
  });

  it("AC-073.7: accepting an agent batch decides each change as its own decision would, and writes accepted note links back", async () => {
    const s = await setup(["PR-1"], { vault: true });
    writeFileSync(join(s.g.dir, "workspace.yaml"), "name: graph-test\nconnectors:\n  vault:\n    root: vault\n");
    mkdirSync(join(s.g.dir, "vault", "systems"), { recursive: true });
    const file = join(s.g.dir, "vault", "systems", "ledger.md");
    writeFileSync(file, "---\ntitle: Ledger\n---\n# Ledger\n");
    await s.g.store.graph.writeNode({ id: "NOTE-L", kind: "note", layer: "core", title: "Ledger", status: "active", note: { path: "systems/ledger.md", note_kind: "note" } });
    const r = await s.set({
      ...SET,
      nodes: [{ ref: "ledger", type: "App", title: "Ledger" }],
      edges: [
        { from: "NOTE-L", type: "DESCRIBES", to: "ref:ledger", role: "primary", evidence: ["systems/ledger.md"] },
        { from: "PR-1", type: "RUNS_ON", to: "ref:ledger" },
      ],
    });
    const { batches } = await s.list({ batch: r.run_id });
    const decided = await s.decide("bulk", { decision: "confirm", ids: batches[0].items });
    expect(decided.results.map((x: { outcome: string }) => x.outcome)).toEqual(["confirmed", "confirmed", "confirmed"]);
    expect(decided.front_matter).toEqual([expect.objectContaining({ path: "systems/ledger.md", to: r.refs.ledger, role: "primary", change: "declare", outcome: "written" })]);
    expect(readFileSync(file, "utf8")).toBe(`---\ntitle: Ledger\nentity_id: ${r.refs.ledger}\n---\n# Ledger\n`);
    // Rejecting another batch keeps each change as rejected.
    const other = await s.set({ ...SET, edges: [{ from: "PR-1", type: "RUNS_ON", to: r.refs.ledger, confidence: 0.4 }] });
    const rejected = await s.decide("bulk", { decision: "reject", ids: (await s.list({ batch: other.run_id })).batches[0].items });
    expect(rejected.results).toEqual([expect.objectContaining({ kind: "edge", outcome: "rejected" })]);
    expect((await s.list()).items).toEqual([]);
  });

  it("AC-073.8: list_review_items filters by node, proposer and batch, and returns only the batches that hold a match", async () => {
    const s = await setup(["PR-1", "PR-2", "AP-1", "AP-2"]);
    await edge(s.g, "EDG-RUN", "RUNS_ON", "PR-2", "AP-2", 0.9);
    const set = await s.set({ ...SET, edges: [{ from: "PR-1", type: "RUNS_ON", to: "AP-1" }, { from: "PR-2", type: "RUNS_ON", to: "AP-1" }] });
    const mine = await s.change({ target: "EDG-RUN", values: { confidence: 0.4 } }, "user");
    const ids = (q: Record<string, unknown>) => s.list(q).then((r) => ({ items: r.items.map((i: { target_id: string }) => i.target_id).sort(), batches: r.batches.map((b: { id: string }) => b.id) }));
    const [first, second] = set.items.map((i: { id: string }) => i.id);
    expect(await ids({ node: "PR-1" })).toEqual({ items: [first], batches: [set.run_id] });
    expect(await ids({ node: "AP-2" })).toEqual({ items: [mine.id], batches: [] });
    expect(await ids({ proposer: "user" })).toEqual({ items: [mine.id], batches: [] });
    expect(await ids({ proposer: "agent" })).toEqual({ items: [first, second].sort(), batches: [set.run_id] });
    expect(await ids({ batch: set.run_id })).toEqual({ items: [first, second].sort(), batches: [set.run_id] });
    expect(await ids({ batch: set.run_id, node: "PR-2" })).toEqual({ items: [second], batches: [set.run_id] });
    // A filtered batch still lists all its items, so an agent can decide the whole batch.
    expect((await s.list({ node: "PR-1" })).batches[0].items).toHaveLength(2);
    await expect(s.list({ node: "" })).rejects.toMatchObject({ code: "bad-param" });
  });

  it("AC-073.9: an agent decides a batch with id bulk under review.decide; at propose the call is queued", async () => {
    const s = await setup(["PR-1", "AP-1"]);
    const set = await s.set({ ...SET, edges: [{ from: "PR-1", type: "RUNS_ON", to: "AP-1" }] });
    const ids = (await s.list({ batch: set.run_id })).batches[0].items;
    const decided = await s.decide("bulk", { decision: "confirm", ids }, "agent");
    expect(decided).toMatchObject({ applied: true, results: [{ outcome: "confirmed" }] });
    const log = readFileSync(join(s.g.dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.filter((l) => l.class === "review.decide")).toEqual([expect.objectContaining({ actor: "agent", level: "notify", outcome: "execute" })]);

    const held = await setup(["PR-1", "AP-1"], { autonomy: { "review.decide": "propose" } });
    const heldSet = await held.set({ ...SET, edges: [{ from: "PR-1", type: "RUNS_ON", to: "AP-1" }] });
    const heldIds = (await held.list({ batch: heldSet.run_id })).batches[0].items;
    expect(await held.decide("bulk", { decision: "confirm", ids: heldIds }, "agent")).toMatchObject({ status: "queued", decision: { class: "review.decide", level: "propose" } });
    expect((await held.list()).items).toHaveLength(1);
  });

  it("a change proposal does not inherit the batch of the edge it changes", async () => {
    const s = await setup(["PR-1", "AP-1"]);
    const set = await s.set({ ...SET, edges: [{ from: "PR-1", type: "RUNS_ON", to: "AP-1", confidence: 0.9 }] });
    await s.decide("bulk", { decision: "confirm", ids: (await s.list()).batches[0].items });
    const r = await proposeEdgeChange(s.g.store, s.g.model, S, { id: set.items[0].id, values: { confidence: 0.5 }, created_by: "agent" });
    expect((await s.list()).items).toEqual([expect.objectContaining({ target_id: r.edge_id, batch: null })]);
  });
});

describe("proposals by default (D64)", () => {
  it("AC-073.17: the direct-write tools say to use them only when the user asks and name the proposal tools", () => {
    const direct = ["set_edges", "create_node", "create_source", "retire_node", "promote", "resolve_review_item", "decide_ingest_item", "ingest_apply", "revert_ingest_batch"];
    const descriptions = new Map(OPERATIONS.flatMap((o) => (o.tool ? [[o.tool.name, o.tool.description] as const] : [])));
    for (const name of direct) {
      const text = descriptions.get(name) ?? "";
      expect([name, text.includes("only when the user asks")]).toEqual([name, true]);
      expect([name, /propose_change_set|propose_change\b/.test(text)]).toEqual([name, true]);
    }
    expect(descriptions.get("propose_change_set")).toContain("The default way for an agent to change the core");
    // Tools that only propose, or write working memory, keep their text.
    for (const name of ["propose_change", "propose_change_set", "remember", "save_viewpoint"]) expect([name, descriptions.get(name)?.includes("only when the user asks")]).toEqual([name, false]);
  });
});
