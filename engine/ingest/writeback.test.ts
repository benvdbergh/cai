// Write-back of note links made in the graph (03 · Front matter, D18; FEAT-013).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AutonomyGate, readAutonomySettings } from "../autonomy/index.ts";
import { graphHandlers } from "../caid/routes/graph.ts";
import { reviewHandlers } from "../caid/routes/review.ts";
import { DEFAULT_GRAPH_SETTINGS as S, proposeEdge, proposeEdgeChange } from "../graph/index.ts";
import { entities, openTestGraph, type TestGraph } from "../graph/testing.ts";
import { declareLink, editLinks, undeclareLink } from "./writeback.ts";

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
    expect(declareLink("---\nentity_id: AP-1\n---\n", "AP-1", "primary")).toEqual({ outcome: "unchanged" });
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

  it("AC-013.13: removes a closed link's entity ID, with only the changed key lines changed", () => {
    // covers: AC-013.13
    const fm = "\uFEFF---\r\ntitle: \"Kept  as is\"   # comment\r\nentity_id: AP-1\r\nrelated_entity_ids: [AP-2, AP-3, AP-4]\r\nstatus: draft\r\n---\r\n";
    expect(undeclareLink(fm + BODY, "AP-1").content).toBe(fm.replace("entity_id: AP-1\r\n", "") + BODY);
    expect(undeclareLink(fm + BODY, "AP-3").content).toBe(fm.replace("[AP-2, AP-3, AP-4]", "[AP-2, AP-4]") + BODY);
    expect(undeclareLink(fm + BODY, "AP-4").content).toBe(fm.replace("[AP-2, AP-3, AP-4]", "[AP-2, AP-3]") + BODY);
    expect(undeclareLink('---\nrelated_entity_ids: ["AP-1"] # links\n---\nx', "AP-1").content).toBe("---\nrelated_entity_ids: [] # links\n---\nx");
    expect(undeclareLink("---\nrelated_entity_ids:\n  - AP-1\n  - AP-2\n  - AP-3\ntitle: t\n---\nx", "AP-2").content).toBe("---\nrelated_entity_ids:\n  - AP-1\n  - AP-3\ntitle: t\n---\nx");
    expect(undeclareLink("---\r\nrelated_entity_ids:\r\n  - AP-1\r\ntitle: t\r\n---\r\nx", "AP-1").content).toBe("---\r\nrelated_entity_ids: []\r\ntitle: t\r\n---\r\nx");
    expect(undeclareLink("---\nrelated_entity_ids: AP-1\n---\nx", "AP-1").content).toBe("---\nrelated_entity_ids: []\n---\nx");
    // Nothing declared: nothing is written.
    expect(undeclareLink("---\ntitle: t\nrelated_entity_ids: [AP-2]\n---\nx", "AP-1")).toEqual({ outcome: "unchanged" });
    expect(undeclareLink(BODY, "AP-1")).toEqual({ outcome: "unchanged" });
    // A form this write does not change, or one that would not read back: the note stays as it was.
    expect(undeclareLink("---\nentity_id: AP-1\n", "AP-1")).toMatchObject({ outcome: "skipped", reason: "The front matter has no closing line." });
    expect(undeclareLink("---\nentity_id: >\n  AP-1\n---\n", "AP-1")).toMatchObject({ outcome: "skipped" });
  });

  it("AC-013.14: an ID declared under the other key moves to its role's key and is declared once", () => {
    // covers: AC-013.14
    expect(declareLink("---\nentity_id: AP-1\n---\n", "AP-1", "supporting").content).toBe("---\nrelated_entity_ids: [AP-1]\n---\n");
    expect(declareLink("---\nentity_id: AP-1\nrelated_entity_ids: [AP-2]\n---\n", "AP-1", "supporting").content).toBe("---\nrelated_entity_ids: [AP-2, AP-1]\n---\n");
    expect(declareLink("---\nentity_id: AP-1\nrelated_entity_ids: [AP-1]\n---\n", "AP-1", "supporting").content).toBe("---\nrelated_entity_ids: [AP-1]\n---\n");
    expect(declareLink("---\ntitle: t\nrelated_entity_ids: [AP-1, AP-2]\n---\n", "AP-1", "primary").content).toBe("---\ntitle: t\nrelated_entity_ids: [AP-2]\nentity_id: AP-1\n---\n");
    expect(declareLink("\uFEFF---\r\nrelated_entity_ids:\r\n  - AP-1\r\n---\r\nx", "AP-1", "primary").content).toBe("\uFEFF---\r\nrelated_entity_ids: []\r\nentity_id: AP-1\r\n---\r\nx");
    // Held by another primary entity: nothing moves.
    expect(declareLink("---\nentity_id: AP-9\nrelated_entity_ids: [AP-1]\n---\n", "AP-1", "primary")).toEqual({ outcome: "skipped", reason: "entity_id already names AP-9." });
    // A primary link that moves to another entity keeps the entity_id line in its place.
    expect(editLinks("---\ntitle: t\nentity_id: AP-1\nstatus: draft\n---\nx", [{ change: "remove", to: "AP-1" }, { change: "declare", to: "AP-2", role: "primary" }])).toEqual({
      content: "---\ntitle: t\nentity_id: AP-2\nstatus: draft\n---\nx",
      results: [{ outcome: "written" }, { outcome: "written" }],
    });
  });

  /** A workspace whose vault holds one note, NOTE-A at systems/app.md, with `text`. */
  async function noteVault(g: TestGraph, text: string): Promise<string> {
    writeFileSync(join(g.dir, "workspace.yaml"), "name: graph-test\nconnectors:\n  vault:\n    root: vault\n");
    mkdirSync(join(g.dir, "vault", "systems"), { recursive: true });
    const file = join(g.dir, "vault", "systems", "app.md");
    writeFileSync(file, text);
    await g.store.graph.writeNode({ id: "NOTE-A", kind: "note", layer: "core", title: "App", status: "active", note: { path: "systems/app.md", note_kind: "note" } });
    return file;
  }
  const link = (g: TestGraph, id: string, to: string, role: "primary" | "supporting", state: "baseline" | "target" = "baseline") =>
    g.store.graph.writeEdge({ id, type: "DESCRIBES", from: "NOTE-A", to, layer: "core", state, evidence: ["systems/app.md"], props: { role } });
  const decide = (g: TestGraph, id: string, body: Record<string, unknown>) => {
    const autonomy = new AutonomyGate(readAutonomySettings({}), join(g.dir, ".state", "logs", "actions.jsonl"));
    const review = reviewHandlers({ store: g.store, model: g.model, settings: S, autonomy, workspaceDir: g.dir });
    return review["review.decide"]!({ params: { id }, query: {}, body, actor: "user" }) as Promise<{ front_matter?: unknown[] }>;
  };

  it("AC-013.13: a confirmed change of end removes the old entity from the note and declares the new one", async () => {
    // covers: AC-013.13
    const g = await openTestGraph();
    try {
      const file = await noteVault(g, "---\ntitle: App\nentity_id: AP-1\nrelated_entity_ids: [AP-3]\nstatus: draft\n---\n# App\n");
      await entities(g.store, ["AP-1", "AP-2", "AP-3", "AP-4"]);
      await link(g, "EDG-P", "AP-1", "primary");
      await link(g, "EDG-S", "AP-3", "supporting");
      const path = "systems/app.md";

      const moved = await proposeEdgeChange(g.store, g.model, S, { id: "EDG-P", values: { to: "AP-2" }, created_by: "agent" });
      expect((await decide(g, `edge:${moved.edge_id}`, { decision: "confirm" })).front_matter).toEqual([
        { edge_id: "EDG-P", path, to: "AP-1", role: "primary", change: "remove", outcome: "written" },
        { edge_id: moved.edge_id, path, to: "AP-2", role: "primary", change: "declare", outcome: "written" },
      ]);
      expect(readFileSync(file, "utf8")).toBe("---\ntitle: App\nentity_id: AP-2\nrelated_entity_ids: [AP-3]\nstatus: draft\n---\n# App\n");

      // The same through a bulk decision with ids, for a supporting link.
      const support = await proposeEdgeChange(g.store, g.model, S, { id: "EDG-S", values: { to: "AP-4" }, created_by: "agent" });
      expect((await decide(g, "bulk", { decision: "confirm", ids: [`edge:${support.edge_id}`] })).front_matter).toEqual([
        { edge_id: "EDG-S", path, to: "AP-3", role: "supporting", change: "remove", outcome: "written" },
        { edge_id: support.edge_id, path, to: "AP-4", role: "supporting", change: "declare", outcome: "written" },
      ]);
      expect(readFileSync(file, "utf8")).toBe("---\ntitle: App\nentity_id: AP-2\nrelated_entity_ids: [AP-4]\nstatus: draft\n---\n# App\n");
    } finally {
      await g.cleanup();
    }
  });

  it("AC-013.13: the old entity stays declared while another current link from the note to it remains", async () => {
    // covers: AC-013.13
    const g = await openTestGraph();
    try {
      const file = await noteVault(g, "---\nrelated_entity_ids: [AP-1]\n---\n# App\n");
      await entities(g.store, ["AP-1", "AP-2"]);
      await link(g, "EDG-1", "AP-1", "supporting");
      await link(g, "EDG-2", "AP-1", "supporting", "target");

      const moved = await proposeEdgeChange(g.store, g.model, S, { id: "EDG-1", values: { to: "AP-2" }, created_by: "agent" });
      expect((await decide(g, `edge:${moved.edge_id}`, { decision: "confirm" })).front_matter).toEqual([
        { edge_id: "EDG-1", path: "systems/app.md", to: "AP-1", role: "supporting", change: "remove", outcome: "unchanged", reason: "Another current link from the note to AP-1 remains." },
        { edge_id: moved.edge_id, path: "systems/app.md", to: "AP-2", role: "supporting", change: "declare", outcome: "written" },
      ]);
      expect(readFileSync(file, "utf8")).toBe("---\nrelated_entity_ids: [AP-1, AP-2]\n---\n# App\n");
    } finally {
      await g.cleanup();
    }
  });

  it("AC-013.14: a confirmed primary link whose entity the note lists as related moves the ID to entity_id", async () => {
    // covers: AC-013.14
    const g = await openTestGraph();
    try {
      const file = await noteVault(g, "---\ntitle: App\nrelated_entity_ids: [AP-1, AP-2]\n---\n# App\n");
      await entities(g.store, ["AP-1", "AP-2"]);
      const proposed = await proposeEdge(g.store, g.model, S, { type: "DESCRIBES", from: "NOTE-A", to: "AP-1", props: { role: "primary" }, propose: true });
      expect((await decide(g, `edge:${proposed.edge_id}`, { decision: "confirm" })).front_matter).toEqual([
        { edge_id: proposed.edge_id, path: "systems/app.md", to: "AP-1", role: "primary", change: "declare", outcome: "written" },
      ]);
      expect(readFileSync(file, "utf8")).toBe("---\ntitle: App\nrelated_entity_ids: [AP-2]\nentity_id: AP-1\n---\n# App\n");
    } finally {
      await g.cleanup();
    }
  });

  it("AC-072.5: an accepted retire of a note link removes the entity from the front matter and reports it", async () => {
    // covers: AC-072.5
    const g = await openTestGraph();
    try {
      const file = await noteVault(g, "---\ntitle: App\nentity_id: AP-1\nrelated_entity_ids: [AP-2, AP-3]\n---\n# App\n");
      await entities(g.store, ["AP-1", "AP-2", "AP-3"]);
      await link(g, "EDG-P", "AP-1", "primary");
      await link(g, "EDG-S", "AP-2", "supporting");
      const path = "systems/app.md";

      const supporting = await proposeEdgeChange(g.store, g.model, S, { id: "EDG-S", values: { retire: true }, created_by: "agent" });
      expect((await decide(g, `edge:${supporting.edge_id}`, { decision: "confirm" })).front_matter).toEqual([
        { edge_id: "EDG-S", path, to: "AP-2", role: "supporting", change: "remove", outcome: "written" },
      ]);
      expect(readFileSync(file, "utf8")).toBe("---\ntitle: App\nentity_id: AP-1\nrelated_entity_ids: [AP-3]\n---\n# App\n");

      const primary = await proposeEdgeChange(g.store, g.model, S, { id: "EDG-P", values: { retire: true }, created_by: "agent" });
      expect((await decide(g, `edge:${primary.edge_id}`, { decision: "confirm" })).front_matter).toEqual([
        { edge_id: "EDG-P", path, to: "AP-1", role: "primary", change: "remove", outcome: "written" },
      ]);
      expect(readFileSync(file, "utf8")).toBe("---\ntitle: App\nrelated_entity_ids: [AP-3]\n---\n# App\n");
    } finally {
      await g.cleanup();
    }
  });

  it("AC-072.7: an accepted role change moves the entity ID between the keys and declares it once", async () => {
    // covers: AC-072.7
    const g = await openTestGraph();
    try {
      const file = await noteVault(g, "---\ntitle: App\nentity_id: AP-1\nrelated_entity_ids: [AP-2]\n---\n# App\n");
      await entities(g.store, ["AP-1", "AP-2"]);
      await link(g, "EDG-P", "AP-1", "primary");
      await link(g, "EDG-S", "AP-2", "supporting");
      const path = "systems/app.md";

      const demote = await proposeEdgeChange(g.store, g.model, S, { id: "EDG-P", values: { role: "supporting" }, created_by: "agent" });
      expect((await decide(g, `edge:${demote.edge_id}`, { decision: "confirm" })).front_matter).toEqual([
        { edge_id: "EDG-P", path, to: "AP-1", role: "supporting", change: "declare", outcome: "written" },
      ]);
      expect(readFileSync(file, "utf8")).toBe("---\ntitle: App\nrelated_entity_ids: [AP-2, AP-1]\n---\n# App\n");

      const promote = await proposeEdgeChange(g.store, g.model, S, { id: "EDG-S", values: { role: "primary" }, created_by: "agent" });
      expect((await decide(g, `edge:${promote.edge_id}`, { decision: "confirm" })).front_matter).toEqual([
        { edge_id: "EDG-S", path, to: "AP-2", role: "primary", change: "declare", outcome: "written" },
      ]);
      expect(readFileSync(file, "utf8")).toBe("---\ntitle: App\nrelated_entity_ids: [AP-1]\nentity_id: AP-2\n---\n# App\n");
    } finally {
      await g.cleanup();
    }
  });
});
