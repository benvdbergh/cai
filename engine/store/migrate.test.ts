import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import lbug from "@ladybugdb/core";
import { afterEach, describe, expect, it } from "vitest";
import { loadModel } from "../model/load.ts";
import { type MigrationReport, openStore, type OpenOptions, type Store } from "./index.ts";
import { closeAll, loadExtensions, runRaw } from "./ladybug.ts";
import { JSON_KEY } from "./migrate.ts";

const DIM = 4;
const OPTS: OpenOptions = { dimensions: DIM, bufferPoolBytes: 64 * 1024 * 1024 };

const temps: string[] = [];
const open: Store[] = [];
afterEach(async () => {
  for (const s of open.splice(0)) await s.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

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
    tags: { type: array, items: { type: string } }
    contract: { type: object }
`;
const RELATIONS = `
- type: OWNED_BY
  from: [App]
  to: [Team]
  cardinality: one
  vocabulary: assignment
`;
const SERVER = `- name: Server
  prefix: SV
  domain: systems
  label: Server
`;
const RUNS_ON = `- type: RUNS_ON
  from: [App]
  to: [Server]
  cardinality: many
  vocabulary: serving
`;

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-migrate-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  writeModel(dir, { domains: DOMAINS, types: TYPES, relations: RELATIONS });
  return dir;
}

function writeModel(dir: string, files: Partial<Record<"domains" | "types" | "relations", string>>): void {
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, "model", `${name}.yaml`), text);
}

async function openTracked(dir: string, options: OpenOptions = OPTS): Promise<Store> {
  const store = await openStore(dir, loadModel(dir), options);
  open.push(store);
  return store;
}

/** A store with an App, a Team, a working node, an edge and a note that describes the team. */
async function seeded(dir: string): Promise<Store> {
  const store = await openTracked(dir);
  await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team", props: { headcount: 7 } });
  await store.graph.writeNode({
    id: "AP-1",
    kind: "entity",
    layer: "core",
    type: "App",
    title: "Sales app",
    aliases: ["CRM"],
    embedding: [1, 0, 0, 0],
    props: { vendor: "Acme", tags: ["crm"], contract: { term: 3 } },
  });
  await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "Idea" });
  await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "Sales team", domain: "org", note: { path: "org/sales.md", note_kind: "hub" } });
  await store.graph.writeEdge({ id: "EDG-1", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core", confidence: 0.9, evidence: ["vault/x.md"] });
  await store.graph.writeEdge({ id: "EDG-2", type: "DESCRIBES", from: "NOTE-1", to: "TM-1", layer: "core", props: { role: "primary" } });
  return store;
}

async function snapshot(store: Store) {
  return {
    nodes: await Promise.all(["TM-1", "AP-1", "MEM-1", "NOTE-1"].map((id) => store.graph.getNode(id))),
    typed: await Promise.all(["TM-1", "AP-1", "NOTE-1"].map((id) => store.graph.getTypedNode(id))),
    edges: await Promise.all(["EDG-1", "EDG-2"].map((id) => store.graph.getEdge(id))),
  };
}

describe("schema migration of the live database (FEAT-022)", () => {
  it("AC-022.11: an added type, property and relation migrate the open database and keep every row", async () => {
    // covers: AC-022.11
    const dir = workspace();
    const store = await seeded(dir);
    const before = await snapshot(store);
    writeModel(dir, {
      types: `${TYPES.replace("headcount: { type: integer }", "headcount: { type: integer }\n    region: { type: string }")}${SERVER}`,
      relations: `${RELATIONS}${RUNS_ON}`,
    });
    const backupDir = join(dir, "backups", "graph-20261209T000000Z-migration");
    const report = (await store.migrate(loadModel(dir), { backupDir })) as MigrationReport;
    expect(report.added_tables).toEqual(expect.arrayContaining(["Server", "RUNS_ON"]));
    expect(report.added_columns).toContain("Team.region");
    expect(report.added_pairs).toEqual(expect.arrayContaining(["DESCRIBES (Note to Server)", "HAS_SOURCE (Server to Source)"]));
    expect(report).toMatchObject({ removed_tables: [], removed_columns: [], removed_pairs: [], nodes: 4, edges: 2, backup: backupDir });
    expect(JSON.parse(readFileSync(join(backupDir, "manifest.json"), "utf8"))).toMatchObject({ trigger: "migration", nodes: 4, edges: 2 });

    // Same rows, same values; the new tables take writes through the same store.
    expect(await snapshot(store)).toEqual(before);
    const { node, rel } = await store.graph.tables();
    expect(node).toContain("Server");
    expect(rel).toContain("RUNS_ON");
    expect(await store.graph.indexes()).toEqual(expect.arrayContaining(["chunk_embedding", "node_embedding", "node_text"]));
    expect((await store.vectors.nearestNodes([1, 0, 0, 0], { k: 1 }))[0]?.id).toBe("AP-1");
    expect((await store.vectors.textNodes("CRM", { k: 5 })).map((m) => m.id)).toContain("AP-1");
    await store.graph.writeNode({ id: "SV-1", kind: "entity", layer: "core", type: "Server", title: "Box" });
    await store.graph.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "Ops", props: { region: "EU" } });
    await store.graph.writeEdge({ id: "EDG-3", type: "RUNS_ON", from: "AP-1", to: "SV-1", layer: "core" });
    expect((await store.graph.getTypedNode("TM-2"))?.props).toMatchObject({ region: "EU" });
    expect(await store.graph.getEdge("EDG-3")).toMatchObject({ from: "AP-1", to: "SV-1" });

    // The same model again changes nothing, and the database opens with the new model.
    expect(await store.migrate(loadModel(dir))).toBeUndefined();
    await store.close();
    const reopened = await openTracked(dir);
    expect((await reopened.graph.getNode("SV-1"))?.type).toBe("Server");
    expect(existsSync(join(dir, ".state", "db.replaced"))).toBe(true);
    expect(existsSync(join(dir, ".state", "db.migrating"))).toBe(false);
  });

  it("AC-022.12: a type, relation or property that still holds data is not removed, and the store keeps the old schema", async () => {
    // covers: AC-022.12
    const dir = workspace();
    const store = await seeded(dir);
    const before = await snapshot(store);
    const refused = async () => {
      await expect(store.migrate(loadModel(dir))).rejects.toMatchObject({ code: "migration-refused" });
      expect(await snapshot(store)).toEqual(before);
      expect(existsSync(join(dir, ".state", "db.migrating"))).toBe(false);
    };

    // A removed relation that holds an edge.
    writeModel(dir, { relations: "[]\n" });
    await refused();
    // A removed property that holds a value.
    writeModel(dir, { relations: RELATIONS, types: TYPES.replace("    vendor: { type: string }\n", "") });
    await expect(store.migrate(loadModel(dir))).rejects.toThrow(/App\.vendor still holds 1 values/);
    // A property whose column type changes while it holds values.
    writeModel(dir, { types: TYPES.replace("headcount: { type: integer }", "headcount: { type: string }") });
    await expect(store.migrate(loadModel(dir))).rejects.toThrow(/Team\.headcount holds 1 values of type INT64/);
    // JSON text read as plain text.
    writeModel(dir, { types: TYPES.replace("contract: { type: object }", "contract: { type: string }") });
    await expect(store.migrate(loadModel(dir))).rejects.toThrow(/App\.contract holds 1 values as JSON/);

    // The store still writes with the old model.
    writeModel(dir, { types: TYPES });
    await store.graph.writeNode({ id: "TM-3", kind: "entity", layer: "core", type: "Team", title: "Data", props: { headcount: 3 } });
    expect((await store.graph.getTypedNode("TM-3"))?.props).toMatchObject({ headcount: 3 });
  });

  it("AC-022.12: a property or type with no data is removed, and its value stays in the generic row", async () => {
    // covers: AC-022.12
    const dir = workspace();
    writeModel(dir, { types: `${TYPES}${SERVER}` });
    const store = await openTracked(dir);
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app", props: { tags: ["crm"] } });
    writeModel(dir, { types: TYPES.replace("    vendor: { type: string }\n", "") });
    const report = await store.migrate(loadModel(dir));
    expect(report).toMatchObject({ removed_tables: ["Server"], removed_columns: ["App.vendor"] });
    expect((await store.graph.getNode("AP-1"))?.props).toMatchObject({ tags: ["crm"] });
  });

  it("AC-022.13: a database built from another model migrates on open when asked, after a backup", async () => {
    // covers: AC-022.13
    const dir = workspace();
    const first = await seeded(dir);
    const before = await snapshot(first);
    await first.close();
    writeModel(dir, { types: `${TYPES}${SERVER}` });
    // Without the option the store still refuses (AC-003.11).
    await expect(openStore(dir, loadModel(dir), OPTS)).rejects.toMatchObject({ code: "model-changed" });
    const reports: MigrationReport[] = [];
    const backupDir = join(dir, "backups", "graph-20261209T000000Z-migration");
    const store = await openTracked(dir, { ...OPTS, migrate: { backupDir: () => backupDir, onMigrated: (r) => reports.push(r) } });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ added_tables: expect.arrayContaining(["Server"]), backup: backupDir });
    expect(await snapshot(store)).toEqual(before);
    await store.close();
    // A changed embedding size is still refused.
    await expect(openStore(dir, loadModel(dir), { ...OPTS, dimensions: DIM + 1, migrate: {} })).rejects.toMatchObject({ code: "model-changed" });
  });

  it("AC-022.13: an old database without the json_columns schema row migrates and keeps every row", async () => {
    // covers: AC-022.13
    const dir = workspace();
    const first = await seeded(dir);
    const before = await snapshot(first);
    await first.close();
    // Databases built before JSON_KEY existed hold no json_columns row in CaiSchema.
    const db = new lbug.Database(join(dir, ".state", "db"), OPTS.bufferPoolBytes);
    const conn = new lbug.Connection(db);
    await loadExtensions(conn, OPTS);
    await runRaw(conn, "MATCH (s:CaiSchema {key: $k}) DELETE s", { k: JSON_KEY });
    await closeAll(conn, db);

    writeModel(dir, { types: `${TYPES}${SERVER}` });
    const reports: MigrationReport[] = [];
    const store = await openTracked(dir, { ...OPTS, migrate: { onMigrated: (r) => reports.push(r) } });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ added_tables: expect.arrayContaining(["Server"]), nodes: 4, edges: 2 });
    expect(await snapshot(store)).toEqual(before);
    await store.close();
    const reopened = await openTracked(dir);
    expect((await reopened.graph.getNode("AP-1"))?.title).toBe("Sales app");
  });

  it("AC-022.14: calls made while the store migrates wait and then see the new schema", async () => {
    // covers: AC-022.14
    const dir = workspace();
    const store = await seeded(dir);
    writeModel(dir, { types: `${TYPES}${SERVER}` });
    const migrating = store.migrate(loadModel(dir));
    const read = store.graph.getNode("AP-1");
    const write = store.graph.writeNode({ id: "SV-1", kind: "entity", layer: "core", type: "Server", title: "Box" });
    await migrating;
    expect((await read)?.title).toBe("Sales app");
    await write;
    expect((await store.graph.getTypedNode("SV-1"))?.type).toBe("Server");
  });
});
