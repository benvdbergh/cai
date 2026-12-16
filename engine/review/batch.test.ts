// FEAT-069 review batches. Runs on a fixture graph. No vault and no company data.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { reviewOperations } from "../api/ops/review.ts";
import { validate } from "../api/schema.ts";
import { AutonomyGate, readAutonomySettings } from "../autonomy/index.ts";
import { readMaxBatchSize, reviewHandlers } from "../caid/routes/review.ts";
import { DEFAULT_GRAPH_SETTINGS as S, proposeEdge } from "../graph/index.ts";
import { entities, type TestGraph, openTestGraph } from "../graph/testing.ts";
import type { Store } from "../store/index.ts";
import { decideReviewItem, groupBatches, listReviewItems, newReviewRun, RUN, type ReviewBatch, type ReviewItem, stampReviewRun } from "./index.ts";

async function withGraph(run: (g: TestGraph) => Promise<void>): Promise<void> {
  const g = await openTestGraph();
  try {
    await run(g);
  } finally {
    await g.cleanup();
  }
}

const teams = (n: number) => Array.from({ length: n }, (_, i) => `TM-${i + 1}`);

/** Propose `count` edges TM-1 REPORTS_INTO TM-k through `store`. */
async function propose(g: TestGraph, store: Store, count: number, confidence = 0.5, offset = 2): Promise<string[]> {
  const ids: string[] = [];
  for (let k = offset; k < offset + count; k++) {
    const r = await proposeEdge(store, g.model, S, { type: "REPORTS_INTO", from: "TM-1", to: `TM-${k}`, confidence, propose: true });
    ids.push(`edge:${r.edge_id}`);
  }
  return ids;
}

function handlers(g: TestGraph, workspace: unknown = {}) {
  return reviewHandlers({
    store: g.store,
    model: g.model,
    settings: S,
    autonomy: new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl")),
    workspace,
  });
}

async function list(g: TestGraph, workspace: unknown = {}): Promise<{ items: ReviewItem[]; batches: ReviewBatch[]; max_batch_size: number }> {
  return (await handlers(g, workspace)["review.list"]!({ params: {}, query: {}, body: {}, actor: "user" })) as never;
}

describe("review batches (FEAT-069)", () => {
  it("puts everything one run proposes in one batch with its source", async () => {
    // covers: AC-069.1
    await withGraph(async (g) => {
      await entities(g.store, teams(5));
      const run = newReviewRun({ title: "Settlement ops sync", source_kind: "note", source: "processes/meetings/sync.md", created_by: "user" });
      const ids = await propose(g, stampReviewRun(g.store, run), 3);
      const body = await list(g);
      expect(body.batches).toEqual([
        { id: run.id, run_id: run.id, part: 1, parts: 1, title: "Settlement ops sync", source_kind: "note", source: "processes/meetings/sync.md", created_by: "user", created_at: run.created_at, items: expect.arrayContaining(ids) },
      ]);
      expect(body.items.every((item) => item.batch === run.id)).toBe(true);
      expect(validate(reviewOperations.find((op) => op.id === "review.list")!.response!, body)).toEqual([]);
    });
  });

  it("splits a run of 17 changes into parts of at most 15, the default", async () => {
    // covers: AC-069.2, AC-069.3
    await withGraph(async (g) => {
      await entities(g.store, teams(18));
      const run = newReviewRun({ title: "Folder plan: markets", source_kind: "folder_plan", source: "markets", created_by: "user" });
      await propose(g, stampReviewRun(g.store, run), 17);
      const body = await list(g);
      expect(body.max_batch_size).toBe(15);
      expect(body.batches.map((b) => [b.part, b.parts, b.items.length])).toEqual([
        [1, 2, 15],
        [2, 2, 2],
      ]);
      const smaller = await list(g, { review: { max_batch_size: 5 } });
      expect(smaller.batches.map((b) => b.items.length)).toEqual([5, 5, 5, 2]);
      expect(readMaxBatchSize({ review: { max_batch_size: 0 } })).toBe(15);
    });
  });

  it("leaves a proposal no run made as a single change", async () => {
    // covers: AC-069.4
    await withGraph(async (g) => {
      await entities(g.store, teams(3));
      await propose(g, g.store, 1);
      const body = await list(g);
      expect(body.batches).toEqual([]);
      expect(body.items[0]?.batch).toBeNull();
    });
  });

  it("keeps a new node in the part of the edge that needs it", () => {
    const run = newReviewRun({ title: "t", source_kind: "note", source: "n.md", created_by: null });
    const item = (id: string, kind: "edge" | "node", extra: Partial<ReviewItem> = {}): ReviewItem =>
      Object.assign(
        { id, kind, target_id: id.split(":")[1]!, confidence: 0.5, evidence: [], cross_domain: false, title: null, path: null, proposal: null, proposed_by: null, recorded_at: id, nodes: [], previous_confidence: null, original: null, replaces: null, follows: [], batch: null, ...extra },
        { [RUN]: run },
      ) as ReviewItem;
    const items = [item("edge:E1", "edge", { proposal: { from: "A", to: "B" } }), item("edge:E2", "edge", { proposal: { from: "A", to: "N" } }), item("node:N", "node")];
    const batches = groupBatches(items, 1);
    expect(batches.find((b) => b.items.includes("edge:E2"))?.items).toEqual(["node:N", "edge:E2"]);
  });

  it("accepts the listed changes whatever their confidence, and each keeps its own", async () => {
    // covers: AC-069.9, AC-069.18
    await withGraph(async (g) => {
      await entities(g.store, teams(4));
      const [low, high, left] = [...(await propose(g, g.store, 1, 0.45, 2)), ...(await propose(g, g.store, 1, 0.9, 3)), ...(await propose(g, g.store, 1, 0.5, 4))];
      const result = (await handlers(g)["review.decide"]!({ params: { id: "bulk" }, query: {}, body: { decision: "confirm", ids: [low, high] }, actor: "user" })) as { results: unknown[] };
      expect(result.results).toHaveLength(2);
      expect((await listReviewItems(g.store, S)).map((i) => i.id)).toEqual([left]);
      const edges = await g.store.graph.findEdges({ from: "TM-1", type: "REPORTS_INTO", current: true });
      expect(edges.map((e) => e.confidence).sort()).toEqual([0.45, 0.9]);
    });
  });

  it("rejects every open change of a batch and skips what has no reject", async () => {
    // covers: AC-069.10
    await withGraph(async (g) => {
      await entities(g.store, teams(4));
      const ids = await propose(g, g.store, 3);
      const result = await decideReviewItem(g.store, g.model, S, { id: "bulk", decision: "reject", ids: [...ids, "note:GONE"] });
      expect(result.results.map((r) => r.outcome)).toEqual(["rejected", "rejected", "rejected"]);
      expect(result.skipped).toEqual(["note:GONE"]);
      expect(await listReviewItems(g.store, S)).toEqual([]);
    });
  });

  it("refuses a bulk decision with ids that is not confirm or reject", async () => {
    await withGraph(async (g) => {
      await expect(decideReviewItem(g.store, g.model, S, { id: "bulk", decision: "merge", ids: ["edge:x"] })).rejects.toMatchObject({ code: "bad-param" });
      await expect(decideReviewItem(g.store, g.model, S, { id: "bulk", decision: "confirm", ids: [] })).rejects.toMatchObject({ code: "bad-param" });
    });
  });
});

