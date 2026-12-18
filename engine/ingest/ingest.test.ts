import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../search/index.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../search/index.ts")>();
  return { ...actual, recomputePriorities: vi.fn(async () => 0) } as typeof actual;
});
import { type Caid, startCaid } from "../caid/index.ts";
import { startFakeRuntime } from "../embed/fake-runtime.ts";
import { loadModel, type ModelLoadResult } from "../model/load.ts";
import { recomputePriorities, search } from "../search/index.ts";
import { openStore, type Store } from "../store/index.ts";
import { proposeEdge, proposeEdgeChange, rejectEdge } from "../graph/index.ts";
import { DEFAULT_GRAPH_SETTINGS } from "../graph/settings.ts";
import { listReviewItems } from "../review/index.ts";
import { folderCoverage } from "./folders/enforce.ts";
import { EMBED_BATCH, ingestVault, parseNote, termsOf } from "./index.ts";

const DIM = 4;
const OPTS = { dimensions: DIM, bufferPoolBytes: 64 * 1024 * 1024 };
const FIXTURE = join(process.cwd(), "tests/fixtures/kestrel-bay-ferries");

const temps: string[] = [];
const stores: Store[] = [];
const running: Caid[] = [];
afterEach(async () => {
  for (const c of running.splice(0)) await c.stop().catch(() => undefined);
  for (const s of stores.splice(0)) await s.close().catch(() => undefined);
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempDir(prefix: string): string {
  const d = mkdtempSync(join(tmpdir(), prefix));
  temps.push(d);
  return d;
}

const MODEL = {
  "domains.yaml": "- id: org\n  root: vault/org\n- id: systems\n  root: vault/systems\n",
  "types.yaml": "- name: Team\n  prefix: TM\n  domain: org\n  label: Team\n- name: App\n  prefix: AP\n  domain: systems\n  label: Application\n",
  "relations.yaml": "- type: OWNED_BY\n  from: [App]\n  to: [Team]\n  cardinality: one\n  vocabulary: association\n",
};

function workspace(yaml = "name: test\n"): string {
  const ws = tempDir("cai-ingest-");
  writeFileSync(join(ws, "workspace.yaml"), yaml);
  mkdirSync(join(ws, "model"));
  for (const [f, t] of Object.entries(MODEL)) writeFileSync(join(ws, "model", f), t);
  mkdirSync(join(ws, "vault"));
  return ws;
}

function put(root: string, path: string, text: string): void {
  const file = join(root, ...path.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const note = (fm: Record<string, unknown>, body: string) =>
  `---\n${Object.entries(fm)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join("\n")}\n---\n\n${body}\n`;

async function open(ws: string, bufferPoolBytes = OPTS.bufferPoolBytes): Promise<{ store: Store; model: ModelLoadResult }> {
  const model = loadModel(ws);
  const store = await openStore(ws, model, { ...OPTS, bufferPoolBytes });
  stores.push(store);
  return { store, model };
}

const noteByPath = async (store: Store, path: string) => {
  const rows = await store.graph.readQuery("MATCH (n:Note {path: $p}) RETURN n.id AS id", { p: path });
  return rows[0] ? store.graph.getTypedNode(rows[0].id as string) : undefined;
};

const describesOf = async (store: Store, noteId: string) =>
  (await store.graph.readQuery("MATCH (a:Note {id: $id})-[e:DESCRIBES]->(b) RETURN b.id AS to, e.role AS role, e.valid_to AS valid_to, e.id AS id ORDER BY b.id", {
    id: noteId,
  })) as { to: string; role: string; valid_to: string | null; id: string }[];

const chunksOf = async (store: Store, noteId: string) =>
  (await store.graph.readQuery("MATCH (c:Chunk) WHERE c.node_id = $id RETURN c.id AS id, c.heading_path AS heading_path, c.text_ref AS text_ref, c.terms AS terms ORDER BY c.id", {
    id: noteId,
  })) as { id: string; heading_path: string[]; text_ref: string; terms: string }[];

describe("FEAT-013 parsing and chunking", () => {
  it("AC-013.2: one chunk per heading section with heading paths and line ranges; title fallbacks", () => {
    const text = [
      "---",
      "title: Booking engine",
      "summary: Sells crossings",
      "---",
      "Intro line.",
      "",
      "# Booking engine",
      "Top text.",
      "## Pricing",
      "Fares here.",
      "```",
      "# not a heading",
      "```",
      "### Discounts",
      "Students pay less.",
      "## Owners",
      "Digital team.",
    ].join("\n");
    const p = parseNote("systems/booking.md", text);
    expect(p.title).toBe("Booking engine");
    expect(p.summary).toBe("Sells crossings");
    expect(p.sections.map((s) => [s.heading_path, s.start, s.end])).toEqual([
      [[], 5, 5],
      [["Booking engine"], 7, 8],
      [["Booking engine", "Pricing"], 9, 13],
      [["Booking engine", "Pricing", "Discounts"], 14, 15],
      [["Booking engine", "Owners"], 16, 17],
    ]);
    expect(p.sections[2]!.text).toContain("# not a heading");
    expect(parseNote("a/x.md", "# First heading\n\ntext").title).toBe("First heading");
    expect(parseNote("a/plain-note.txt", "no headings").title).toBe("plain-note");
    expect(parseNote("a/bad.md", "---\n- a list\n---\ntext").front_matter).toBeNull();
  });

  it("AC-013.2: a # without a space before it stays in the heading; a closing run after a space does not", () => {
    const p = parseNote("a.md", "# Migrating to C#\nbody\n## Wrapped ##\nmore\n### F# and C# #\nend");
    expect(p.sections.map((s) => s.heading_path.at(-1))).toEqual(["Migrating to C#", "Wrapped", "F# and C#"]);
    expect(p.title).toBe("Migrating to C#");
  });

  it("AC-013.2: a fence closes only on a fence of the same character and at least the same length", () => {
    const text = ["# Top", "````", "```", "# inside", "````", "## After", "~~~", "# in tildes", "```", "~~~", "## Last"].join("\n");
    const p = parseNote("a.md", text);
    expect(p.sections.map((s) => s.heading_path)).toEqual([["Top"], ["Top", "After"], ["Top", "Last"]]);
    expect(p.sections[0]!.text).toContain("# inside");
    expect(p.sections[1]!.text).toContain("# in tildes");
  });

  it("AC-013.3: terms are the words in sorted order", () => {
    expect(termsOf("Gull Isle", "The ramp failed; the RAMP was rebuilt.")).toBe("failed gull isle ramp ramp rebuilt the the was");
  });
});

describe("FEAT-013 ingestion on LadybugDB", () => {
  it("AC-013.1: a fixture workspace becomes note nodes, entities from their primary notes, links and domains", async () => {
    const ws = tempDir("cai-ingest-fx-");
    cpSync(FIXTURE, ws, { recursive: true });
    const { store, model } = await open(ws, 512 * 1024 * 1024);
    const report = await ingestVault(store, model, ws);
    const files = (readdirSync(join(ws, "vault"), { recursive: true }) as string[]).filter((f) => f.endsWith(".md"));
    expect(report.added).toHaveLength(files.length);
    const vaultPath = (f: string) => f.split("\\").join("/");
    const dated = files.filter((f) => {
      const text = readFileSync(join(ws, "vault", f), "utf8");
      if (!text.startsWith("---\n")) return false;
      const end = text.indexOf("\n---", 4);
      return end > 0 && /^date:/m.test(text.slice(4, end));
    });
    expect(report.findings.map((f) => `${f.path} ${f.severity} ${f.rule} ${f.message}`).sort()).toEqual(
      dated.map((f) => `${vaultPath(f)} warning front-matter.unknown Unknown front matter key "date".`).sort(),
    );

    const n = await noteByPath(store, "fleet/gull-isle-slipway.md");
    expect(n).toMatchObject({ kind: "note", status: "active", domain: "fleet", title: "Gull Isle slipway" });
    const entity = await store.graph.getTypedNode("BT-fdd37891-ccff");
    expect(entity).toMatchObject({ kind: "entity", type: model.types.find((t) => t.prefix === "BT")!.name, state: "baseline", title: "Gull Isle slipway" });
    expect(entity?.summary).toMatch(/Island slipway/);
    expect(await describesOf(store, n!.id)).toEqual([expect.objectContaining({ to: "BT-fdd37891-ccff", role: "primary", valid_to: null })]);

    const journal = await noteByPath(store, "journal/2025-09-02.md");
    expect(journal?.domain).toBeNull();
    expect(report.unlinked).toContain("journal/2025-09-02.md");
    expect(report.unlinked).not.toContain("fleet/_fleet.md");
  }, 60_000);

  it("AC-013.3: chunks hold sorted words and a text_ref, never the text in reading order", async () => {
    const ws = workspace();
    const body = "# Ticketing portal\n\nThe portal sells ferry crossings online.\n\n## Owners\n\nOwned by the digital team.";
    put(join(ws, "vault"), "systems/portal.md", note({ title: "Ticketing portal", note_kind: "entity", status: "active", summary: "Sells crossings", entity_id: "AP-00000001-0001" }, body));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const n = await noteByPath(store, "systems/portal.md");
    const chunks = await chunksOf(store, n!.id);
    expect(chunks.map((c) => [c.heading_path, c.text_ref])).toEqual([
      [["Ticketing portal"], "systems/portal.md#L9-L11"],
      [["Ticketing portal", "Owners"], "systems/portal.md#L13-L15"],
    ]);
    expect(chunks[0]!.terms).toBe(termsOf("Ticketing portal", "Sells crossings", "Ticketing portal", "The portal sells ferry crossings online."));
    for (const c of chunks) expect(c.terms.split(" ")).toEqual([...c.terms.split(" ")].sort());
    const all = JSON.stringify(await store.graph.readQuery("MATCH (x:Node) RETURN x.title, x.summary, x.props")) + JSON.stringify(chunks);
    expect(all).not.toContain("sells ferry crossings online");
    expect(all).not.toContain("Owned by the digital team");
  });

  it("AC-013.4: an edited note keeps its ID, replaces its chunks and reconciles its declared links", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/digital.md", note({ title: "Digital team", note_kind: "entity", status: "active", summary: "Runs the apps", entity_id: "TM-00000001-0001" }, "# Digital team\n\nRuns apps."));
    put(v, "org/ops.md", note({ title: "Ops team", note_kind: "entity", status: "active", summary: "Runs ships", entity_id: "TM-00000001-0002" }, "# Ops team\n\nRuns ships."));
    put(v, "systems/portal.md", note({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", entity_id: "AP-00000001-0001", related_entity_ids: ["TM-00000001-0001"] }, "# Portal\n\nOld text."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const before = await noteByPath(store, "systems/portal.md");
    const edgesBefore = await describesOf(store, before!.id);
    const primaryBefore = edgesBefore.find((e) => e.role === "primary")!;

    put(v, "systems/portal.md", note({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", entity_id: "AP-00000001-0001", related_entity_ids: ["TM-00000001-0002"] }, "# Portal\n\nNew wording here.\n\n## More\n\nExtra."));
    const report = await ingestVault(store, model, ws);
    expect(report.updated).toEqual(["systems/portal.md"]);
    const after = await noteByPath(store, "systems/portal.md");
    expect(after!.id).toBe(before!.id);
    expect((await chunksOf(store, after!.id)).map((c) => c.heading_path)).toEqual([["Portal"], ["Portal", "More"]]);
    const edges = await describesOf(store, after!.id);
    expect(edges.find((e) => e.id === primaryBefore.id)).toMatchObject({ role: "primary", valid_to: null });
    expect(edges.find((e) => e.to === "TM-00000001-0001")?.valid_to).not.toBeNull();
    expect(edges.find((e) => e.to === "TM-00000001-0002")).toMatchObject({ role: "supporting", valid_to: null });
    expect(report).toMatchObject({ edges_added: 1, edges_closed: 1 });
  });

  it("AC-013.4: editing a note keeps its aliases, usage and priority", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "systems/portal.md", note({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", entity_id: "AP-00000001-0001" }, "# Portal\n\nOld."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const before = await noteByPath(store, "systems/portal.md");
    await store.graph.updateNode(before!.id, { use_count: 5, last_seen: "2026-11-01T00:00:00.000Z", priority: 0.9, aliases: ["Ticket shop"] });

    put(v, "systems/portal.md", note({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", entity_id: "AP-00000001-0001" }, "# Portal\n\nNew."));
    const report = await ingestVault(store, model, ws);
    expect(report.updated).toEqual(["systems/portal.md"]);
    const after = await noteByPath(store, "systems/portal.md");
    expect(after).toMatchObject({ id: before!.id, use_count: 5, priority: 0.9, aliases: ["Ticket shop"] });
    expect(after!.last_seen).toMatch(/^2026-11-01/);
  });

  it("AC-013.4, AC-070.1, AC-070.2: DESCRIBES links go through the edge rules and carry a state; the link and the new entity start unrated, and the note has no confidence", async () => {
    const ws = workspace();
    put(join(ws, "vault"), "systems/portal.md", note({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", entity_id: "AP-00000001-0001" }, "# Portal"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const n = await noteByPath(store, "systems/portal.md");
    const edges = await store.graph.findEdges({ from: n!.id, type: "DESCRIBES" });
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ state: "baseline", confidence: null, status: null, created_by: "ingest" });
    expect(n!.confidence).toBeNull();
    expect(await store.graph.getNode("AP-00000001-0001")).toMatchObject({ confidence: null, status: "active" });
  });

  it("AC-071.6: a note's typed catalog relation stays when the note is ingested again, and the front matter is unchanged", async () => {
    const ws = workspace();
    writeFileSync(join(ws, "model", "relations.yaml"), MODEL["relations.yaml"] + "- type: INFORMS\n  from: [Note]\n  to: [Team]\n  cardinality: many\n  vocabulary: association\n");
    const text = note({ title: "Weekly", note_kind: "meeting", status: "active", summary: "Sync" }, "# Weekly");
    put(join(ws, "vault"), "org/weekly.md", text);
    const { store, model } = await open(ws);
    await store.graph.writeNode({ id: "TM-00000001-0001", kind: "entity", layer: "core", type: "Team", state: "baseline", title: "Ops", status: "active" });
    await ingestVault(store, model, ws);
    const n = (await noteByPath(store, "org/weekly.md"))!;
    const { proposeEdge } = await import("../graph/index.ts");
    const edge = await proposeEdge(store, model, DEFAULT_GRAPH_SETTINGS, { type: "INFORMS", from: n.id, to: "TM-00000001-0001", by_person: true });
    expect(edge).toMatchObject({ outcome: "add" });
    put(join(ws, "vault"), "org/weekly.md", text.replace("# Weekly", "# Weekly, again"));
    await ingestVault(store, model, ws);
    expect((await store.graph.getEdge(edge.edge_id!))!.valid_to).toBeNull();
    expect(readFileSync(join(ws, "vault", "org", "weekly.md"), "utf8")).toBe(text.replace("# Weekly", "# Weekly, again"));
  });

  it("AC-013.7: an entity_id that moves to another note in one run is not a duplicate", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    const fm = (extra: Record<string, unknown>) => ({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", ...extra });
    put(v, "systems/old.md", note(fm({ entity_id: "AP-00000001-0001" }), "# Portal"));
    put(v, "systems/new.md", note(fm({}), "# Portal, new home"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);

    put(v, "systems/old.md", note(fm({}), "# Portal, moved"));
    put(v, "systems/new.md", note(fm({ entity_id: "AP-00000001-0001" }), "# Portal, new home"));
    const report = await ingestVault(store, model, ws);
    expect(report.findings.filter((f) => f.rule === "entity-id.duplicate")).toEqual([]);
    const primary = async (path: string) => (await describesOf(store, (await noteByPath(store, path))!.id)).filter((e) => e.role === "primary" && e.valid_to === null);
    expect(await primary("systems/new.md")).toHaveLength(1);
    expect(await primary("systems/old.md")).toHaveLength(0);
  });

  it("AC-013.4: a related_entity_ids entry whose entity appears in a later run is linked then", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "systems/portal.md", note({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", entity_id: "AP-00000001-0001", related_entity_ids: ["TM-00000001-0001"] }, "# Portal\n\nWords."));
    const { store, model } = await open(ws);
    const first = await ingestVault(store, model, ws);
    expect(first.findings.map((f) => f.rule)).toContain("related-entity.unknown");

    put(v, "org/digital.md", note({ title: "Digital team", note_kind: "entity", status: "active", summary: "Runs the apps", entity_id: "TM-00000001-0001" }, "# Digital team"));
    const second = await ingestVault(store, model, ws);
    expect(second.added).toEqual(["org/digital.md"]);
    expect(second.relinked).toEqual(["systems/portal.md"]);
    const n = await noteByPath(store, "systems/portal.md");
    expect(await describesOf(store, n!.id)).toEqual(
      expect.arrayContaining([expect.objectContaining({ to: "TM-00000001-0001", role: "supporting", valid_to: null }), expect.objectContaining({ to: "AP-00000001-0001", role: "primary" })]),
    );
    const chunk = (await store.graph.getChunks([(await chunksOf(store, n!.id))[0]!.id]))[0]!;
    expect(chunk.entity_ids).toEqual(expect.arrayContaining(["TM-00000001-0001", "AP-00000001-0001"]));
    // A third run changes nothing for it.
    expect((await ingestVault(store, model, ws)).relinked).toEqual([]);
  });

  const team = (n: 1 | 2) => note({ title: `Team ${n}`, note_kind: "entity", status: "active", summary: "Runs things", entity_id: `TM-00000001-000${n}` }, `# Team ${n}`);
  const portal = (related: string[], body: string) =>
    note({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", entity_id: "AP-00000001-0001", ...(related.length > 0 ? { related_entity_ids: related } : {}) }, body);

  it("AC-013.15: an open proposal on a note link stays open when the note is ingested again", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/one.md", team(1));
    put(v, "org/two.md", team(2));
    put(v, "systems/portal.md", portal(["TM-00000001-0001"], "# Portal\n\nOld."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const n = (await noteByPath(store, "systems/portal.md"))!;
    const link = (await describesOf(store, n.id)).find((e) => e.to === "TM-00000001-0001")!;
    const change = await proposeEdgeChange(store, model, DEFAULT_GRAPH_SETTINGS, { id: link.id, values: { to: "TM-00000001-0002" }, created_by: "agent" });
    expect(change).toMatchObject({ queued: true, proposes: link.id });

    put(v, "systems/portal.md", portal(["TM-00000001-0001"], "# Portal\n\nNew."));
    expect(await ingestVault(store, model, ws)).toMatchObject({ updated: ["systems/portal.md"], edges_added: 0, edges_closed: 0 });
    expect(await store.graph.getEdge(change.edge_id!)).toMatchObject({ status: "proposed", valid_to: null });
    expect(await store.graph.getEdge(link.id)).toMatchObject({ status: null, valid_to: null });
    expect((await listReviewItems(store, DEFAULT_GRAPH_SETTINGS, { kind: "edge" })).map((i) => i.id)).toContain(`edge:${change.edge_id}`);
  });

  it("AC-072.12: an open retire or role proposal on a note link stays open when the note is ingested again", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/one.md", team(1));
    put(v, "org/two.md", team(2));
    put(v, "systems/portal.md", portal(["TM-00000001-0001", "TM-00000001-0002"], "# Portal\n\nOld."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const n = (await noteByPath(store, "systems/portal.md"))!;
    const links = await describesOf(store, n.id);
    const one = links.find((e) => e.to === "TM-00000001-0001")!;
    const two = links.find((e) => e.role === "primary")!;
    const retire = await proposeEdgeChange(store, model, DEFAULT_GRAPH_SETTINGS, { id: one.id, values: { retire: true }, created_by: "agent" });
    const role = await proposeEdgeChange(store, model, DEFAULT_GRAPH_SETTINGS, { id: two.id, values: { role: "supporting" }, created_by: "agent" });

    put(v, "systems/portal.md", portal(["TM-00000001-0001", "TM-00000001-0002"], "# Portal\n\nNew."));
    expect(await ingestVault(store, model, ws)).toMatchObject({ updated: ["systems/portal.md"], edges_added: 0, edges_closed: 0 });
    for (const p of [retire, role]) expect(await store.graph.getEdge(p.edge_id!)).toMatchObject({ status: "proposed", valid_to: null });
    for (const l of [one, two]) expect(await store.graph.getEdge(l.id)).toMatchObject({ status: null, valid_to: null });
    const queued = (await listReviewItems(store, DEFAULT_GRAPH_SETTINGS, { kind: "edge" })).map((i) => i.id);
    expect(queued).toEqual(expect.arrayContaining([`edge:${retire.edge_id}`, `edge:${role.edge_id}`]));
  });

  it("AC-013.16: a current link with no role stays current while the note lists its entity as related", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/one.md", team(1));
    put(v, "systems/portal.md", portal([], "# Portal"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const n = (await noteByPath(store, "systems/portal.md"))!;
    // A link made in the graph with no role; then the note lists the entity.
    const made = await proposeEdge(store, model, DEFAULT_GRAPH_SETTINGS, { type: "DESCRIBES", from: n.id, to: "TM-00000001-0001", by_person: true });
    expect(made).toMatchObject({ outcome: "add", queued: false });
    for (const body of ["# Portal\n\nOnce.", "# Portal\n\nTwice."]) {
      put(v, "systems/portal.md", portal(["TM-00000001-0001"], body));
      expect(await ingestVault(store, model, ws)).toMatchObject({ updated: ["systems/portal.md"], edges_added: 0, edges_closed: 0 });
    }
    expect((await describesOf(store, n.id)).filter((e) => e.to === "TM-00000001-0001")).toEqual([expect.objectContaining({ id: made.edge_id, valid_to: null })]);
  });

  it("AC-060.15, AC-013.15: a rejected note link stays rejected until a person lists it, which revives it with the front matter's role", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/one.md", team(1));
    put(v, "systems/portal.md", portal([], "# Portal"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const n = (await noteByPath(store, "systems/portal.md"))!;
    const proposed = await proposeEdge(store, model, DEFAULT_GRAPH_SETTINGS, { type: "DESCRIBES", from: n.id, to: "TM-00000001-0001", created_by: "agent", propose: true });
    await rejectEdge(store, proposed.edge_id!);

    // Ingest leaves the rejected link alone while the note does not declare it (D53).
    put(v, "systems/portal.md", portal([], "# Portal\n\nEdited."));
    expect(await ingestVault(store, model, ws)).toMatchObject({ edges_added: 0, edges_closed: 0 });
    expect(await store.graph.getEdge(proposed.edge_id!)).toMatchObject({ status: "rejected", valid_to: null });

    // A person lists the entity: the rejected link is current again, under its own ID.
    put(v, "systems/portal.md", portal(["TM-00000001-0001"], "# Portal\n\nEdited."));
    expect(await ingestVault(store, model, ws)).toMatchObject({ edges_added: 0, edges_closed: 0 });
    expect((await describesOf(store, n.id)).filter((e) => e.to === "TM-00000001-0001")).toEqual([{ id: proposed.edge_id, to: "TM-00000001-0001", role: "supporting", valid_to: null }]);
    expect(await store.graph.getEdge(proposed.edge_id!)).toMatchObject({ status: null });
  });

  it("AC-013.4: a link that waits as a new-link proposal becomes the current link when the note declares it, with no second edge", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/one.md", team(1));
    put(v, "systems/portal.md", portal([], "# Portal"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const n = (await noteByPath(store, "systems/portal.md"))!;
    const proposed = await proposeEdge(store, model, DEFAULT_GRAPH_SETTINGS, { type: "DESCRIBES", from: n.id, to: "TM-00000001-0001", created_by: "agent", propose: true });

    put(v, "systems/portal.md", portal(["TM-00000001-0001"], "# Portal\n\nLinked."));
    expect(await ingestVault(store, model, ws)).toMatchObject({ edges_added: 0, edges_closed: 0 });
    expect((await describesOf(store, n.id)).filter((e) => e.to === "TM-00000001-0001")).toEqual([{ id: proposed.edge_id, to: "TM-00000001-0001", role: "supporting", valid_to: null }]);
    expect(await store.graph.getEdge(proposed.edge_id!)).toMatchObject({ status: null });
    expect((await listReviewItems(store, DEFAULT_GRAPH_SETTINGS, { kind: "edge" })).map((i) => i.id)).not.toContain(`edge:${proposed.edge_id}`);
  });

  it("AC-013.5: a rename keeps the note's ID; a deletion archives it and removes it from search", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/digital.md", note({ title: "Digital team", note_kind: "entity", status: "active", summary: "Runs the apps", entity_id: "TM-00000001-0001" }, "# Digital team\n\nKeeps the harbourmaster dashboard alive."));
    put(v, "org/meeting.md", note({ title: "Weekly", note_kind: "meeting", status: "active", summary: "Weekly sync", related_entity_ids: ["TM-00000001-0001"] }, "# Weekly\n\nDiscussed the gangway sensors."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const first = await noteByPath(store, "org/digital.md");

    mkdirSync(join(v, "teams"));
    renameSync(join(v, "org/digital.md"), join(v, "teams/digital.md"));
    unlinkSync(join(v, "org/meeting.md"));
    const meeting = await noteByPath(store, "org/meeting.md");
    const report = await ingestVault(store, model, ws);
    expect(report.renamed).toEqual([{ from: "org/digital.md", to: "teams/digital.md" }]);
    expect((await noteByPath(store, "teams/digital.md"))!.id).toBe(first!.id);
    expect(report.archived).toEqual(["org/meeting.md"]);
    expect((await store.graph.getNode(meeting!.id))?.status).toBe("archived");
    expect((await describesOf(store, meeting!.id)).every((e) => e.valid_to !== null)).toBe(true);
    expect(await chunksOf(store, meeting!.id)).toEqual([]);
    const found = await search(store, { text: "gangway sensors" });
    expect([...found.nodes.map((h) => h.id), ...found.chunks.map((c) => c.node_id)]).not.toContain(meeting!.id);
    expect((await search(store, { text: "harbourmaster dashboard" })).chunks.map((c) => c.path)).toEqual(["teams/digital.md"]);
  });

  it("AC-021.1: a rewrite from the typed read keeps the one ignored mark", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/loose.md", note({ title: "Loose", note_kind: "note", status: "active", summary: "Unlinked note" }, "# Loose\n\nNo entity."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const noteId = (await noteByPath(store, "org/loose.md"))!.id;
    await store.graph.updateNode(noteId, { props: { ignored: true } });
    const typed = await store.graph.getTypedNode(noteId);
    expect(typed?.props.ignored).toBe(true);
    const before = await store.graph.getNode(noteId);
    expect(Object.keys(before!.props).filter((k) => k === "ignored")).toEqual(["ignored"]);

    unlinkSync(join(v, "org/loose.md"));
    const report = await ingestVault(store, model, ws);
    expect(report.archived).toEqual(["org/loose.md"]);
    const after = await store.graph.getNode(noteId);
    expect(after?.props.ignored).toBe(true);
    expect(after?.props).toEqual(before?.props);
    expect(Object.keys(after!.props).filter((k) => k === "ignored")).toEqual(["ignored"]);
  });

  it("AC-013.7: an in-place edit keeps an ignored note off the unlinked list", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/loose.md", note({ title: "Loose", note_kind: "note", status: "active", summary: "Unlinked note" }, "# Loose\n\nNo entity."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const noteId = (await noteByPath(store, "org/loose.md"))!.id;
    await store.graph.updateNode(noteId, { props: { ignored: true } });

    put(v, "org/loose.md", note({ title: "Loose", note_kind: "note", status: "active", summary: "Still unlinked" }, "# Loose\n\nEdited in place."));
    const report = await ingestVault(store, model, ws);
    expect(report.updated).toEqual(["org/loose.md"]);
    expect((await noteByPath(store, "org/loose.md"))!.id).toBe(noteId);
    const after = await store.graph.getNode(noteId);
    const noteColumns = new Set(["path", "content_hash", "note_kind", "front_matter"]);
    const marks = Object.fromEntries(Object.entries(after!.props).filter(([k]) => !noteColumns.has(k)));
    expect(marks).toEqual({ ignored: true });
    expect(Object.keys(after!.props).filter((k) => k === "ignored")).toEqual(["ignored"]);
    expect(report.unlinked).not.toContain("org/loose.md");
  });

  it("AC-021.4: a note tagged cai/vault-only counts as ignored in the unlinked list, the review queue and coverage", async () => {
    // covers: AC-021.4
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/private-log.md", note({ title: "Private log", note_kind: "note", status: "active", summary: "Kept in the vault", tags: ["log", "cai/vault-only"] }, "# Log\n\nPersonal lines."));
    put(v, "org/loose.md", note({ title: "Loose", note_kind: "note", status: "active", summary: "Unlinked note" }, "# Loose\n\nNo entity."));
    const { store, model } = await open(ws);
    const report = await ingestVault(store, model, ws);
    expect(report.unlinked).toEqual(["org/loose.md"]);
    const tagged = await noteByPath(store, "org/private-log.md");
    expect(tagged).toBeDefined();
    expect((await search(store, { text: "personal lines" })).chunks.map((c) => c.path)).toContain("org/private-log.md");
    const queue = await listReviewItems(store, DEFAULT_GRAPH_SETTINGS);
    expect(queue.filter((i) => i.kind === "unlinked_note").map((i) => i.target_id)).toEqual([(await noteByPath(store, "org/loose.md"))!.id]);
    expect(await folderCoverage(store, ws, "org")).toMatchObject({ in_scope: 2, ignored: 1, unresolved: 1 });

    put(v, "org/private-log.md", note({ title: "Private log", note_kind: "note", status: "active", summary: "Kept in the vault", tags: ["log"] }, "# Log\n\nPersonal lines."));
    expect((await ingestVault(store, model, ws)).unlinked).toEqual(["org/private-log.md"]);
  });

  it("AC-013.6: non-text files are listed as needs text; excluded folders are skipped", async () => {
    const ws = workspace("name: test\nexcluded_folders: [private]\n");
    const v = join(ws, "vault");
    put(v, "org/chart.png", "\x89PNG");
    put(v, "private/secret.md", "# Secret\n\nhidden");
    put(v, "org/plain.txt", "Just text");
    const { store, model } = await open(ws);
    const report = await ingestVault(store, model, ws);
    expect(report.needs_text).toEqual(["org/chart.png"]);
    expect(report.added).toEqual(["org/plain.txt"]);
    expect(await noteByPath(store, "private/secret.md")).toBeUndefined();
    expect((await noteByPath(store, "org/plain.txt"))?.title).toBe("plain");
  });

  it("AC-013.7: findings for bad front matter, unknown prefixes, duplicate and unknown IDs", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/a.md", note({ title: "A", note_kind: "entity", status: "active", summary: "A", entity_id: "TM-00000001-0001" }, "# A"));
    put(v, "org/b.md", note({ title: "B", note_kind: "entity", status: "active", summary: "B", entity_id: "TM-00000001-0001" }, "# B"));
    put(v, "org/c.md", note({ title: "C", note_kind: "entity", status: "weird", entity_id: "ZZ-00000001-0001" }, "# C"));
    put(v, "org/d.md", note({ title: "D", note_kind: "note", status: "active", summary: "D", related_entity_ids: ["TM-99999999-9999"] }, "# D"));
    put(v, "org/_org.md", note({ title: "Org", note_kind: "hub", status: "active", summary: "Hub" }, "# Org"));
    const { store, model } = await open(ws);
    const report = await ingestVault(store, model, ws);
    const rules = report.findings.map((f) => `${f.path} ${f.severity} ${f.rule}`).sort();
    expect(rules).toEqual([
      "org/b.md error entity-id.duplicate",
      "org/c.md error entity-id.prefix",
      "org/c.md error front-matter.missing",
      "org/c.md warning front-matter.status",
      "org/d.md warning related-entity.unknown",
    ]);
    const b = await noteByPath(store, "org/b.md");
    expect(await describesOf(store, b!.id)).toEqual([]);
    expect(report.unlinked.sort()).toEqual(["org/b.md", "org/c.md", "org/d.md"]);
  });

  it("AC-013.8: passages are searchable with their text_ref and follow their note's filters", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/digital.md", note({ title: "Digital team", note_kind: "note", status: "active", summary: "Team page" }, "# Digital team\n\n## Rota\n\nThe gangway rota changes weekly."));
    put(v, "systems/sensors.md", note({ title: "Sensors", note_kind: "note", status: "active", summary: "Sensor page" }, "# Sensors\n\nGangway sensors report every minute."));
    put(v, "systems/old.md", note({ title: "Old", note_kind: "note", status: "archived", summary: "Old page" }, "# Old\n\nGangway history."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const all = await search(store, { text: "gangway" });
    expect(all.chunks.map((c) => c.path).sort()).toEqual(["org/digital.md", "systems/sensors.md"]);
    const rota = all.chunks.find((c) => c.path === "org/digital.md")!;
    expect(rota).toMatchObject({ heading_path: ["Digital team", "Rota"], text_ref: "org/digital.md#L10-L12", title: "Digital team", matched_by: ["text"] });
    expect(rota.rank).toBeCloseTo(rota.fused_score * rota.priority);
    expect((await search(store, { text: "gangway", domain: "systems" })).chunks.map((c) => c.path)).toEqual(["systems/sensors.md"]);
  });

  it("AC-013.9: an embed function gives vectors to notes, entities and chunks, 16 chunks at a time", async () => {
    const ws = workspace();
    const sections = Array.from({ length: 20 }, (_, i) => `## Part ${i}\n\nText ${i}.`).join("\n\n");
    put(join(ws, "vault"), "systems/big.md", note({ title: "Big", note_kind: "entity", status: "active", summary: "Big app", entity_id: "AP-00000001-0001" }, `# Big\n\n${sections}`));
    const { store, model } = await open(ws);
    const batches: number[] = [];
    const embed = async (texts: string[]) => {
      batches.push(texts.length);
      return texts.map((t) => (t.includes("Part 7") ? [0, 1, 0, 0] : [1, 0, 0, 0]));
    };
    const report = await ingestVault(store, model, ws, { embed });
    expect(report.chunks).toBe(21);
    expect(Math.max(...batches)).toBeLessThanOrEqual(EMBED_BATCH);
    expect(await store.vectors.nearestNodes([1, 0, 0, 0], { k: 5 })).toHaveLength(2);
    const found = await search(store, { text: "zzzz" }, { embed: async () => [0, 1, 0, 0] });
    expect(found.chunks[0]).toMatchObject({ heading_path: ["Big", "Part 7"], matched_by: ["vector"] });
  });

  it("AC-013.9: summaries and chunks of several notes share full provider batches instead of a call per note", async () => {
    const ws = workspace();
    for (let i = 0; i < 10; i++) put(join(ws, "vault"), `org/n${i}.md`, note({ title: `N${i}`, note_kind: "note", status: "active", summary: `Note ${i}` }, `# N${i}\n\nText ${i}.`));
    const { store, model } = await open(ws);
    const batches: number[] = [];
    const embed = async (texts: string[]) => {
      batches.push(texts.length);
      return texts.map(() => [0.6, 0.8, 0, 0]);
    };
    const report = await ingestVault(store, model, ws, { embed });
    expect(report).toMatchObject({ embedded: true, chunks: 10 });
    // 10 summaries in one call, 10 chunks in one call (it was 20 calls, one per summary and per note's chunks).
    expect(batches).toEqual([10, 10]);
    expect(await store.vectors.nearestNodes([0.6, 0.8, 0, 0], { k: 20 })).toHaveLength(10);
    expect(await store.vectors.nearestChunks([0.6, 0.8, 0, 0], { k: 20 })).toHaveLength(10);
  });

  it("AC-013.11: a referenced vault outside the workspace, in its own Git repository or in none (A6)", async () => {
    for (const useGit of [true, false]) {
      const outside = tempDir("cai-outside-vault-");
      const ws = workspace(`name: test\nconnectors:\n  vault:\n    root: ${JSON.stringify(outside)}\n`);
      put(outside, "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "A" }, "# A\n\nfirst"));
      const g = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: outside, stdio: "pipe" });
      if (useGit) {
        g("init", "-q");
        g("add", "-A");
        g("commit", "-q", "-m", "c");
      }
      const { store, model } = await open(ws);
      const first = await ingestVault(store, model, ws);
      expect(first).toMatchObject({ mode: useGit ? "git" : "hash", added: ["org/a.md"] });
      expect((await noteByPath(store, "org/a.md"))?.domain).toBe("org");
      put(outside, "org/b.md", note({ title: "B", note_kind: "note", status: "active", summary: "B" }, "# B\n\nsecond"));
      if (useGit) {
        g("add", "-A");
        g("commit", "-q", "-m", "c2");
      }
      const second = await ingestVault(store, model, ws);
      expect(second).toMatchObject({ added: ["org/b.md"], updated: [] });
      expect((await noteByPath(store, "org/b.md"))?.domain).toBe("org");
      await store.close();
    }
  }, 30_000);

  it("AC-013.1: a folder domain is the configured vault root, for notes/ and when the note's entity says otherwise", async () => {
    const ws = workspace("name: test\nconnectors:\n  vault:\n    root: notes/\n");
    const notesRoot = join(ws, "notes");
    mkdirSync(notesRoot);
    put(notesRoot, "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "A" }, "# A\n\nfolder"));
    put(notesRoot, "journal/j.md", note({ title: "J", note_kind: "journal", status: "active", summary: "J" }, "# J\n\nloose"));
    put(notesRoot, "org/app.md", note({ title: "App", note_kind: "entity", status: "draft", summary: "Sells", entity_id: "AP-00000001-0001" }, "# App"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    expect((await noteByPath(store, "org/a.md"))?.domain).toBe("org");
    expect((await noteByPath(store, "journal/j.md"))?.domain).toBeNull();
    expect((await noteByPath(store, "org/app.md"))?.domain).toBe("systems");
    expect((await store.graph.getTypedNode("AP-00000001-0001"))?.status).toBe("active");
  });

  it("AC-013.1: a new entity is active, and a later note edit does not overwrite its graph status", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/team.md", note({ title: "Team", note_kind: "entity", status: "draft", summary: "Draft team", entity_id: "TM-00000001-0001" }, "# Team"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    expect((await noteByPath(store, "org/team.md"))?.status).toBe("draft");
    expect((await store.graph.getTypedNode("TM-00000001-0001"))?.status).toBe("active");

    await store.graph.updateNode("TM-00000001-0001", { status: "deprecated" });
    put(v, "org/team.md", note({ title: "Team renamed", note_kind: "entity", status: "archived", summary: "Note now says archived", entity_id: "TM-00000001-0001" }, "# Team renamed"));
    await ingestVault(store, model, ws);
    const entity = await store.graph.getTypedNode("TM-00000001-0001");
    expect(entity?.status).toBe("deprecated");
    expect(entity?.title).toBe("Team renamed");
    expect(entity?.summary).toBe("Note now says archived");
    expect((await noteByPath(store, "org/team.md"))?.status).toBe("archived");
  });

  it("AC-013.7: unknown front matter keys stay stored, and each unknown key is warned once", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(
      v,
      "org/a.md",
      note(
        {
          title: "A",
          note_kind: "note",
          status: "weird",
          summary: "A",
          tags: ["x"],
          template: { kind: "meeting" },
          confidence: 0.5,
          graph_table: "Team",
          classification_method: "manual",
          source_refs: ["http://example.invalid"],
          jira_key: "CAI-1",
          confluence: "page",
          owner: "Ada",
          custom_flag: true,
        },
        "# A",
      ),
    );
    const { store, model } = await open(ws);
    const report = await ingestVault(store, model, ws);
    expect(report.findings.filter((f) => f.rule === "front-matter.status")).toEqual([
      expect.objectContaining({ path: "org/a.md", severity: "warning", message: expect.stringContaining("weird") }),
    ]);
    expect(report.findings.filter((f) => f.rule === "front-matter.unknown").map((f) => f.message).sort()).toEqual([
      'Unknown front matter key "custom_flag".',
      'Unknown front matter key "owner".',
    ]);
    expect(report.findings.filter((f) => f.rule !== "front-matter.status" && f.rule !== "front-matter.unknown")).toEqual([]);
    const stored = (await noteByPath(store, "org/a.md"))?.props.front_matter as Record<string, unknown>;
    expect(stored).toMatchObject({ owner: "Ada", custom_flag: true, confidence: 0.5, status: "weird", graph_table: "Team", jira_key: "CAI-1" });
  });

  it("AC-013.5: a full check archives note nodes missing from the vault and drops their chunks", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/keep.md", note({ title: "Keep", note_kind: "entity", status: "active", summary: "Stays", entity_id: "TM-00000001-0001" }, "# Keep\n\nHarbour light."));
    put(v, "org/gone.md", note({ title: "Gone", note_kind: "meeting", status: "active", summary: "Leaves", related_entity_ids: ["TM-00000001-0001"] }, "# Gone\n\nHidden ramp sensor."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const gone = await noteByPath(store, "org/gone.md");
    expect(await chunksOf(store, gone!.id)).not.toEqual([]);
    expect(await describesOf(store, gone!.id)).toEqual([expect.objectContaining({ to: "TM-00000001-0001", role: "supporting", valid_to: null })]);
    unlinkSync(join(v, "org", "gone.md"));
    const report = await ingestVault(store, model, ws, { check: { full: true } });
    expect(report.full).toBe(true);
    expect(report.archived).toEqual(["org/gone.md"]);
    expect((await store.graph.getNode(gone!.id))?.status).toBe("archived");
    expect((await describesOf(store, gone!.id)).every((e) => e.valid_to !== null)).toBe(true);
    expect(await chunksOf(store, gone!.id)).toEqual([]);
    expect((await noteByPath(store, "org/keep.md"))?.status).toBe("active");
    const found = await search(store, { text: "hidden ramp" });
    expect([...found.nodes.map((h) => h.id), ...found.chunks.map((c) => c.node_id)]).not.toContain(gone!.id);
  });

  it("AC-013.5: changing excluded_folders archives notes that a full check no longer lists", async () => {
    const ws = workspace("name: test\n");
    const v = join(ws, "vault");
    put(v, "org/keep.md", note({ title: "Keep", note_kind: "note", status: "active", summary: "Stays" }, "# Keep\n\nHarbour light."));
    put(v, "secret/gone.md", note({ title: "Gone", note_kind: "note", status: "active", summary: "Leaves" }, "# Gone\n\nHidden ramp."));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const gone = await noteByPath(store, "secret/gone.md");
    writeFileSync(join(ws, "workspace.yaml"), "name: test\nexcluded_folders: [secret]\n");
    const report = await ingestVault(store, model, ws);
    expect(report.full).toBe(true);
    expect(report.archived).toEqual(["secret/gone.md"]);
    expect((await store.graph.getNode(gone!.id))?.status).toBe("archived");
    expect(await chunksOf(store, gone!.id)).toEqual([]);
    expect((await noteByPath(store, "org/keep.md"))?.status).toBe("active");
    expect((await ingestVault(store, model, ws)).archived).toEqual([]);
  });

  it("AC-013.5: a listed change that cannot be read is not checked off, and a vanished file is deleted next time", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    const file = join(v, "org", "a.md");
    put(v, "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "A" }, "# A\n\nfirst wording"));
    put(v, "org/b.md", note({ title: "B", note_kind: "note", status: "active", summary: "B" }, "# B\n\nbeta"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const scan = readFileSync(join(ws, ".state", "cache", "vault-scan.json"), "utf8");
    const a = await noteByPath(store, "org/a.md");
    put(v, "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "A" }, "# A\n\nsecond wording"));
    put(v, "org/b.md", note({ title: "B", note_kind: "note", status: "active", summary: "B" }, "# B\n\nbeta revised"));
    const failed = await ingestVault(store, model, ws, {
      readNote: async (abs) => {
        if (abs.endsWith("a.md")) {
          unlinkSync(file);
          throw new Error("ENOENT: file vanished");
        }
        return readFileSync(abs, "utf8");
      },
    });
    expect(failed.updated).toEqual(["org/b.md"]);
    expect(failed.archived).toEqual([]);
    expect(failed.findings.map((f) => f.rule)).toEqual(["file.unreadable"]);
    expect(readFileSync(join(ws, ".state", "cache", "vault-scan.json"), "utf8")).toBe(scan);
    expect((await chunksOf(store, a!.id))[0]?.terms).not.toContain("second");
    expect((await chunksOf(store, (await noteByPath(store, "org/b.md"))!.id))[0]?.terms).toContain("revised");
    const next = await ingestVault(store, model, ws);
    expect(next.archived).toEqual(["org/a.md"]);
    expect((await store.graph.getNode(a!.id))?.status).toBe("archived");
    expect(await chunksOf(store, a!.id)).toEqual([]);
  });

  it("AC-013.5: an unreadable file that is still there is ingested on the next check", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "A" }, "# A\n\nfirst wording"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const scan = readFileSync(join(ws, ".state", "cache", "vault-scan.json"), "utf8");
    put(v, "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "A" }, "# A\n\nthird wording"));
    const failed = await ingestVault(store, model, ws, {
      readNote: async () => {
        throw new Error("EACCES: permission denied");
      },
    });
    expect(failed.updated).toEqual([]);
    expect(failed.findings.map((f) => f.rule)).toEqual(["file.unreadable"]);
    expect(readFileSync(join(ws, ".state", "cache", "vault-scan.json"), "utf8")).toBe(scan);
    const ok = await ingestVault(store, model, ws);
    expect(ok.updated).toEqual(["org/a.md"]);
    expect((await chunksOf(store, (await noteByPath(store, "org/a.md"))!.id))[0]?.terms).toContain("third");
    expect((await ingestVault(store, model, ws)).updated).toEqual([]);
  });

  it("AC-013.5: a listed change that cannot be written leaves the cursor unmoved", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "A" }, "# A\n\nalpha"));
    put(v, "org/b.md", note({ title: "B", note_kind: "note", status: "active", summary: "B" }, "# B\n\nbeta"));
    const { store, model } = await open(ws);
    const orig = store.graph.writeNode.bind(store.graph);
    store.graph.writeNode = async (input) => {
      if (input.note?.path === "org/b.md") throw new Error("disk full");
      return orig(input);
    };
    await expect(ingestVault(store, model, ws)).rejects.toThrow(/disk full/);
    expect(await noteByPath(store, "org/a.md")).toBeDefined();
    expect(await noteByPath(store, "org/b.md")).toBeUndefined();
    store.graph.writeNode = orig;
    const second = await ingestVault(store, model, ws);
    expect(second.updated).toEqual(["org/a.md"]);
    expect(second.added).toEqual(["org/b.md"]);
    expect((await noteByPath(store, "org/b.md"))?.title).toBe("B");
  });
});

describe("FEAT-013 in caid", () => {
  function call(caid: Caid, method: string, path: string, body?: string): Promise<{ status: number; body: any }> {
    const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
    return new Promise((ok, fail) => {
      const req = request(
        { host: "127.0.0.1", port: caid.port, method, path, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } },
        (res) => {
          const parts: Buffer[] = [];
          res.on("data", (c: Buffer) => parts.push(c));
          res.on("end", () => ok({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(parts).toString("utf8")) }));
        },
      );
      req.on("error", fail);
      req.end(body);
    });
  }

  it("AC-013.10: caid catches up on start, POST /ingest/run ingests on request, and a bad body is refused", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "Alpha" }, "# A\n\nquayside crane"));
    const caid = await startCaid(ws, { port: 0, store: OPTS, dailyBackups: false, dailyPriority: false });
    running.push(caid);
    await caid.ingesting();
    const last = await call(caid, "GET", "/ingest/run");
    expect(last.body.ingest.report.added).toEqual(["org/a.md"]);
    expect((await call(caid, "POST", "/search", JSON.stringify({ text: "quayside crane" }))).body.chunks[0].path).toBe("org/a.md");

    put(v, "org/b.md", note({ title: "B", note_kind: "note", status: "active", summary: "Beta" }, "# B\n\nnew"));
    const r = await call(caid, "POST", "/ingest/run");
    expect(r.status).toBe(200);
    expect(r.body.ingest.added).toEqual(["org/b.md"]);
    expect((await call(caid, "POST", "/ingest/run", JSON.stringify({ full: true }))).body.ingest.updated).toHaveLength(2);
    expect(await call(caid, "POST", "/ingest/run", JSON.stringify({ everything: true }))).toMatchObject({ status: 400, body: { error: { code: "bad-param" } } });
  });
});

describe("FEAT-019 embedding in caid", () => {
  function call(caid: Caid, method: string, path: string, body?: string): Promise<{ status: number; body: any }> {
    const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
    return new Promise((ok, fail) => {
      const req = request(
        { host: "127.0.0.1", port: caid.port, method, path, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } },
        (res) => {
          const parts: Buffer[] = [];
          res.on("data", (c: Buffer) => parts.push(c));
          res.on("end", () => ok({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(parts).toString("utf8")) }));
        },
      );
      req.on("error", fail);
      req.end(body);
    });
  }
  const closedPort = () =>
    new Promise<number>((ok) => {
      const s = createNetServer().listen(0, "127.0.0.1", () => {
        const port = (s.address() as { port: number }).port;
        s.close(() => ok(port));
      });
    });

  it("AC-019.6: with the runtime up, notes, entities and chunks get vectors and search matches by vector", async () => {
    const runtime = await startFakeRuntime({ dimensions: DIM });
    try {
      const ws = workspace(`name: test\nports:\n  embedding: ${runtime.port}\nembedding:\n  dimensions: ${DIM}\n`);
      put(join(ws, "vault"), "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "Alpha" }, "# A\n\nquayside crane"));
      const caid = await startCaid(ws, { port: 0, store: OPTS, dailyBackups: false, dailyPriority: false });
      running.push(caid);
      const report = await caid.ingesting();
      expect(report).toMatchObject({ embedded: true, added: ["org/a.md"] });
      expect(runtime.requests.length).toBeGreaterThan(0);
      const found = await call(caid, "POST", "/search", JSON.stringify({ text: "quayside crane" }));
      expect(found.body.chunks[0]).toMatchObject({ path: "org/a.md" });
      expect(found.body.chunks[0].matched_by).toContain("vector");
    } finally {
      await runtime.close();
    }
  });

  it("AC-019.7: with the runtime down, caid starts, ingestion warns once and search and remember use full text", async () => {
    const port = await closedPort();
    const ws = workspace(`name: test\nports:\n  embedding: ${port}\n`);
    put(join(ws, "vault"), "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "Alpha" }, "# A\n\nquayside crane"));
    put(join(ws, "vault"), "org/b.md", note({ title: "B", note_kind: "note", status: "active", summary: "Beta" }, "# B\n\nharbour pilot"));
    const caid = await startCaid(ws, { port: 0, store: OPTS, dailyBackups: false, dailyPriority: false });
    running.push(caid);
    const report = await caid.ingesting();
    expect(report?.embedded).toBe(false);
    expect(report?.added).toHaveLength(2);
    const warnings = report!.findings.filter((f) => f.rule === "embedding.unavailable");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ severity: "warning", message: expect.stringContaining(`127.0.0.1:${port}`) });
    const found = await call(caid, "POST", "/search", JSON.stringify({ text: "quayside crane" }));
    expect(found.status).toBe(200);
    expect(found.body.chunks[0]).toMatchObject({ path: "org/a.md", matched_by: ["text"] });
    expect((await call(caid, "POST", "/working", JSON.stringify({ title: "Crane maintenance window" }))).body).toMatchObject({ outcome: "created" });
  });

  it("AC-019.2: caid refuses a hosted embedding provider; embedding.provider: none makes no calls", async () => {
    const hosted = workspace("name: test\nembedding:\n  provider: openai\n");
    await expect(startCaid(hosted, { port: 0, store: OPTS })).rejects.toMatchObject({ step: "workspace", message: expect.stringMatching(/embedding\.provider/) });

    const runtime = await startFakeRuntime({ dimensions: DIM });
    try {
      const ws = workspace(`name: test\nports:\n  embedding: ${runtime.port}\nembedding:\n  provider: none\n  dimensions: ${DIM}\n`);
      put(join(ws, "vault"), "org/a.md", note({ title: "A", note_kind: "note", status: "active", summary: "Alpha" }, "# A\n\nquayside crane"));
      const caid = await startCaid(ws, { port: 0, store: OPTS, dailyBackups: false, dailyPriority: false });
      running.push(caid);
      expect(await caid.ingesting()).toMatchObject({ embedded: false, findings: [] });
      expect(runtime.requests).toEqual([]);
    } finally {
      await runtime.close();
    }
  });

  it("recomputes stored priority after a successful ingest, and not when the run fails before the cursor is saved", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    const text = (body: string) => note({ title: "Portal", note_kind: "entity", status: "active", summary: "Sells", entity_id: "AP-00000001-0001" }, body);
    put(v, "systems/portal.md", text("# Portal\n\nOld."));
    const { store, model } = await open(ws);
    const check = { mode: "hash" as const };
    vi.mocked(recomputePriorities).mockClear();

    await ingestVault(store, model, ws, { check });
    expect(recomputePriorities).toHaveBeenCalledTimes(1);
    // Only the nodes the run wrote: the note and the entity it defines. caid recomputes every node daily.
    const noteId = (await store.graph.readQuery("MATCH (n:Note) RETURN n.id AS id"))[0]!.id as string;
    expect(recomputePriorities).toHaveBeenCalledWith(store, { ids: ["AP-00000001-0001", noteId].sort() });

    const cursorPath = join(ws, ".state", "cache", "vault-scan.json");
    const cursor = readFileSync(cursorPath, "utf8");
    put(v, "systems/portal.md", text("# Portal\n\nNew."));
    vi.mocked(recomputePriorities).mockClear();
    const readQuery = vi.spyOn(store.graph, "readQuery").mockRejectedValue(new Error("store down"));
    try {
      await expect(ingestVault(store, model, ws, { check })).rejects.toThrow(/store down/);
    } finally {
      readQuery.mockRestore();
    }
    expect(recomputePriorities).not.toHaveBeenCalled();
    expect(readFileSync(cursorPath, "utf8")).toBe(cursor);

    vi.mocked(recomputePriorities).mockClear();
    const again = await ingestVault(store, model, ws, { check });
    expect(again.updated).toEqual(["systems/portal.md"]);
    expect(recomputePriorities).toHaveBeenCalledTimes(1);
    // The entity's title and summary did not change, so only the note was written.
    expect(recomputePriorities).toHaveBeenCalledWith(store, { ids: [noteId] });

    // A run that changed nothing writes nothing and recomputes nothing.
    vi.mocked(recomputePriorities).mockClear();
    await ingestVault(store, model, ws, { check });
    expect(recomputePriorities).not.toHaveBeenCalled();
  });
});
