// FEAT-059 review item detail: the fields the item panel draws. Runs on a fixture graph.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { reviewOperations } from "../api/ops/review.ts";
import { validate } from "../api/schema.ts";
import { AutonomyGate, readAutonomySettings } from "../autonomy/index.ts";
import { saveStoredProposal } from "../caid/routes/model.ts";
import { reviewHandlers } from "../caid/routes/review.ts";
import { DEFAULT_GRAPH_SETTINGS as S, proposeEdge } from "../graph/index.ts";
import { entities, type TestGraph, openTestGraph } from "../graph/testing.ts";
import type { ModelProposal } from "../model/propose/index.ts";
import { listReviewItems } from "./index.ts";

async function withGraph(run: (g: TestGraph) => Promise<void>): Promise<void> {
  const g = await openTestGraph();
  try {
    await run(g);
  } finally {
    await g.cleanup();
  }
}

describe("review item detail (FEAT-059)", () => {
  it("names both edge ends with title, type and domain, and who proposed the edge", async () => {
    // covers: AC-059.1
    await withGraph(async (g) => {
      await entities(g.store, ["PR-1", "AP-1"]);
      const edge = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.55, created_by: "agent:scan" });
      const [item] = await listReviewItems(g.store, S);
      expect(item?.id).toBe(`edge:${edge.edge_id}`);
      expect(item?.proposed_by).toBe("agent:scan");
      expect(item?.nodes.map((n) => n.id)).toEqual(["PR-1", "AP-1"]);
      expect(item?.nodes[0]).toMatchObject({ id: "PR-1", type: "Process", title: "PR-1", layer: "core" });
      expect(item?.previous_confidence).toBeNull();
      expect(item?.replaces).toBeNull();
      const list = reviewOperations.find((op) => op.id === "review.list")!;
      expect(validate(list.response!, { items: [item] })).toEqual([]);
    });
  });

  it("AC-060.11: a proposed change shows the original's values beside the proposed ones", async () => {
    // covers: AC-059.2
    await withGraph(async (g) => {
      await entities(g.store, ["PR-1", "AP-1"]);
      const current = await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.9, evidence: ["a.md"], by_person: true });
      await proposeEdge(g.store, g.model, S, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.58, evidence: ["b.md"] });
      const [item] = await listReviewItems(g.store, S);
      expect(item).toMatchObject({
        kind: "edge",
        confidence: 0.58,
        previous_confidence: 0.9,
        proposal: { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.58, proposes: current.edge_id },
        original: { id: current.edge_id, type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.9, evidence: ["a.md"] },
        replaces: null,
      });
    });
  });

  it("names the edge a successor retires and that edge's ends", async () => {
    // covers: AC-059.3
    await withGraph(async (g) => {
      await entities(g.store, ["PR-1", "TM-1", "TM-2"]);
      const old = await proposeEdge(g.store, g.model, S, { type: "OWNED_BY", from: "PR-1", to: "TM-1", confidence: 0.9, propose: false });
      const next = await proposeEdge(g.store, g.model, S, { type: "OWNED_BY", from: "PR-1", to: "TM-2", confidence: 0.5 });
      const item = (await listReviewItems(g.store, S)).find((entry) => entry.target_id === next.edge_id);
      expect(item?.replaces).toEqual({ id: old.edge_id, type: "OWNED_BY", from: "PR-1", to: "TM-1" });
      expect(item?.nodes.map((n) => n.id).sort()).toEqual(["PR-1", "TM-1", "TM-2"]);
    });
  });

  it("lists the working edges a merge moves and the merge target", async () => {
    // covers: AC-059.4
    await withGraph(async (g) => {
      await entities(g.store, ["AP-1", "AP-2"]);
      await g.store.graph.writeNode({
        id: "MEM-M",
        kind: "entity",
        layer: "working",
        type: "fact",
        title: "Client portal",
        status: "active",
        props: { merge_proposal: { into: "AP-1", similarity: 0.93 } },
      });
      const moved = await proposeEdge(g.store, g.model, S, { type: "uses", from: "MEM-M", to: "AP-2", layer: "working", confidence: 0.8 });
      const [item] = await listReviewItems(g.store, S, { kind: "merge" });
      expect(item?.follows).toEqual([{ id: moved.edge_id, relation: "uses", direction: "out", other: "AP-2" }]);
      expect(item?.nodes.map((n) => n.id)).toEqual(["MEM-M", "AP-1", "AP-2"]);
    });
  });

  it("adds the stored model changes to a model proposal item", async () => {
    // covers: AC-059.5
    await withGraph(async (g) => {
      const proposal: ModelProposal = {
        id: "proposal-partner",
        status: "proposed",
        version: 15,
        order: ["domains", "types", "relations", "expectations"],
        affected_nodes: [],
        held_changes: [],
        domains: [],
        types: [
          { action: "keep", name: "Customer", prefix: "CUS", domain: "markets", label: "Customer" },
          { action: "add", name: "Partner", prefix: "PTN", domain: "markets", label: "Partner" },
        ],
        relations: [{ action: "add", type: "WORKS_WITH", from: ["Customer"], to: ["Partner"], cardinality: "many", vocabulary: "association", hierarchy: false, cross_domain: false }],
        expectations: [],
      } as unknown as ModelProposal;
      saveStoredProposal(g.dir, proposal);
      await g.store.graph.writeNode({ id: "MEM-MODEL", kind: "entity", layer: "working", type: "model", title: proposal.id, status: "active", props: { model_proposal: { id: proposal.id } } });
      const handlers = reviewHandlers({
        store: g.store,
        model: g.model,
        settings: S,
        workspaceDir: g.dir,
        autonomy: new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl")),
      });
      const body = (await handlers["review.list"]!({ params: {}, query: {}, body: {}, actor: "user" })) as { items: { proposal: Record<string, unknown> }[] };
      const types = body.items[0]?.proposal.types as { name: string }[];
      expect(types.map((t) => t.name)).toEqual(["Partner"]);
      expect(body.items[0]?.proposal).toMatchObject({ id: "proposal-partner", version: 15, relations: [expect.objectContaining({ type: "WORKS_WITH" })] });
    });
  });
});
