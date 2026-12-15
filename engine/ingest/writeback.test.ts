// Write-back of note links made in the graph (03 · Front matter, D18; FEAT-013).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AutonomyGate, readAutonomySettings } from "../autonomy/index.ts";
import { graphHandlers } from "../caid/routes/graph.ts";
import { reviewHandlers } from "../caid/routes/review.ts";
import { DEFAULT_GRAPH_SETTINGS as S, proposeEdge } from "../graph/index.ts";
import { entities, openTestGraph } from "../graph/testing.ts";
import { declareLink } from "./writeback.ts";

const BODY = "# Title\r\n\r\nText with --- and a list:\r\n- one\r\n";

describe("note link write-back (FEAT-013)", () => {
  it("AC-013.12: declares the link with only that key's line changed, byte for byte elsewhere", () => {
    // covers: AC-013.12
    const fm = "\uFEFF---\r\ntitle: \"Kept  as is\"   # comment\r\nrelated_entity_ids: []\r\nstatus: draft\r\n---\r\n";
    expect(declareLink(fm + BODY, "AP-1", "supporting").content).toBe(fm.replace("related_entity_ids: []", "related_entity_ids: [AP-1]") + BODY);
    expect(declareLink("---\nrelated_entity_ids: [AP-1]\n---\nx", "AP-2", "supporting").content).toBe("---\nrelated_entity_ids: [AP-1, AP-2]\n---\nx");
    expect(declareLink("---\nrelated_entity_ids:\n  - AP-1\ntitle: t\n---\nx", "AP-2", "supporting").content).toBe("---\nrelated_entity_ids:\n  - AP-1\n  - AP-2\ntitle: t\n---\nx");
    expect(declareLink("---\ntitle: t\n---\nx", "AP-2", "supporting").content).toBe("---\ntitle: t\nrelated_entity_ids: [AP-2]\n---\nx");
    expect(declareLink("---\ntitle: t\nentity_id:\n---\nx", "AP-2", "primary").content).toBe("---\ntitle: t\nentity_id: AP-2\n---\nx");
    expect(declareLink("---\ntitle: t\n---\nx", "AP-2", "primary").content).toBe("---\ntitle: t\nentity_id: AP-2\n---\nx");
    // A note without front matter gains a block that holds only the key.
    expect(declareLink(BODY, "AP-1", "primary").content).toBe(`---\r\nentity_id: AP-1\r\n---\r\n${BODY}`);
    // Declared already, or held by another primary entity: nothing is written.
    expect(declareLink("---\nentity_id: AP-1\n---\n", "AP-1", "supporting")).toEqual({ outcome: "unchanged" });
    expect(declareLink("---\nrelated_entity_ids: [AP-1]\n---\n", "AP-1", "supporting")).toEqual({ outcome: "unchanged" });
    expect(declareLink("---\nentity_id: AP-9\n---\n", "AP-1", "primary")).toMatchObject({ outcome: "skipped", reason: "entity_id already names AP-9." });
    expect(declareLink("---\nrelated_entity_ids: AP-9\n---\n", "AP-1", "supporting")).toMatchObject({ outcome: "skipped" });
    expect(declareLink("---\ntitle: [unclosed\n---\n", "AP-1", "supporting")).toMatchObject({ outcome: "skipped" });
  });

  it("AC-013.12: a confirmed or set note link is written back to its note in the vault", async () => {
    // covers: AC-013.12
    const g = await openTestGraph();
    try {
      writeFileSync(join(g.dir, "workspace.yaml"), "name: graph-test\nconnectors:\n  vault:\n    root: vault\n");
      mkdirSync(join(g.dir, "vault", "systems"), { recursive: true });
      writeFileSync(join(g.dir, "vault", "systems", "app.md"), "---\ntitle: App\n---\n# App\n");
      writeFileSync(join(g.dir, "vault", "systems", "plain.md"), "# Plain\n");
      await entities(g.store, ["AP-1", "AP-2"]);
      await g.store.graph.writeNode({ id: "NOTE-A", kind: "note", layer: "core", title: "App", status: "active", note: { path: "systems/app.md", note_kind: "note" } });
      await g.store.graph.writeNode({ id: "NOTE-B", kind: "note", layer: "core", title: "Plain", status: "active", note: { path: "systems/plain.md", note_kind: "note" } });
      const autonomy = new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl"));

      const proposed = await proposeEdge(g.store, g.model, S, { type: "DESCRIBES", from: "NOTE-A", to: "AP-1", confidence: 0.5, props: { role: "primary" } });
      const review = reviewHandlers({ store: g.store, model: g.model, settings: S, autonomy, workspaceDir: g.dir });
      const confirmed = await review["review.decide"]!({ params: { id: `edge:${proposed.edge_id}` }, query: {}, body: { decision: "confirm" }, actor: "user" });
      expect(confirmed).toMatchObject({ front_matter: [{ edge_id: proposed.edge_id, path: "systems/app.md", to: "AP-1", role: "primary", outcome: "written" }] });
      expect(readFileSync(join(g.dir, "vault", "systems", "app.md"), "utf8")).toBe("---\ntitle: App\nentity_id: AP-1\n---\n# App\n");

      // A link with no role is written as supporting: it does not claim the note's primary slot.
      const graph = graphHandlers({ store: g.store, model: g.model, settings: S, autonomy, workspaceDir: g.dir });
      const set = (await (graph["edges.set"] as (ctx: unknown) => Promise<unknown>)({
        params: { id: "NOTE-B" },
        query: {},
        body: { edges: [{ type: "DESCRIBES", to: "AP-2", confidence: 1 }] },
        actor: "user",
      })) as { front_matter?: unknown[] };
      expect(set.front_matter).toEqual([expect.objectContaining({ path: "systems/plain.md", to: "AP-2", role: "supporting", outcome: "written" })]);
      expect(readFileSync(join(g.dir, "vault", "systems", "plain.md"), "utf8")).toBe("---\nrelated_entity_ids: [AP-2]\n---\n# Plain\n");
    } finally {
      await g.cleanup();
    }
  });
});
