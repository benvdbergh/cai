import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadModel } from "../model/load.ts";
import { openStore, type OpenOptions, planSchema, type Store, StoreError } from "./index.ts";

const FIXTURES = join(process.cwd(), "tests/fixtures");
const fixtureWorkspaces = readdirSync(FIXTURES, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "benchmark" && existsSync(join(FIXTURES, d.name, "workspace.yaml")))
  .map((d) => d.name)
  .sort();

const DIM = 4;
const OPTS: OpenOptions = { dimensions: DIM, bufferPoolBytes: 64 * 1024 * 1024 };

const temps: string[] = [];
const open: Store[] = [];
afterEach(async () => {
  for (const s of open.splice(0)) await s.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-store-"));
  temps.push(dir);
  return dir;
}

function workspace(files: Partial<Record<"domains" | "types" | "relations", string>>): string {
  const dir = tempDir();
  mkdirSync(join(dir, "model"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, "model", `${name}.yaml`), text);
  return dir;
}

async function openTracked(dir: string, model = loadModel(dir), options: OpenOptions = OPTS): Promise<Store> {
  const store = await openStore(dir, model, options);
  open.push(store);
  return store;
}

const DOMAINS = `
- id: org
  root: vault/org
- id: systems
  root: vault/systems
`;
const TYPES = `
- name: Team
  prefix: TM
  domain: org
  label: Team
  properties:
    headcount: { type: integer }
- name: App
  prefix: AP
  domain: systems
  label: Application
  properties:
    vendor: { type: string }
    cost: { type: number }
    cloud: { type: boolean }
    launched: { type: string, format: date }
    reviewed_at: { type: string, format: date-time }
    tags: { type: array, items: { type: string } }
    ratings: { type: array, items: { type: integer } }
    contract: { type: object }
`;
const RELATIONS = `
- type: OWNED_BY
  from: [App]
  to: [Team]
  cardinality: one
  vocabulary: assignment
`;

const vec = (...xs: number[]) => [...xs, ...Array(DIM - xs.length).fill(0)];

describe("storage adapters and generated tables (FEAT-003)", () => {
  for (const name of fixtureWorkspaces) {
    it(`AC-003.1: ${name} gets every table and index`, async () => {
      // Copy only the model: the store writes .state/ into the workspace.
      const dir = tempDir();
      const model = loadModel(join(FIXTURES, name));
      expect(model.valid).toBe(true);
      const store = await openTracked(dir, model);
      const { node, rel } = await store.graph.tables();
      for (const t of model.types) expect(node).toContain(t.name);
      for (const t of ["Note", "Source", "Node", "Chunk", "CaiSchema"]) expect(node).toContain(t);
      for (const r of model.relations) expect(rel).toContain(r.type);
      for (const r of ["DESCRIBES", "HAS_SOURCE", "Edge"]) expect(rel).toContain(r);
      expect(await store.graph.indexes()).toEqual(expect.arrayContaining(["chunk_embedding", "node_embedding", "node_text"]));
    });
  }

  it("AC-003.2: each property's JSON Schema type becomes a column of the mapped type", () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const plan = planSchema(loadModel(dir), DIM);
    const cols = Object.fromEntries(plan.propertyColumns.get("App")!.map((c) => [c.name, c.type]));
    expect(cols).toEqual({
      vendor: "STRING",
      cost: "DOUBLE",
      cloud: "BOOLEAN",
      launched: "DATE",
      reviewed_at: "TIMESTAMP",
      tags: "STRING[]",
      ratings: "INT64[]",
      contract: "STRING",
    });
    expect(plan.propertyColumns.get("App")!.find((c) => c.name === "contract")?.json).toBe(true);
    expect(plan.statements.find((s) => s.startsWith("CREATE NODE TABLE `App`"))).toContain("`launched` DATE");
  });

  it("AC-003.11: a property that changes from a plain string to JSON text changes the schema fingerprint", () => {
    const plain = planSchema(loadModel(workspace({ domains: DOMAINS, types: TYPES.replace("contract: { type: object }", "contract: { type: string }"), relations: RELATIONS })), DIM);
    const json = planSchema(loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS })), DIM);
    expect(plain.statements).toEqual(json.statements);
    expect(plain.fingerprint).not.toBe(json.fingerprint);
  });

  it("AC-003.3: typed row and generic projection hold the same values", async () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const store = await openTracked(dir);
    const props = {
      vendor: "Acme",
      cost: 12.5,
      cloud: true,
      launched: "2024-03-01",
      reviewed_at: "2026-11-01T10:00:00.000Z",
      tags: ["crm"],
      ratings: [4, 5],
      contract: { term: 3 },
    };
    await store.graph.writeNode({
      id: "AP-00000001-0001",
      kind: "entity",
      layer: "core",
      type: "App",
      title: "Sales app",
      aliases: ["CRM"],
      evidence: ["vault/systems/sales-app.md"],
      created_at: "2026-11-20T08:00:00.000Z",
      props,
    });
    const generic = await store.graph.getNode("AP-00000001-0001");
    const typed = await store.graph.getTypedNode("AP-00000001-0001");
    expect(generic).toBeDefined();
    const { props: gp, ...gCommon } = generic!;
    const { props: tp, ...tCommon } = typed!;
    expect(tCommon).toEqual(gCommon);
    expect(gCommon).toMatchObject({ type: "App", type_label: "Application", domain: "systems", aliases: ["CRM"], created_at: "2026-11-20T08:00:00.000Z" });
    expect(gp).toEqual(props);
    expect(tp).toEqual(props);
  });

  it("AC-003.4: if the generic projection fails, the typed row is not kept either", async () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const store = await openTracked(dir);
    // A working node takes the ID first, so the generic write of the core entity fails on its primary key.
    await store.graph.writeNode({ id: "TM-00000001-0001", kind: "entity", layer: "working", title: "Squad idea" });
    await expect(store.graph.writeNode({ id: "TM-00000001-0001", kind: "entity", layer: "core", type: "Team", title: "Platform team" })).rejects.toThrow();
    expect(await store.graph.getTypedNode("TM-00000001-0001")).toBeUndefined();
    expect((await store.graph.getNode("TM-00000001-0001"))?.layer).toBe("working");
    // The store still works after the rollback.
    await store.graph.writeNode({ id: "TM-00000001-0002", kind: "entity", layer: "core", type: "Team", title: "Data team" });
    expect(await store.graph.getTypedNode("TM-00000001-0002")).toBeDefined();
  });

  it("AC-003.5: an edge is in its relationship table and in the generic Edge table", async () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const store = await openTracked(dir);
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app" });
    await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
    await store.graph.writeEdge({ id: "EDG-1", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core", confidence: 0.9, evidence: ["vault/x.md"] });
    const generic = await store.graph.getEdge("EDG-1");
    const typed = await store.graph.getTypedEdge("EDG-1");
    expect(generic).toMatchObject({ type: "OWNED_BY", from: "AP-1", to: "TM-1", confidence: 0.9 });
    expect(generic!.recorded_at).not.toBeNull();
    expect(generic!.valid_from).toBe(generic!.recorded_at);
    const { props: _g, ...g } = generic!;
    const { props: _t, ...t } = typed!;
    expect(t).toEqual(g);
  });

  it("AC-003.5: DESCRIBES keeps its role in both rows", async () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const store = await openTracked(dir);
    await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
    await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "Sales team", domain: "org", note: { path: "org/sales.md", note_kind: "hub" } });
    await store.graph.writeEdge({ id: "EDG-2", type: "DESCRIBES", from: "NOTE-1", to: "TM-1", layer: "core", props: { role: "primary" } });
    expect((await store.graph.getEdge("EDG-2"))?.props).toEqual({ role: "primary" });
    expect((await store.graph.getTypedEdge("EDG-2"))?.props).toEqual({ role: "primary" });
    expect((await store.graph.getTypedNode("NOTE-1"))?.props).toMatchObject({ path: "org/sales.md", note_kind: "hub" });
  });

  describe("AC-003.6: writes the model does not allow are refused", () => {
    it("refuses a node of an undeclared type", async () => {
      const store = await openTracked(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
      await expect(store.graph.writeNode({ id: "X-1", kind: "entity", layer: "core", type: "Server", title: "Box" })).rejects.toMatchObject({ code: "unknown-type" });
      expect(await store.graph.getNode("X-1")).toBeUndefined();
    });
    it("refuses an edge whose endpoints the catalog does not allow", async () => {
      const store = await openTracked(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
      await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app" });
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
      await expect(store.graph.writeEdge({ id: "EDG-1", type: "OWNED_BY", from: "TM-1", to: "AP-1", layer: "core" })).rejects.toMatchObject({
        code: "endpoint-not-allowed",
      });
      expect(await store.graph.getEdge("EDG-1")).toBeUndefined();
    });
  });

  it("AC-003.7: a working node and edge live in the generic tables only", async () => {
    const store = await openTracked(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
    await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", type: "preference", title: "Prefers short answers" });
    await store.graph.writeNode({ id: "MEM-2", kind: "entity", layer: "working", title: "Ask about budget" });
    await store.graph.writeEdge({ id: "EDG-3", type: "RELATED_TO", from: "MEM-1", to: "MEM-2", layer: "working" });
    expect((await store.graph.getNode("MEM-1"))?.layer).toBe("working");
    expect(await store.graph.getTypedNode("MEM-1")).toBeUndefined();
    expect((await store.graph.getEdge("EDG-3"))?.type).toBe("RELATED_TO");
    expect(await store.graph.getTypedEdge("EDG-3")).toBeUndefined();
  });

  it("AC-003.8: vector search filters by domain and orders by distance", async () => {
    const store = await openTracked(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
    await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A", embedding: vec(1, 0) });
    await store.graph.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "B", embedding: vec(0.6, 0.4) });
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "C", embedding: vec(0.99, 0.01) });
    await store.graph.writeNode({ id: "TM-3", kind: "entity", layer: "core", type: "Team", title: "D", embedding: vec(0.9, 0.1) });
    const all = await store.vectors.nearestNodes(vec(1, 0), { k: 4 });
    expect(all.map((n) => n.id)).toEqual(["TM-1", "AP-1", "TM-3", "TM-2"]);
    const org = await store.vectors.nearestNodes(vec(1, 0), { k: 4, domain: "org" });
    expect(org.map((n) => n.id)).toEqual(["TM-1", "TM-3", "TM-2"]);
    expect(org.map((n) => n.distance)).toEqual([...org.map((n) => n.distance)].sort((a, b) => a - b));
  });

  it("replaceNode keeps a node's embedding when none is given, and replaces it when one is", async () => {
    const store = await openTracked(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
    await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A", embedding: vec(1, 0) });
    await store.graph.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "B", embedding: vec(0, 1) });
    await store.graph.replaceNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A renamed" });
    expect((await store.vectors.nearestNodes(vec(1, 0), { k: 1 }))[0]).toMatchObject({ id: "TM-1" });
    expect((await store.graph.getNode("TM-1"))!.title).toBe("A renamed");
    await store.graph.replaceNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A renamed", embedding: vec(0, 1) });
    expect((await store.vectors.nearestNodes(vec(1, 0), { k: 2 })).map((n) => n.id).sort()).toEqual(["TM-1", "TM-2"]);
    expect((await store.vectors.nearestNodes(vec(0, 1), { k: 1 }))[0]!.distance).toBeCloseTo(0);
  });

  it("nearest chunks come back closest first", async () => {
    const store = await openTracked(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
    await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "N", note: { path: "a.md" } });
    await store.graph.writeChunk({ id: "C-1", node_id: "NOTE-1", heading_path: ["A"], text_ref: "a.md:1-5", embedding: vec(0, 1) });
    await store.graph.writeChunk({ id: "C-2", node_id: "NOTE-1", heading_path: ["B"], text_ref: "a.md:6-9", embedding: vec(1, 0) });
    expect((await store.vectors.nearestChunks(vec(1, 0), { k: 2 })).map((c) => c.id)).toEqual(["C-2", "C-1"]);
  });

  it("writeChunks writes rows with and without vectors in one call, a whole-number vector included", async () => {
    const store = await openTracked(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
    await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "N", note: { path: "a.md" } });
    await store.graph.writeChunks([
      { id: "C-1", node_id: "NOTE-1", heading_path: ["A"], text_ref: "a.md#L1-L5", terms: "ferry crossing", entity_ids: ["TM-1"], entity_types: ["Team"], domains: ["org"] },
      { id: "C-2", node_id: "NOTE-1", heading_path: [], text_ref: "a.md#L6-L9", embedding: vec(0.6, 0.8) },
      { id: "C-3", node_id: "NOTE-1", heading_path: ["B", "C"], text_ref: "a.md#L10-L12", embedding: vec(1, 0) },
      { id: "C-4", node_id: "NOTE-1", heading_path: ["D"], text_ref: "a.md#L13-L14", embedding: vec(0.25, 0.5) },
    ]);
    const chunks = (await store.graph.getChunks(["C-1", "C-2", "C-3", "C-4"])).sort((a, b) => a.id.localeCompare(b.id));
    expect(chunks).toEqual([
      { id: "C-1", node_id: "NOTE-1", heading_path: ["A"], text_ref: "a.md#L1-L5", entity_ids: ["TM-1"], entity_types: ["Team"], domains: ["org"] },
      { id: "C-2", node_id: "NOTE-1", heading_path: [], text_ref: "a.md#L6-L9", entity_ids: [], entity_types: [], domains: [] },
      { id: "C-3", node_id: "NOTE-1", heading_path: ["B", "C"], text_ref: "a.md#L10-L12", entity_ids: [], entity_types: [], domains: [] },
      { id: "C-4", node_id: "NOTE-1", heading_path: ["D"], text_ref: "a.md#L13-L14", entity_ids: [], entity_types: [], domains: [] },
    ]);
    expect((await store.vectors.nearestChunks(vec(1, 0), { k: 3 })).map((c) => c.id)).toEqual(["C-3", "C-2", "C-4"]);
    expect((await store.vectors.textChunks("crossing", { k: 5 })).map((c) => c.id)).toEqual(["C-1"]);
    await expect(store.graph.writeChunks([{ id: "C-5", node_id: "NOTE-1", heading_path: [], text_ref: "x", embedding: [1, 2] }])).rejects.toMatchObject({ code: "bad-input" });
    expect(await store.graph.getChunks(["C-5"])).toEqual([]);
  });

  it("countUses and setPriorities change the typed and the generic row in one batch; unknown IDs are skipped", async () => {
    const store = await openTracked(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));
    await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Ferry operations", use_count: 2 });
    await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "A rumour" });
    const counted = await store.graph.countUses([
      { id: "TM-1", count: 1, last_seen: "2026-11-20T00:00:00.000Z" },
      { id: "TM-1", count: 2, last_seen: "2026-11-21T00:00:00.000Z" },
      { id: "MEM-1", count: 1, last_seen: "2026-11-21T00:00:00.000Z" },
      { id: "NOPE", count: 1, last_seen: "2026-11-21T00:00:00.000Z" },
    ]);
    expect(counted.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "MEM-1", layer: "working", last_seen: "2026-11-21T00:00:00.000Z", last_modified: null, use_count: 1, priority: null },
      { id: "TM-1", layer: "core", last_seen: "2026-11-21T00:00:00.000Z", last_modified: null, use_count: 5, priority: null },
    ]);
    await store.graph.setPriorities([
      { id: "TM-1", priority: 1 },
      { id: "MEM-1", priority: 0.35 },
      { id: "NOPE", priority: 0.5 },
    ]);
    expect(await store.graph.getNode("TM-1")).toMatchObject({ use_count: 5, priority: 1, last_seen: "2026-11-21T00:00:00.000Z" });
    expect(await store.graph.getTypedNode("TM-1")).toMatchObject({ use_count: 5, priority: 1, last_seen: "2026-11-21T00:00:00.000Z" });
    expect((await store.graph.getNode("MEM-1"))!.priority).toBeCloseTo(0.35);
    expect((await store.graph.priorityInputs(["TM-1"]))[0]).toMatchObject({ id: "TM-1", use_count: 5, priority: 1 });
    expect((await store.graph.priorityInputs()).map((n) => n.id)).toEqual(["MEM-1", "TM-1"]);
  });

  it.each([
    ["a type named Node", `- name: Node\n  prefix: ND\n  domain: org\n  label: Node\n`, ""],
    ["a relation named DESCRIBES", `- name: Team\n  prefix: TM\n  domain: org\n  label: Team\n`, `- type: DESCRIBES\n  from: [Team]\n  to: [Team]\n  cardinality: many\n  vocabulary: association\n`],
  ])("AC-003.9: refuses %s", async (_what, types, relations) => {
    const dir = workspace({ domains: DOMAINS, types, relations });
    const model = loadModel(dir);
    expect(model.valid).toBe(true);
    const err = await openStore(dir, model, OPTS).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StoreError);
    expect(err).toMatchObject({ code: "schema-clash" });
    expect((err as Error).message).toMatch(/Node|DESCRIBES/);
  });

  it("AC-003.10: a second store on the same workspace is refused and the first keeps working", async () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const first = await openTracked(dir);
    await expect(openStore(dir, loadModel(dir), OPTS)).rejects.toMatchObject({ code: "locked" });
    await first.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
    expect(await first.graph.getNode("TM-1")).toBeDefined();
  });

  it("AC-010.13: atomic: a graph operation's writes commit together or not at all, and nested calls join it", async () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const store = await openTracked(dir);
    const g = store.graph;
    await expect(
      g.atomic(async () => {
        await g.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
        await g.atomic(() => g.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "Data team" }));
        expect(await g.getNode("TM-1")).toBeDefined(); // reads see the transaction's own writes
        throw new Error("fails half-way");
      }),
    ).rejects.toThrow("fails half-way");
    expect(await g.getNodes(["TM-1", "TM-2"])).toEqual([]);
    expect(await g.getTypedNode("TM-1")).toBeUndefined();
    // Writes from outside wait for the operation; reads from outside see it whole or not at all
    // (they run on a read connection and see the last commit). A committed one keeps every write.
    const op = g.atomic(async () => {
      await g.writeNode({ id: "TM-3", kind: "entity", layer: "core", type: "Team", title: "Ops team" });
      await new Promise((r) => setTimeout(r, 20));
      await g.updateNode("TM-3", { aliases: ["Ops"] });
    });
    await new Promise((r) => setTimeout(r, 5));
    const outside = await g.getNode("TM-3");
    if (outside !== undefined) expect(outside).toMatchObject({ aliases: ["Ops"] });
    const write = g.writeNode({ id: "TM-4", kind: "entity", layer: "core", type: "Team", title: "Late team" });
    await op;
    await write;
    expect(await g.getNode("TM-3")).toMatchObject({ aliases: ["Ops"] });
    expect(await g.getNode("TM-4")).toBeDefined();
  });

  it("an unreadable lock file is held while it is young, and taken over once it is old", async () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    mkdirSync(join(dir, ".state"), { recursive: true });
    const lock = join(dir, ".state", "db.lock");
    writeFileSync(lock, "");
    await expect(openStore(dir, loadModel(dir), OPTS)).rejects.toMatchObject({ code: "locked" });
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    await openTracked(dir);
  });

  it("AC-003.11: a database built from another model is refused", async () => {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const first = await openStore(dir, loadModel(dir), OPTS);
    await first.close();
    // Reopening with the same model works and keeps the data.
    const again = await openStore(dir, loadModel(dir), OPTS);
    await again.close();
    writeFileSync(join(dir, "model", "types.yaml"), `${TYPES}- name: Server\n  prefix: SV\n  domain: systems\n  label: Server\n`);
    await expect(openStore(dir, loadModel(dir), OPTS)).rejects.toMatchObject({ code: "model-changed" });
    // The refused open releases the lock.
    const reopened = await openTracked(dir, loadModel(join(dir)), OPTS).catch((e: unknown) => e);
    expect(reopened).toMatchObject({ code: "model-changed" });
  });

  it("type_label follows label_by on write: a property map, otherwise depth in the domain hierarchy", async () => {
    const dir = workspace({
      domains: "- id: org\n  root: vault/org\n  hierarchy_relation: PART_OF\n",
      types: [
        "- name: OrgUnit",
        "  prefix: OU",
        "  domain: org",
        "  label: Organizational unit",
        "  label_by:",
        "    property: unit_kind",
        '    map: { bu: "Business unit", team: Team }',
        '    hierarchy_level: { 1: "Business unit", 2: Department, 3: Team }',
        "  properties:",
        "    unit_kind: { type: string }",
      ].join("\n"),
      relations: "- { type: PART_OF, from: [OrgUnit], to: [OrgUnit], cardinality: many, vocabulary: composition }\n",
    });
    const store = await openTracked(dir);
    await store.graph.writeNode({ id: "OU-1", kind: "entity", layer: "core", type: "OrgUnit", title: "Finance", type_label: "Custom" });
    await store.graph.writeNode({ id: "OU-2", kind: "entity", layer: "core", type: "OrgUnit", title: "Accounting", props: { unit_kind: "team" } });
    await store.graph.writeNode({ id: "OU-3", kind: "entity", layer: "core", type: "OrgUnit", title: "Payables" });
    expect((await store.graph.getNode("OU-1"))!.type_label).toBe("Business unit");
    expect((await store.graph.getTypedNode("OU-2"))!.type_label).toBe("Team");
    // The edge write itself refreshes the label; no rewrite of the node is needed.
    await store.graph.writeEdge({ id: "EDG-1", type: "PART_OF", from: "OU-3", to: "OU-1", layer: "core" });
    expect((await store.graph.getNode("OU-3"))!.type_label).toBe("Department");
    expect((await store.graph.getTypedNode("OU-3"))!.type_label).toBe("Department");
    await store.graph.writeNode({ id: "OU-4", kind: "entity", layer: "core", type: "OrgUnit", title: "Invoices" });
    await store.graph.writeEdge({ id: "EDG-2", type: "PART_OF", from: "OU-4", to: "OU-3", layer: "core" });
    expect((await store.graph.getNode("OU-4"))!.type_label).toBe("Team");
    // A target edge does not move a baseline node (03 · Baseline and target).
    await store.graph.writeNode({ id: "OU-5", kind: "entity", layer: "core", type: "OrgUnit", title: "Treasury" });
    await store.graph.writeEdge({ id: "EDG-3", type: "PART_OF", from: "OU-5", to: "OU-3", layer: "core", state: "target" });
    expect((await store.graph.getNode("OU-5"))!.type_label).toBe("Business unit");
    // Closing a parent edge moves the child and its subtree up one level.
    await store.graph.updateEdge("EDG-1", { valid_to: new Date().toISOString() });
    expect((await store.graph.getNode("OU-3"))!.type_label).toBe("Business unit");
    expect((await store.graph.getNode("OU-4"))!.type_label).toBe("Department");
    expect((await store.graph.getTypedNode("OU-4"))!.type_label).toBe("Department");
  });

  it("recomputes type labels on open when the model's labels changed", async () => {
    const types = (label: string) => `- name: Team\n  prefix: TM\n  domain: org\n  label: ${label}\n`;
    const dir = workspace({ domains: DOMAINS, types: types("Team") });
    let store = await openStore(dir, loadModel(dir), OPTS);
    await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Ferries" });
    expect((await store.graph.getNode("TM-1"))!.type_label).toBe("Team");
    await store.close();
    writeFileSync(join(dir, "model", "types.yaml"), types("Crew"));
    store = await openTracked(dir);
    expect((await store.graph.getNode("TM-1"))!.type_label).toBe("Crew");
    expect((await store.graph.getTypedNode("TM-1"))!.type_label).toBe("Crew");
  });

  it("refuses an invalid model", async () => {
    const dir = workspace({ domains: DOMAINS, types: "- name: Loose\n  prefix: LO\n" });
    await expect(openStore(dir, loadModel(dir), OPTS)).rejects.toMatchObject({ code: "invalid-model" });
  });
});

describe("store read path: pushed-down filters, read connections, graph version (B-1, B-2, B-5)", () => {
  async function seeded(options: OpenOptions = OPTS): Promise<Store> {
    const dir = workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS });
    const store = await openTracked(dir, loadModel(dir), options);
    const g = store.graph;
    await g.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app", props: { vendor: "Acme" } });
    await g.writeNode({ id: "AP-2", kind: "entity", layer: "core", type: "App", title: "Next sales app", state: "target" });
    await g.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
    await g.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "Idea" });
    await g.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "Sales", domain: "org", note: { path: "org/sales.md", note_kind: "hub" } });
    await g.writeEdge({ id: "E-1", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core" });
    await g.writeEdge({ id: "E-2", type: "OWNED_BY", from: "AP-2", to: "TM-1", layer: "core", state: "target" });
    await g.writeEdge({ id: "E-3", type: "DESCRIBES", from: "NOTE-1", to: "TM-1", layer: "core", props: { role: "primary" } });
    await g.writeEdge({ id: "E-4", type: "is about", from: "MEM-1", to: "AP-1", layer: "working" });
    return store;
  }
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

  it("findNodes and findEdges filter in the store and can skip props", async () => {
    const g = (await seeded()).graph;
    expect(ids(await g.findNodes({ kind: "entity", layer: "core", excludeState: "target" }))).toEqual(["AP-1", "TM-1"]);
    expect(ids(await g.findNodes({ kind: "entity", type: "App" }))).toEqual(["AP-1", "AP-2"]);
    expect((await g.findNodes({ type: "App" }, { props: false }))[0]!.props).toEqual({});
    expect((await g.findNodes({ type: "App" }))[0]!.props).toEqual({ vendor: "Acme" });
    expect(ids(await g.findEdges({ excludeState: "target", excludeTypes: ["DESCRIBES"] }))).toEqual(["E-1", "E-4"]);
    expect(ids(await g.findEdges({ types: ["OWNED_BY", "DESCRIBES"], layer: "core" }))).toEqual(["E-1", "E-2", "E-3"]);
    expect(ids(await g.findEdges({ fromKind: "note", toKind: "entity" }))).toEqual(["E-3"]);
    expect((await g.findEdges({ type: "DESCRIBES" }))[0]!.props).toEqual({ role: "primary" });
    expect((await g.findEdges({ type: "DESCRIBES" }, { props: false }))[0]!.props).toEqual({});
  });

  it("lists notes and typed rows through the store", async () => {
    const g = (await seeded()).graph;
    expect(await g.listNotes()).toEqual([{ id: "NOTE-1", path: "org/sales.md", status: null }]);
    expect(await g.listNotes({ path: "org/other.md" })).toEqual([]);
    expect(ids(await g.typedNodeRows("App"))).toEqual(["AP-1", "AP-2"]);
    expect(await g.typedEdgeRows("OWNED_BY")).toEqual([
      { id: "E-1", from: "AP-1", to: "TM-1", status: null, state: null, valid_to: null },
      { id: "E-2", from: "AP-2", to: "TM-1", status: null, state: "target", valid_to: null },
    ]);
  });

  it("reads do not wait behind a write in progress, and see the last commit", async () => {
    const g = (await seeded()).graph;
    let release!: () => void;
    const held = new Promise<void>((r) => {
      release = r;
    });
    const op = g.atomic(async () => {
      await g.updateNode("AP-1", { aliases: ["Pipeline"] });
      await held;
    });
    await new Promise((r) => setTimeout(r, 5));
    // The writer is held: these reads finish anyway, without the uncommitted alias.
    const [node, many, rows] = await Promise.all([g.getNode("AP-1"), g.findNodes({ type: "App" }), g.readQuery("MATCH (n:Node) RETURN count(*) AS n")]);
    expect(node!.aliases).toEqual([]);
    expect(many).toHaveLength(2);
    expect(rows).toEqual([{ n: 5 }]);
    release();
    await op;
    expect((await g.getNode("AP-1"))!.aliases).toEqual(["Pipeline"]);
  });

  it("many reads at once share the read connections", async () => {
    const store = await seeded({ ...OPTS, readConnections: 2 });
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? store.graph.getNode("AP-1") : store.vectors.textNodes("sales", { k: 5 }))));
    expect(all.filter((r) => r === undefined)).toHaveLength(0);
    expect(ids(all[1] as { id: string }[])).toContain("AP-1");
  });

  it("with no read connections every read runs on the writer", async () => {
    const g = (await seeded({ ...OPTS, readConnections: 0 })).graph;
    expect(ids(await g.findNodes({ type: "App" }))).toEqual(["AP-1", "AP-2"]);
    expect(await g.readQuery("MATCH (n:Note) RETURN n.id AS id")).toEqual([{ id: "NOTE-1" }]);
  });

  it("a named query still may not write on a read connection", async () => {
    const g = (await seeded()).graph;
    await expect(g.readQuery("MATCH (n:Node {id: 'AP-1'}) SET n.title = 'x' RETURN n.id")).rejects.toMatchObject({ code: "read-only" });
    expect((await g.getNode("AP-1"))!.title).toBe("Sales app");
  });

  it("the graph version moves after each write, not after a read or a backup", async () => {
    const store = await seeded();
    const g = store.graph;
    const v0 = g.graphVersion();
    await g.getNode("AP-1");
    await g.findEdges({});
    await g.readQuery("MATCH (n:Node) RETURN count(*) AS n");
    await store.backup(join(tempDir(), "backup"), "manual");
    expect(g.graphVersion()).toBe(v0);
    await g.updateNode("AP-1", { status: "active" });
    const v1 = g.graphVersion();
    expect(v1).toBeGreaterThan(v0);
    await g.atomic(async () => {
      await g.updateNode("AP-1", { status: "retired" });
      await g.updateNode("TM-1", { status: "retired" });
    });
    expect(g.graphVersion()).toBe(v1 + 1);
    await expect(g.updateNode("NOPE", { status: "x" })).rejects.toThrow();
    expect(g.graphVersion()).toBe(v1 + 2);
  });

  it("reads after close are refused, and close waits for running reads", async () => {
    const store = await seeded();
    const reading = store.graph.findNodes({});
    await store.close();
    expect(await reading).toHaveLength(5);
    await expect(store.graph.getNode("AP-1")).rejects.toMatchObject({ code: "closed" });
  });
});
