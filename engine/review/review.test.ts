// FEAT-027 review queue. Runs on a fixture graph. No vault and no company data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { reviewOperations } from "../api/ops/review.ts";
import { validate } from "../api/schema.ts";
import { ApiError } from "../api/index.ts";
import { AutonomyGate, readAutonomySettings } from "../autonomy/index.ts";
import { reviewHandlers } from "../caid/routes/review.ts";
import { DEFAULT_GRAPH_SETTINGS as S, proposeEdge } from "../graph/index.ts";
import { entities, type TestGraph, openTestGraph } from "../graph/testing.ts";
import { listTools } from "../../mcp/server.ts";
import { decideReviewItem, listReviewItems } from "./index.ts";

async function withGraph(run: (g: TestGraph) => Promise<void>): Promise<void> {
  const g = await openTestGraph();
  try {
    await run(g);
  } finally {
    await g.cleanup();
  }
}

describe("review queue (FEAT-027)", () => {
  it("lists tools and refuses ignore in the decide schema", () => {
    // covers: AC-027.10
    const reviewTools = () => listTools().filter((tool) => tool.name.endsWith("_review_item") || tool.name.endsWith("_review_items"));
    expect(reviewTools().map((tool) => tool.name).sort()).toEqual(["list_review_items", "resolve_review_item"]);
    expect(reviewTools().find((tool) => tool.name === "list_review_items")?.annotations.readOnlyHint).toBe(true);
    const decide = reviewOperations.find((op) => op.id === "review.decide");
    expect(decide?.path).toBe("/review/{id}/decide");
    expect(validate(decide!.body!, { decision: "ignore" }).length).toBeGreaterThan(0);
    expect(validate(decide!.body!, { decision: "confirm" })).toEqual([]);
    expect(reviewOperations.find((op) => op.id === "review.list")?.path).toBe("/review");
  });

  it("lists a pipeline's core edge at any confidence and marks a cross-domain edge", async () => {
    // covers: AC-027.1
    await withGraph(async (g) => {
      await entities(g.store, ["TM-1", "TM-2", "TM-3", "PR-1", "AP-1"]);
      await g.store.graph.writeNode({ id: "MEM-9", kind: "entity", layer: "working", type: "fact", title: "Loose fact", status: "active" });
      const same = await proposeEdge(g.store, g.model, S, { type: "REPORTS_INTO", from: "TM-1", to: "TM-2", confidence: 0.5 });
      await proposeEdge(g.store, g.model, S, { type: "REPORTS_INTO", from: "TM-1", to: "TM-3", confidence: 0.95, propose: false });
      const cross = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.55 });
      await proposeEdge(g.store, g.model, S, { type: "about", from: "MEM-9", to: "AP-1", layer: "working", confidence: 0.2 });
      const items = await listReviewItems(g.store, S);
      expect(items.map((item) => item.id).sort()).toEqual([`edge:${cross.edge_id}`, `edge:${same.edge_id}`].sort());
      expect(items.find((item) => item.id === `edge:${same.edge_id}`)).toMatchObject({ kind: "edge", cross_domain: false, confidence: 0.5 });
      expect(items.find((item) => item.id === `edge:${cross.edge_id}`)).toMatchObject({
        kind: "edge",
        cross_domain: true,
        confidence: 0.55,
        proposal: { type: "RUNS_ON", from: "PR-1", to: "AP-1" },
      });
    });
  });

  it("lists an unlinked note and leaves out a hub, an ignored note, and a linked note", async () => {
    // covers: AC-027.2
    await withGraph(async (g) => {
      await entities(g.store, ["AP-1"]);
      await g.store.graph.writeNode({ id: "NOTE-LOOSE", kind: "note", layer: "core", title: "Loose", status: "active", note: { path: "inbox/loose.md", note_kind: "note" } });
      await g.store.graph.writeNode({ id: "NOTE-HUB", kind: "note", layer: "core", title: "Hub", status: "active", note: { path: "org/_org.md", note_kind: "hub" } });
      await g.store.graph.writeNode({ id: "NOTE-SKIP", kind: "note", layer: "core", title: "Skip", status: "active", note: { path: "inbox/skip.md", note_kind: "note" } });
      await g.store.graph.updateNode("NOTE-SKIP", { props: { ignored: true } });
      await g.store.graph.writeNode({ id: "NOTE-LINK", kind: "note", layer: "core", title: "Linked", status: "active", note: { path: "systems/app.md", note_kind: "note" } });
      await g.store.graph.writeNode({ id: "NOTE-OLD", kind: "note", layer: "core", title: "Old", status: "archived", note: { path: "inbox/old.md", note_kind: "note" } });
      await proposeEdge(g.store, g.model, S, { type: "DESCRIBES", from: "NOTE-LINK", to: "AP-1", confidence: 1, by_person: true, props: { role: "primary" } });
      const items = await listReviewItems(g.store, S);
      expect(items).toEqual([
        expect.objectContaining({ id: "note:NOTE-LOOSE", kind: "unlinked_note", target_id: "NOTE-LOOSE", path: "inbox/loose.md", title: "Loose" }),
      ]);
    });
  });

  it("lists a stored promotion proposal and a stored merge proposal", async () => {
    // covers: AC-027.3
    await withGraph(async (g) => {
      await g.store.graph.writeNode({
        id: "MEM-P",
        kind: "entity",
        layer: "working",
        type: "fact",
        title: "Promote me",
        status: "active",
        evidence: ["a.md", "b.md"],
        props: { promotion_proposal: { type: "App", confidence: 0.8, by: "agent" } },
      });
      await g.store.graph.writeNode({
        id: "MEM-M",
        kind: "entity",
        layer: "working",
        type: "fact",
        title: "Merge me",
        status: "active",
        evidence: ["c.md"],
        props: { merge_proposal: { into: "AP-1", similarity: 0.95 } },
      });
      const items = await listReviewItems(g.store, S);
      expect(items.map((item) => item.id).sort()).toEqual(["merge:MEM-M", "promotion:MEM-P"]);
      expect(items.find((item) => item.kind === "promotion")).toMatchObject({ confidence: 0.8, proposal: { type: "App", confidence: 0.8 } });
      expect(items.find((item) => item.kind === "merge")).toMatchObject({ confidence: 0.95, proposal: { into: "AP-1", similarity: 0.95 } });
    });
  });

  it("confirm of an edge applies its proposed confidence, and confirm of a successor closes the old edge", async () => {
    // covers: AC-027.4, AC-060.4
    await withGraph(async (g) => {
      await entities(g.store, ["PR-1", "TM-1", "TM-2", "AP-1"]);
      const low = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.5 });
      await decideReviewItem(g.store, g.model, S, { id: `edge:${low.edge_id}`, decision: "confirm" });
      expect(await g.store.graph.getEdge(low.edge_id!)).toMatchObject({ confidence: 0.5, status: null });
      expect(await listReviewItems(g.store, S)).toEqual([]);

      const old = await proposeEdge(g.store, g.model, S, { type: "OWNED_BY", from: "PR-1", to: "TM-1", confidence: 0.9, propose: false });
      const next = await proposeEdge(g.store, g.model, S, { type: "OWNED_BY", from: "PR-1", to: "TM-2", confidence: 0.5 });
      expect(next.queued).toBe(true);
      await decideReviewItem(g.store, g.model, S, { id: `edge:${next.edge_id}`, decision: "confirm" });
      expect((await g.store.graph.getEdge(next.edge_id!))?.confidence).toBe(0.5);
      expect((await g.store.graph.getEdge(old.edge_id!))?.valid_to).not.toBeNull();
      expect((await listReviewItems(g.store, S)).map((item) => item.target_id)).not.toContain(next.edge_id);
    });
  });

  it("reject of an edge keeps it as rejected, leaves the queue, and is not proposed again", async () => {
    // covers: AC-027.5, AC-060.7, AC-060.15
    await withGraph(async (g) => {
      await entities(g.store, ["PR-1", "AP-1"]);
      const edge = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.5 });
      await decideReviewItem(g.store, g.model, S, { id: `edge:${edge.edge_id}`, decision: "reject" });
      expect(await listReviewItems(g.store, S)).toEqual([]);
      expect(await g.store.graph.getEdge(edge.edge_id!)).toMatchObject({ status: "rejected" });
      const again = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.6 });
      expect(again).toMatchObject({ outcome: "ignore", edge_id: edge.edge_id });
      expect(await listReviewItems(g.store, S)).toEqual([]);
    });
  });

  it("confirm of a promotion calls promote, and reject hides it until evidence grows", async () => {
    // covers: AC-027.6
    await withGraph(async (g) => {
      await g.store.graph.writeNode({
        id: "MEM-P",
        kind: "entity",
        layer: "working",
        type: "fact",
        title: "Promote me",
        status: "active",
        evidence: ["a.md", "b.md"],
        props: { promotion_proposal: { type: "App", confidence: 0.8 } },
      });
      await g.store.graph.writeNode({
        id: "MEM-R",
        kind: "entity",
        layer: "working",
        type: "fact",
        title: "Reject me",
        status: "active",
        evidence: ["a.md", "b.md"],
        props: { promotion_proposal: { type: "App", confidence: 0.6 } },
      });
      const confirmed = await decideReviewItem(g.store, g.model, S, { id: "promotion:MEM-P", decision: "confirm" });
      expect(confirmed.results[0]).toMatchObject({ outcome: "confirmed" });
      expect((await g.store.graph.getNode("MEM-P"))?.status).toBe("archived");
      expect((await g.store.graph.getNode("MEM-P"))?.props.promoted_to).toEqual(expect.any(String));

      await decideReviewItem(g.store, g.model, S, { id: "promotion:MEM-R", decision: "reject" });
      expect((await listReviewItems(g.store, S)).map((item) => item.id)).not.toContain("promotion:MEM-R");
      await g.store.graph.updateNode("MEM-R", { evidence: ["a.md", "b.md", "c.md"] });
      expect((await listReviewItems(g.store, S)).map((item) => item.id)).not.toContain("promotion:MEM-R");
      await g.store.graph.updateNode("MEM-R", { evidence: ["a.md", "b.md", "c.md", "d.md"] });
      expect((await listReviewItems(g.store, S)).map((item) => item.id)).toContain("promotion:MEM-R");
    });
  });

  it("merge calls mergeWorking, and reject clears the stored proposal", async () => {
    // covers: AC-027.7
    await withGraph(async (g) => {
      await entities(g.store, ["AP-1", "AP-2"]);
      await g.store.graph.writeNode({
        id: "MEM-M",
        kind: "entity",
        layer: "working",
        type: "fact",
        title: "Merge me",
        status: "active",
        evidence: ["c.md"],
        props: { merge_proposal: { into: "AP-1", similarity: 0.95 } },
      });
      await g.store.graph.writeNode({
        id: "MEM-N",
        kind: "entity",
        layer: "working",
        type: "fact",
        title: "Not this",
        status: "active",
        props: { merge_proposal: { into: "AP-2", by: "agent" } },
      });
      const merged = await decideReviewItem(g.store, g.model, S, { id: "merge:MEM-M", decision: "merge" });
      expect(merged.results[0]).toMatchObject({ outcome: "merged" });
      expect((await g.store.graph.getNode("MEM-M"))?.status).toBe("archived");
      expect((await g.store.graph.getNode("AP-1"))?.aliases).toContain("MEM-M");

      await decideReviewItem(g.store, g.model, S, { id: "merge:MEM-N", decision: "reject" });
      expect((await g.store.graph.getNode("MEM-N"))?.props).toMatchObject({ merge_rejected: true, merge_proposal: null });
      expect((await listReviewItems(g.store, S)).map((item) => item.id)).not.toContain("merge:MEM-N");
    });
  });

  it("bulk-accept confirms only items at or above the chosen confidence", async () => {
    // covers: AC-027.8
    await withGraph(async (g) => {
      await entities(g.store, ["TM-1", "TM-2", "TM-3"]);
      const low = await proposeEdge(g.store, g.model, S, { type: "REPORTS_INTO", from: "TM-1", to: "TM-2", confidence: 0.5 });
      const high = await proposeEdge(g.store, g.model, S, { type: "REPORTS_INTO", from: "TM-1", to: "TM-3", confidence: 0.65 });
      const preview = await listReviewItems(g.store, S, { minConfidence: 0.6 });
      expect(preview.map((item) => item.target_id)).toEqual([high.edge_id]);
      const handlers = reviewHandlers({
        store: g.store,
        model: g.model,
        settings: S,
        autonomy: new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl")),
      });
      const body = await handlers["review.decide"]!({
        params: { id: "bulk" },
        query: {},
        body: { decision: "confirm", min_confidence: 0.6 },
        actor: "user",
      });
      expect(body).toMatchObject({ id: "bulk", decision: "confirm", applied: true });
      expect(await g.store.graph.getEdge(high.edge_id!)).toMatchObject({ confidence: 0.65, status: null });
      expect(await g.store.graph.getEdge(low.edge_id!)).toMatchObject({ confidence: 0.5, status: "proposed" });
      expect((await listReviewItems(g.store, S)).map((item) => item.target_id)).toEqual([low.edge_id]);
    });
  });

  it("an agent confirm at propose is queued, a user confirm applies, and a blocked domain is refused", async () => {
    // covers: AC-027.9
    await withGraph(async (g) => {
      await entities(g.store, ["PR-1", "AP-1", "TM-1"]);
      const held = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.5 });
      const log = join(g.dir, ".state", "logs", "actions.jsonl");
      const propose = reviewHandlers({
        store: g.store,
        model: g.model,
        settings: S,
        autonomy: new AutonomyGate(readAutonomySettings({ autonomy: { "review.decide": "propose" } }), log),
      });
      const queued = await propose["review.decide"]!({
        params: { id: `edge:${held.edge_id}` },
        query: {},
        body: { decision: "confirm" },
        actor: "agent",
      });
      expect(queued).toMatchObject({ status: "queued", decision: { class: "review.decide", level: "propose" } });
      expect((await g.store.graph.getEdge(held.edge_id!))?.status).toBe("proposed");
      const applied = await propose["review.decide"]!({
        params: { id: `edge:${held.edge_id}` },
        query: {},
        body: { decision: "confirm" },
        actor: "user",
      });
      expect(applied).toMatchObject({ applied: true });
      expect(await g.store.graph.getEdge(held.edge_id!)).toMatchObject({ confidence: 0.5, status: null });

      const blockedEdge = await proposeEdge(g.store, g.model, S, { type: "OWNED_BY", from: "PR-1", to: "TM-1", confidence: 0.5 });
      const blocked = reviewHandlers({
        store: g.store,
        model: g.model,
        settings: S,
        autonomy: new AutonomyGate(
          readAutonomySettings({ autonomy: { overrides: [{ class: "review.decide", domain: "processes", level: "blocked" }] } }),
          log,
        ),
      });
      await expect(
        blocked["review.decide"]!({
          params: { id: `edge:${blockedEdge.edge_id}` },
          query: {},
          body: { decision: "confirm" },
          actor: "agent",
        }),
      ).rejects.toMatchObject({ code: "blocked" });
      expect((await g.store.graph.getEdge(blockedEdge.edge_id!))?.confidence).toBe(0.5);
      const lines = readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line) as { class: string });
      expect(lines.some((line) => line.class === "review.decide")).toBe(true);
    });
  });

  it("an agent confirm of a promotion waits on working.promote, and a user confirm promotes", async () => {
    await withGraph(async (g) => {
      await entities(g.store, ["AP-1"]);
      await g.store.graph.writeNode({
        id: "MEM-P",
        kind: "entity",
        layer: "working",
        type: "fact",
        title: "Promote me",
        status: "active",
        evidence: ["a.md", "b.md"],
        props: { promotion_proposal: { type: "App", confidence: 0.8, by: "agent" } },
      });
      const handlers = reviewHandlers({
        store: g.store,
        model: g.model,
        settings: S,
        autonomy: new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl")),
      });
      const queued = await handlers["review.decide"]!({
        params: { id: "promotion:MEM-P" },
        query: {},
        body: { decision: "confirm" },
        actor: "agent",
      });
      expect(queued).toMatchObject({ status: "queued", decision: { class: "working.promote", level: "propose" } });
      expect((await g.store.graph.getNode("MEM-P"))?.status).not.toBe("archived");
      const applied = await handlers["review.decide"]!({
        params: { id: "promotion:MEM-P" },
        query: {},
        body: { decision: "confirm" },
        actor: "user",
      });
      expect(applied).toMatchObject({ applied: true });
      expect((await g.store.graph.getNode("MEM-P"))?.status).toBe("archived");
    });
  });

  it("reassign writes the domain on an ambiguous note, and an edge reassign is refused", async () => {
    await withGraph(async (g) => {
      await g.store.graph.writeNode({
        id: "NOTE-AMB",
        kind: "note",
        layer: "core",
        title: "Which domain",
        status: "active",
        confidence: 0.5,
        note: { path: "inbox/which.md", note_kind: "note" },
        props: { ambiguous_classification: { domain: null, type: null, confidence: 0.5, reasons: ["The domain is ambiguous."] } },
      });
      const before = await listReviewItems(g.store, S);
      expect(before.map((item) => item.kind)).toContain("ambiguous");
      const result = await decideReviewItem(g.store, g.model, S, { id: "ambiguous:NOTE-AMB", decision: "reassign", domain: "org" });
      expect(result.results[0]).toMatchObject({ outcome: "reassigned" });
      const node = await g.store.graph.getNode("NOTE-AMB");
      expect(node?.domain).toBe("org");
      expect(node?.props.assigned_domain).toBe("org");
      expect(node?.props.review_decision).toBe("reassign");
      expect((await listReviewItems(g.store, S)).some((item) => item.kind === "ambiguous")).toBe(false);
    });
  });

  it("lists a stored model proposal and a stored realization candidate", async () => {
    await withGraph(async (g) => {
      await g.store.graph.writeNode({
        id: "MEM-MODEL",
        kind: "entity",
        layer: "working",
        type: "model",
        title: "proposal-1",
        status: "active",
        props: { model_proposal: { id: "proposal-1" } },
      });
      await g.store.graph.writeNode({
        id: "AP-9",
        kind: "entity",
        layer: "core",
        type: "App",
        state: "target",
        title: "Future app",
        status: "active",
      });
      await g.store.graph.updateNode("AP-9", { props: { realization_candidate: { evidence: "systems/future.md" } } });
      const items = await listReviewItems(g.store, S);
      expect(items.map((item) => item.kind).sort()).toEqual(["model_proposal", "realization"]);
    });
  });

  it("does not list a target node, and reassign and ignore are refused", async () => {
    // covers: AC-027.10
    await withGraph(async (g) => {
      await entities(g.store, ["PR-1", "AP-1"]);
      await g.store.graph.writeNode({ id: "AP-9", kind: "entity", layer: "core", type: "App", state: "target", title: "Future app", status: "active" });
      await g.store.graph.writeNode({ id: "NOTE-LOOSE", kind: "note", layer: "core", title: "Loose", status: "active", note: { path: "inbox/loose.md", note_kind: "note" } });
      const edge = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.5 });
      const items = await listReviewItems(g.store, S);
      expect(items.map((item) => item.target_id).sort()).toEqual(["NOTE-LOOSE", edge.edge_id].sort());
      expect(items.map((item) => item.kind).sort()).toEqual(["edge", "unlinked_note"]);
      await expect(decideReviewItem(g.store, g.model, S, { id: `edge:${edge.edge_id}`, decision: "reassign" })).rejects.toMatchObject({ code: "conflict" });
      await expect(decideReviewItem(g.store, g.model, S, { id: "note:NOTE-LOOSE", decision: "confirm" })).rejects.toMatchObject({ code: "conflict" });
      const handlers = reviewHandlers({
        store: g.store,
        model: g.model,
        settings: S,
        autonomy: new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl")),
      });
      await expect(
        handlers["review.decide"]!({ params: { id: `edge:${edge.edge_id}` }, query: {}, body: { decision: "ignore" }, actor: "user" }),
      ).rejects.toBeInstanceOf(ApiError);
      expect((await g.store.graph.getEdge(edge.edge_id!))?.confidence).toBe(0.5);
    });
  });

  it("filters every kind accurately on a populated graph with embeddings and coalesces concurrent review.list calls", async () => {
    await withGraph(async (g) => {
      await entities(g.store, ["AP-1", "TM-1", "PR-1"], { embedding: [0.1, 0.2, 0.3, 0.4] });
      // Add linked notes and trusted edges so Cypher pushdown filters out non-review noise.
      for (let i = 0; i < 10; i++) {
        const noteId = `NOTE-LINKED-${i}`;
        await g.store.graph.writeNode({
          id: noteId,
          kind: "note",
          layer: "core",
          title: `Linked ${i}`,
          status: "active",
          embedding: [0.1, 0.2, 0.3, 0.4],
          note: { path: `systems/linked-${i}.md`, note_kind: "note" },
        });
        await g.store.graph.writeEdge({
          id: `EDG-LINK-${i}`,
          type: "DESCRIBES",
          from: noteId,
          to: "AP-1",
          layer: "core",
          confidence: 1,
          props: { role: "primary" },
        });
      }
      await g.store.graph.writeNode({
        id: "NOTE-UNLINKED",
        kind: "note",
        layer: "core",
        title: "Unlinked",
        status: "active",
        embedding: [0.1, 0.2, 0.3, 0.4],
        note: { path: "inbox/unlinked.md", note_kind: "note" },
      });
      await g.store.graph.writeNode({
        id: "NOTE-UNCLASS",
        kind: "note",
        layer: "core",
        title: "Unclassified",
        status: "active",
        note: { path: "inbox/unclass.md", note_kind: "note" },
        props: { unclassified: true, review_reasons: ["No domain match."] },
      });
      const lowEdge = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.4 });
      await g.store.graph.writeNode({
        id: "AP-TARGET",
        kind: "entity",
        layer: "core",
        type: "App",
        state: "target",
        title: "Target app",
        status: "active",
      });
      await g.store.graph.updateNode("AP-TARGET", { props: { realization_candidate: { evidence: "systems/target.md" } } });

      const started = performance.now();
      const all = await listReviewItems(g.store, S);
      const elapsedMs = performance.now() - started;
      expect(elapsedMs).toBeLessThan(5_000);
      expect(all.map((item) => item.id)).toEqual([
        `edge:${lowEdge.edge_id}`,
        "note:NOTE-UNLINKED",
        "realization:AP-TARGET",
        "unclassified:NOTE-UNCLASS",
      ]);

      expect((await listReviewItems(g.store, S, { kind: "edge" })).map((i) => i.id)).toEqual([`edge:${lowEdge.edge_id}`]);
      expect((await listReviewItems(g.store, S, { kind: "unlinked_note" })).map((i) => i.id)).toEqual(["note:NOTE-UNLINKED"]);
      expect((await listReviewItems(g.store, S, { kind: "unclassified" })).map((i) => i.id)).toEqual(["unclassified:NOTE-UNCLASS"]);
      expect((await listReviewItems(g.store, S, { kind: "realization" })).map((i) => i.id)).toEqual(["realization:AP-TARGET"]);
      expect(await listReviewItems(g.store, S, { kind: "ambiguous" })).toEqual([]);

      // Coalesce concurrent identical review.list calls through reviewHandlers.
      const spy = vi.spyOn(g.store.graph, "findEdges");
      const handlers = reviewHandlers({
        store: g.store,
        model: g.model,
        settings: S,
        autonomy: new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl")),
      });
      const req = { params: {}, query: { kind: "edge" }, body: {}, actor: "user" as const };
      const [first, second] = await Promise.all([handlers["review.list"]!(req), handlers["review.list"]!(req)]);
      expect(first).toEqual(second);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
    });
  });
});
