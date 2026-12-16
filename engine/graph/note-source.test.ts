// FEAT-071: typed catalog relations for notes and sources, and creating a source by hand.
// Runs on the in-memory store, except impact, which runs named Cypher queries on LadybugDB.
import { appendFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { nodeView } from "../api/node.ts";
import { routeExtraction } from "../ingest/extract/route.ts";
import { loadModel, type ModelLoadResult } from "../model/load.ts";
import { impact, parseImpactRequest, prepareQueries } from "../query/index.ts";
import { search } from "../search/index.ts";
import { openMemoryStore } from "../store/memory.ts";
import type { Store } from "../store/types.ts";
import { acceptEdge, createSource, DEFAULT_GRAPH_SETTINGS as S, editEdgeProposal, ProposalEditRefused, proposeEdge } from "./index.ts";
import { DIM, entities, STORE_OPTIONS, testWorkspace } from "./testing.ts";

// MEASURES runs from a source or a note to a process; FEEDS from a source to a process or an app;
// INFORMS only from a note. PUBLISHES and FEEDS would chain an app through a source to a process (AC-071.10).
const EXTRA = `
- type: MEASURES
  from: [Source, Note]
  to: [Process]
  cardinality: many
  vocabulary: association
- type: FEEDS
  from: [Source]
  to: [Process, App]
  cardinality: many
  vocabulary: flow
- type: INFORMS
  from: [Note]
  to: [Team]
  cardinality: many
  vocabulary: association
- type: PUBLISHES
  from: [App]
  to: [Source]
  cardinality: many
  vocabulary: flow
`;

const opened: { dir: string; store: Store }[] = [];
afterEach(async () => {
  for (const o of opened.splice(0)) {
    await o.store.close().catch(() => undefined);
    rmSync(o.dir, { recursive: true, force: true });
  }
});

async function open(kind: "memory" | "ladybug" = "memory", relations = EXTRA): Promise<{ dir: string; model: ModelLoadResult; store: Store }> {
  const dir = testWorkspace();
  appendFileSync(join(dir, "model", "relations.yaml"), relations);
  const model = loadModel(dir);
  expect(model.findings.filter((f) => f.severity === "error")).toEqual([]);
  const store = kind === "ladybug" ? await (await import("../store/ladybug.ts")).openStore(dir, model, STORE_OPTIONS) : await openMemoryStore(model, { dimensions: DIM });
  opened.push({ dir, store });
  return { dir, model, store };
}

async function note(store: Store, id: string, path: string) {
  await store.graph.writeNode({ id, kind: "note", layer: "core", title: path, status: "active", note: { path } });
}

describe("typed relations for notes and sources (FEAT-071)", () => {
  it("AC-071.1: a relation that names Source or Note loads; an undeclared type is still refused", async () => {
    const { model } = await open();
    expect(model.relations.find((r) => r.type === "MEASURES")).toMatchObject({ from: ["Source", "Note"], to: ["Process"] });
    const dir = testWorkspace();
    try {
      appendFileSync(join(dir, "model", "relations.yaml"), "- type: BAD\n  from: [Dashboard]\n  to: [Process]\n  cardinality: many\n");
      expect(loadModel(dir).findings).toEqual(expect.arrayContaining([expect.objectContaining({ rule: "relation.type-unknown", item: "BAD" })]));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("AC-071.2, AC-071.3, AC-071.12: an agent's edge from a source keeps its confidence and evidence; get_node lists every relation of the source", async () => {
    const { model, store } = await open();
    await entities(store, ["PR-1", "PR-2", "AP-1"]);
    const src = await createSource(store, { title: "Ops dashboard", source_kind: "dashboard", locator: "https://bi.example/ops", created_by: "user" });
    const evidence = ["NOTE-11111111-0001", "SRC-22222222-0002"];
    const proposed = await proposeEdge(store, model, S, { type: "MEASURES", from: src.node_id, to: "PR-1", confidence: 0.6, evidence });
    expect(proposed).toMatchObject({ outcome: "add", queued: true });
    expect((await store.graph.getEdge(proposed.edge_id!))!).toMatchObject({ confidence: 0.6, evidence });
    const applied = await proposeEdge(store, model, S, { type: "MEASURES", from: src.node_id, to: "PR-2", confidence: 0.4, evidence, propose: false });
    expect(applied).toMatchObject({ outcome: "add", queued: false });
    await proposeEdge(store, model, S, { type: "FEEDS", from: src.node_id, to: "AP-1", by_person: true });
    await acceptEdge(store, proposed.edge_id!);
    const view = await nodeView(store, src.node_id, { flagBelow: 0.7 });
    expect(view.edges.map((e) => [e.type, e.node.id, e.confidence]).sort()).toEqual([
      ["FEEDS", "AP-1", null],
      ["MEASURES", "PR-1", 0.6],
      ["MEASURES", "PR-2", 0.4],
    ]);
    expect(view.edges.find((e) => e.node.id === "PR-2")!.evidence).toEqual(evidence);
  });

  it("AC-071.4: get_node of an entity lists a note's typed relation with the note's title and vault path", async () => {
    const { model, store } = await open();
    await entities(store, ["TM-1"]);
    await note(store, "NOTE-11111111-0001", "vault/org/weekly.md");
    await proposeEdge(store, model, S, { type: "INFORMS", from: "NOTE-11111111-0001", to: "TM-1", by_person: true });
    const view = await nodeView(store, "TM-1", { flagBelow: 0.7 });
    expect(view.edges).toMatchObject([{ type: "INFORMS", direction: "in", node: { id: "NOTE-11111111-0001", kind: "note", title: "vault/org/weekly.md", path: "vault/org/weekly.md" } }]);
  });

  it("AC-071.5: an edge from a note over a relation that does not list Note is refused as an error", async () => {
    const { model, store } = await open();
    await entities(store, ["AP-1"]);
    await note(store, "NOTE-11111111-0001", "vault/a.md");
    expect(await proposeEdge(store, model, S, { type: "FEEDS", from: "NOTE-11111111-0001", to: "AP-1", by_person: true })).toMatchObject({
      outcome: "refused",
      finding: { severity: "error", rule: "endpoint-not-allowed" },
    });
  });

  it("AC-071.7, AC-071.8: a source is created once per locator; an agent at propose gets a proposal, and the same URL returns it", async () => {
    const { store } = await open();
    const first = await createSource(store, { title: "Ops dashboard", source_kind: "dashboard", locator: " https://bi.example/ops ", created_by: "user" });
    expect(first.node_id).toMatch(/^SRC-/);
    expect(first.existing).toBeUndefined();
    expect(await store.graph.getNode(first.node_id)).toMatchObject({ kind: "source", status: "active", domain: null, confidence: null, props: { locator: "https://bi.example/ops" } });
    expect(await createSource(store, { title: "Again", source_kind: "dashboard", locator: "https://bi.example/ops" })).toEqual({ node_id: first.node_id, existing: true });

    const proposal = await createSource(store, { title: "Wiki", source_kind: "web", locator: "https://wiki.example/p", created_by: "agent", propose: true });
    expect(proposal).toMatchObject({ proposed: true });
    expect((await store.graph.getNode(proposal.node_id))!.status).toBe("proposed");
    expect(await createSource(store, { title: "Wiki", source_kind: "web", locator: "https://wiki.example/p", created_by: "agent", propose: true })).toEqual({
      node_id: proposal.node_id,
      existing: true,
      proposed: true,
    });
  });

  it("AC-071.9: a proposed edge from a source can change to a relation whose ends allow Source, and no other", async () => {
    const { model, store } = await open();
    await entities(store, ["PR-1"]);
    const src = await createSource(store, { title: "Ops dashboard", source_kind: "dashboard", locator: "https://bi.example/ops" });
    const proposed = await proposeEdge(store, model, S, { type: "MEASURES", from: src.node_id, to: "PR-1" });
    const edited = await editEdgeProposal(store, model, S, proposed.edge_id!, { type: "FEEDS", by: "user" });
    expect((await store.graph.getEdge(edited.id))!.type).toBe("FEEDS");
    await expect(editEdgeProposal(store, model, S, edited.id, { type: "RUNS_ON", by: "user" })).rejects.toBeInstanceOf(ProposalEditRefused);
  });

  it("AC-071.11: a source has no domain; a domain filter leaves it out", async () => {
    const { model, store } = await open();
    await entities(store, ["PR-1", "AP-1"]);
    const src = await createSource(store, { title: "Ops dashboard", source_kind: "dashboard", locator: "https://bi.example/ops" });
    await proposeEdge(store, model, S, { type: "FEEDS", from: src.node_id, to: "PR-1", by_person: true });
    await proposeEdge(store, model, S, { type: "FEEDS", from: src.node_id, to: "AP-1", by_person: true });
    expect((await store.graph.getNode(src.node_id))!.domain).toBeNull();
    const hits = async (domain?: string) => (await search(store, { text: "Ops dashboard", kind: "source", ...(domain ? { domain } : {}) })).nodes.map((r) => r.id);
    expect(await hits()).toEqual([src.node_id]);
    expect(await hits("processes")).toEqual([]);
    expect(await hits("systems")).toEqual([]);
  });

  it("AC-071.13: routing a note that names an entity proposes the one catalog relation from Note to its type", async () => {
    const { model, store } = await open();
    await entities(store, ["PR-1"], { title: "Month-end close" });
    await note(store, "NOTE-11111111-0001", "vault/processes/kpi.md");
    await routeExtraction(store, model, S, "vault/processes/kpi.md", { items: [{ kind: "entity", text: "Month-end close", confidence: 0.9, destination: "core", headingPath: [] }] } as never, {
      classify: () => ({ domain: null, type: null, confidence: 0, ambiguous: false }) as never,
      decidePromotion: () => ({ outcome: "execute", reason: "" }),
      noteId: "NOTE-11111111-0001",
    });
    expect(await store.graph.findEdges({ from: "NOTE-11111111-0001", type: "MEASURES", proposals: "only" })).toMatchObject([{ to: "PR-1", confidence: null, evidence: ["vault/processes/kpi.md"] }]);
  });
});

describe("impact does not pass through a note or a source (FEAT-071)", () => {
  it("AC-071.10: an entity related to another only through a source does not reach it", async () => {
    const { model, store } = await open("ladybug");
    await entities(store, ["AP-1", "PR-1"]);
    const src = await createSource(store, { title: "Ops dashboard", source_kind: "dashboard", locator: "https://bi.example/ops" });
    // AP-1 passes information to the source, and the source to PR-1 (flow): a chain through the source.
    await proposeEdge(store, model, S, { type: "PUBLISHES", from: "AP-1", to: src.node_id, by_person: true });
    await proposeEdge(store, model, S, { type: "FEEDS", from: src.node_id, to: "PR-1", by_person: true });
    const catalog = prepareQueries(model);
    const reached = (await impact(catalog, store.graph, parseImpactRequest({ node_id: "AP-1", min_confidence: 0 }, 0))).groups.flatMap((x) => x.nodes.map((n) => n.id));
    expect(reached).not.toContain("PR-1");
    expect(reached).not.toContain(src.node_id);
  });
});
