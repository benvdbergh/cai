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

// Behaviour every store shares (typed and generic rows, refusals, vectors, atomic, labels) is in
// contract.ts and runs against this store and the in-memory one (contract.test.ts). This file keeps
// what only the database has: generated DDL, files, the lock, and the schema check on open.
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
