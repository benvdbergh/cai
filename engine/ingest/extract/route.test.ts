// FEAT-049 extraction routing. Runs on the graph test model. No vault data and no company data.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ingestExtractOperations } from "../../api/ops/ingest-extract.ts";
import { OPERATIONS, validate } from "../../api/index.ts";
import { type Action, AutonomyGate, decide, readAutonomySettings } from "../../autonomy/index.ts";
import { extractHandlers } from "../../caid/routes/ingest-extract.ts";
import { DEFAULT_GRAPH_SETTINGS as S } from "../../graph/index.ts";
import { entities, openTestGraph, type TestGraph } from "../../graph/testing.ts";
import { decideReviewItem, listReviewItems } from "../../review/index.ts";
import type { Classification } from "../classify/index.ts";
import { extractCandidates, type ExtractedItem, EXTRACTED_FROM, routeExtraction, type RouteOptions } from "./index.ts";

const PATH = "meetings/ops-sync.md";

const NOTE = [
  "# Ops sync",
  "",
  "## Decisions",
  "",
  "- Keep the Tuesday roster.",
  "",
  "## Entities",
  "",
  "- Rosterline",
  "",
  "## Planned",
  "",
  "Decision: A crew portal is desired.",
  "",
  "## Follow-ups",
  "",
  "- [ ] Send the roster note.",
].join("\n");

async function withGraph(run: (g: TestGraph) => Promise<void>, store: "memory" | "ladybug" = "memory"): Promise<void> {
  const g = await openTestGraph({ store });
  try {
    await run(g);
  } finally {
    await g.cleanup();
  }
}

function classification(over: Partial<Classification> = {}): Classification {
  return { domain: "systems", type: "App", targetId: null, confidence: 0.9, method: "content", ambiguous: false, unclassified: false, state: "baseline", supportingDomains: [], evidence: [], ...over };
}

function options(over: Partial<RouteOptions> = {}, workspace: unknown = {}): RouteOptions {
  const settings = readAutonomySettings(workspace);
  return {
    classify: () => classification(),
    decidePromotion: (facts) => decide(settings, { class: "working.promote", actor: "agent", target_type: facts.type } satisfies Action),
    ...over,
  };
}

describe("FEAT-049 extraction routing", () => {
  it("AC-049.1: an action and a loose decision become working items with the note as evidence", async () => {
    // covers: AC-049.1
    await withGraph(async (g) => {
      await g.store.graph.writeNode({ id: "NOTE-aaaa-01", kind: "note", layer: "core", title: "Ops sync", status: "active", note: { path: PATH, note_kind: "meeting" } });
      const extraction = extractCandidates({ text: NOTE, path: PATH, extract: ["decisions", "actions"] });
      const result = await routeExtraction(g.store, g.model, S, PATH, extraction, options({ noteId: "NOTE-aaaa-01" }));
      const loose = result.items.filter((item) => item.destination === "working");
      expect(loose.map((item) => [item.kind, item.text, item.route])).toEqual([
        ["decision", "Keep the Tuesday roster.", "working"],
        ["action", "Send the roster note.", "working"],
      ]);
      for (const item of loose) {
        const node = await g.store.graph.getNode(item.node_id!);
        expect(node).toMatchObject({ layer: "working", type: item.kind, evidence: [PATH], created_by: "ingest" });
        const edges = await g.store.graph.findEdges({ from: item.node_id!, layer: "working", current: true });
        expect(edges.map((e) => [e.type, e.to])).toEqual([[EXTRACTED_FROM, "NOTE-aaaa-01"]]);
      }
    });
  });

  it("AC-049.2: an entity that names a core entity is linked to it and creates no working node", async () => {
    // covers: AC-049.2
    await withGraph(async (g) => {
      await entities(g.store, ["AP-1"], { title: "Crew Rostering", aliases: ["Rosterline"] });
      const extraction = extractCandidates({ text: NOTE, path: PATH, extract: ["entities"] });
      const result = await routeExtraction(g.store, g.model, S, PATH, extraction, options());
      expect(result.items.map((item) => [item.text, item.route, item.node_id])).toEqual([["Rosterline", "linked", "AP-1"]]);
      expect((await g.store.graph.getNode("AP-1"))!.use_count).toBe(1);
      expect(await g.store.graph.findNodes({ layer: "working" })).toEqual([]);
    });
  });

  it("AC-049.3: a new entity waits in the review queue as a promotion that shows the lower score", async () => {
    // covers: AC-049.3
    await withGraph(async (g) => {
      const extraction = extractCandidates({ text: NOTE, path: PATH, extract: ["entities"] });
      const result = await routeExtraction(g.store, g.model, S, PATH, extraction, options());
      const item = result.items[0]!;
      expect(item).toMatchObject({ text: "Rosterline", route: "review", type: "App", state: "baseline" });
      const queue = await listReviewItems(g.store, S, { kind: "promotion" });
      expect(queue.map((q) => [q.target_id, q.proposal])).toEqual([[item.node_id, { type: "App", confidence: null, score: 0.6 }]]);
    });
  });

  it("AC-049.4: a planned item is proposed and confirmed as a target element", async () => {
    // covers: AC-049.4
    await withGraph(async (g) => {
      const extraction = extractCandidates({ text: NOTE, path: PATH, extract: ["decisions"] });
      const result = await routeExtraction(g.store, g.model, S, PATH, extraction, options());
      const planned = result.items.find((item) => item.destination === "target")!;
      expect(planned).toMatchObject({ text: "A crew portal is desired.", route: "review", state: "target" });
      const [queued] = await listReviewItems(g.store, S, { kind: "promotion" });
      expect(queued!.proposal).toEqual({ type: "App", confidence: null, score: 0.8, state: "target" });
      await decideReviewItem(g.store, g.model, S, { id: queued!.id, decision: "confirm" });
      const promoted = (await g.store.graph.getNode(planned.node_id!))!.props.promoted_to as string;
      // AC-070.8: the score is not written as the node's confidence.
      expect(await g.store.graph.getNode(promoted)).toMatchObject({ layer: "core", type: "App", state: "target", confidence: null });
    });
  });

  it("AC-049.5: routing is a pipeline, so a promotion waits for a person even at level auto; an ambiguous type waits too", async () => {
    // covers: AC-049.5 (changed by FEAT-070)
    await withGraph(async (g) => {
      const auto = { autonomy: { "working.promote": "auto" } };
      const text = ["## Entities", "", "Entity: Rosterline", "Entity: Fleetbook"].join("\n");
      const extraction = extractCandidates({ text, path: PATH });
      const classify = (item: ExtractedItem) => classification({ ambiguous: item.text === "Fleetbook" });
      const result = await routeExtraction(g.store, g.model, S, PATH, extraction, options({ classify }, auto));
      expect(result.items.map((item) => [item.text, item.route])).toEqual([
        ["Rosterline", "review"],
        ["Fleetbook", "review"],
      ]);
      expect(await g.store.graph.getNode(result.items[0]!.node_id!)).toMatchObject({ layer: "working" });
    });
  });

  it("AC-049.6: an entity no type fits stays a working item with no proposal", async () => {
    // covers: AC-049.6
    await withGraph(async (g) => {
      const extraction = extractCandidates({ text: NOTE, path: PATH, extract: ["entities"] });
      const classify = () => classification({ type: null, domain: null, unclassified: true, confidence: 0 });
      const result = await routeExtraction(g.store, g.model, S, PATH, extraction, options({ classify }));
      expect(result.items.map((item) => [item.route, item.type])).toEqual([["working", null]]);
      expect(await listReviewItems(g.store, S)).toEqual([]);
    });
  });

  it("AC-049.7: a second run reuses the items and does not revive a rejected proposal", async () => {
    // covers: AC-049.7
    await withGraph(async (g) => {
      const extraction = extractCandidates({ text: NOTE, path: PATH });
      const first = await routeExtraction(g.store, g.model, S, PATH, extraction, options());
      const [promotion] = await listReviewItems(g.store, S, { kind: "promotion" });
      await decideReviewItem(g.store, g.model, S, { id: promotion!.id, decision: "reject" });
      const second = await routeExtraction(g.store, g.model, S, PATH, extraction, options());
      expect(second.items.map((item) => item.node_id)).toEqual(first.items.map((item) => item.node_id));
      expect((await g.store.graph.findNodes({ layer: "working" })).length).toBe(first.items.length);
      expect((await listReviewItems(g.store, S, { kind: "promotion" })).map((q) => q.id)).not.toContain(promotion!.id);
      expect(second.items.find((item) => item.node_id === promotion!.target_id)!.route).toBe("working");
    });
  });

  it("AC-049.8: a dry run returns the routes and writes nothing", async () => {
    // covers: AC-049.8
    await withGraph(async (g) => {
      const extraction = extractCandidates({ text: NOTE, path: PATH });
      const result = await routeExtraction(g.store, g.model, S, PATH, extraction, options({ dryRun: true }));
      expect(result.dry_run).toBe(true);
      expect(result.items.map((item) => item.route)).toEqual(["working", "review", "review", "working"]);
      expect(await g.store.graph.findNodes({ layer: "working" })).toEqual([]);
    });
  });

  it("AC-049.9: caid reads the vault note, skips an excluded folder and refuses a path outside the vault", async () => {
    // covers: AC-049.9
    await withGraph(async (g) => {
      writeFileSync(join(g.dir, "workspace.yaml"), "name: graph-test\nconnectors:\n  vault:\n    root: vault\nexcluded_folders: [private]\ningest:\n  extract: [actions]\n");
      mkdirSync(join(g.dir, "vault", "meetings"), { recursive: true });
      mkdirSync(join(g.dir, "vault", "private"), { recursive: true });
      writeFileSync(join(g.dir, "vault", ...PATH.split("/")), NOTE);
      writeFileSync(join(g.dir, "vault", "private", "a.md"), NOTE);
      const autonomy = new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl"));
      const handler = extractHandlers({ store: g.store, model: g.model, settings: S, autonomy, workspaceDir: g.dir, workspace: { ingest: { extract: ["actions"] } } })["ingest.extract"]!;
      const call = (body: Record<string, unknown>) => handler({ params: {}, query: {}, body, actor: "agent" });
      const op = ingestExtractOperations[0]!;

      const routed = (await call({ path: PATH })) as { items: { kind: string; route: string }[] };
      expect(validate(op.response!, routed)).toEqual([]);
      expect(routed.items.map((item) => [item.kind, item.route])).toEqual([["action", "working"]]);
      expect(await call({ path: "private/a.md" })).toEqual({ path: "private/a.md", excluded: true, source: null, dry_run: false, items: [] });
      await expect(call({ path: "../workspace.yaml" })).rejects.toMatchObject({ code: "bad-param" });
      await expect(call({ path: "meetings/missing.md" })).rejects.toMatchObject({ code: "not-found" });
    }, "ladybug"); // the route looks the note up with a named query
  });

  it("AC-049.10: the registry serves POST /ingest/extract as the extract_note tool", () => {
    // covers: AC-049.10
    const op = OPERATIONS.find((o) => o.id === "ingest.extract")!;
    expect([op.method, op.path, op.tool?.name, op.tool?.readOnly, op.actionClass]).toEqual(["POST", "/ingest/extract", "extract_note", false, "working.write"]);
    expect(validate(op.body!, { path: PATH, dry_run: true })).toEqual([]);
    expect(validate(op.body!, { dry_run: true }).length).toBeGreaterThan(0);
  });
});
