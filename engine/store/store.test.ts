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
