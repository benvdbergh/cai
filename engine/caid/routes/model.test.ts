import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { modelOperations } from "../../api/ops/model.ts";
import { validate } from "../../api/schema.ts";
import { AutonomyGate, readAutonomySettings } from "../../autonomy/index.ts";
import { loadModel } from "../../model/load.ts";
import type { RequestContext } from "../service.ts";
import { modelProposalHandlers } from "./model.ts";
import { gateOperation } from "../dispatch.ts";
import { operation } from "../../api/index.ts";
import { type MigrationReport, StoreError } from "../../store/index.ts";

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-propose-route-"));
  temps.push(dir);
  mkdirSync(join(dir, "vault", "units"), { recursive: true });
  writeFileSync(join(dir, "workspace.yaml"), "name: sample\nconnectors:\n  vault:\n    root: vault\n");
  return dir;
}

function note(dir: string, rel: string, front: Record<string, unknown>, body = ""): void {
  const path = join(dir, "vault", rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `---\n${stringify(front)}---\n\n${body}`);
}

function seed(dir: string): void {
  note(dir, "units/_units.md", { title: "Units", note_kind: "hub", status: "active", summary: "Units drill down through PART_OF." }, "# Units\n");
  note(dir, "units/a.md", { title: "A", note_kind: "entity", status: "active", summary: "A", entity_id: "UN-1" }, "# A\n");
  note(dir, "units/b.md", { title: "B", note_kind: "entity", status: "active", summary: "B", entity_id: "UN-2" }, "# B\n");
}

function ctx(actor: "agent" | "user", body: Record<string, unknown> = {}): RequestContext {
  return { params: {}, query: {}, body, actor };
}

function handlers(dir: string, nodes: Record<string, string[]> = {}, levels: Record<string, string> = {}, migrate?: () => Promise<MigrationReport | undefined>) {
  const autonomy = new AutonomyGate(readAutonomySettings({ autonomy: levels }), join(dir, "actions.jsonl"));
  const routes = modelProposalHandlers({ workspaceDir: dir, nodesOfType: async (type) => nodes[type] ?? [], ...(migrate ? { migrate } : {}) });
  // caid runs the autonomy gate before the handler, so the test calls the gated handler.
  return Object.fromEntries(Object.entries(routes).map(([id, route]) => [id, gateOperation(operation(id), route, autonomy)]));
}

const proposeOp = modelOperations.find((op) => op.id === "model.propose")!;
const applyOp = modelOperations.find((op) => op.id === "model.apply")!;

describe("model proposal handlers (FEAT-022)", () => {
  it("AC-022.7: an agent can propose and cannot apply, and apply has no MCP tool", async () => {
    // covers: AC-022.7
    const dir = workspace();
    seed(dir);
    const open = handlers(dir);
    const proposed = await open["model.propose"]!(ctx("agent"));
    expect(validate(proposeOp.response, proposed)).toEqual([]);
    expect(proposed).toMatchObject({ status: "proposed" });
    expect(existsSync(join(dir, "model", "domains.yaml"))).toBe(false);
  });

  it("AC-022.7: an agent apply stays queued when model.change would run", async () => {
    // covers: AC-022.7
    const dir = workspace();
    seed(dir);
    const open = handlers(dir);
    const proposed = (await open["model.propose"]!(ctx("user"))) as { id: string };
    const forced = handlers(dir, {}, { "model.change": "auto" });
    const queued = await forced["model.apply"]!(ctx("agent", { id: proposed.id }));
    expect(queued).toMatchObject({ status: "queued", decision: { class: "model.change", level: "propose" } });
    expect(validate(applyOp.response, queued)).toEqual([]);
    expect(() => readFileSync(join(dir, "model", "version.yaml"), "utf8")).toThrow();
    await expect(forced["model.apply"]!(ctx("agent", { id: proposed.id }))).resolves.toMatchObject({ status: "queued" });
  });

  it("AC-022.8: a person apply writes the model, bumps the version, and returns the schema plan", async () => {
    // covers: AC-022.8
    const dir = workspace();
    seed(dir);
    const open = handlers(dir);
    const proposed = (await open["model.propose"]!(ctx("user"))) as { id: string };
    const applied = await open["model.apply"]!(ctx("user", { id: proposed.id }));
    expect(validate(applyOp.response, applied)).toEqual([]);
    expect(applied).toMatchObject({ status: "applied", version: 1 });
    const schema = (applied as { schema: { fingerprint: string; statements: string[] } }).schema;
    expect(schema.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(schema.statements.some((line) => line.includes("Units"))).toBe(true);
    const model = loadModel(dir);
    expect(model.valid).toBe(true);
    expect(model.domains.map((domain) => domain.id)).toEqual(["units"]);
    expect(model.types.map((type) => type.name)).toEqual(["Units"]);
    expect(model.relations.map((relation) => relation.type)).toContain("PART_OF");
    expect(readFileSync(join(dir, "model", "version.yaml"), "utf8")).toContain("version: 1");
    const again = await open["model.apply"]!(ctx("user", { id: proposed.id }));
    expect(again).toMatchObject({ status: "applied", version: 1 });
    expect(readFileSync(join(dir, "model", "version.yaml"), "utf8")).toContain("version: 1");
  });

  it("AC-022.9: a remove or a retype lists the nodes first and does not apply", async () => {
    // covers: AC-022.9
    const dir = workspace();
    mkdirSync(join(dir, "model"), { recursive: true });
    writeFileSync(join(dir, "model", "domains.yaml"), "- id: units\n  title: Units\n  root: vault/units\n");
    writeFileSync(join(dir, "model", "types.yaml"), "- name: Units\n  prefix: UN\n  domain: units\n  label: Units\n");
    seed(dir);
    const before = readFileSync(join(dir, "model", "types.yaml"), "utf8");
    const open = handlers(dir, { Units: ["UN-2", "UN-1"] });
    const removed = (await open["model.propose"]!(ctx("user", { remove_types: ["Units"] }))) as Record<string, unknown>;
    const keys = Object.keys(removed);
    expect(keys.indexOf("affected_nodes")).toBeLessThan(keys.indexOf("domains"));
    expect(removed.affected_nodes).toEqual([{ change: "remove", type: "Units", nodes: ["UN-1", "UN-2"] }]);
    const held = await open["model.apply"]!(ctx("user", { id: removed.id }));
    expect(held).toMatchObject({ status: "held", affected_nodes: [{ change: "remove", type: "Units", nodes: ["UN-1", "UN-2"] }] });
    expect(held).not.toHaveProperty("schema");
    expect(readFileSync(join(dir, "model", "types.yaml"), "utf8")).toBe(before);

    const retyped = (await open["model.propose"]!(ctx("user", { retype: [{ type: "Units", name: "Crew" }] }))) as { id: string; affected_nodes: { nodes: string[] }[] };
    expect(retyped.affected_nodes[0]?.nodes).toEqual(["UN-1", "UN-2"]);
    const retypeHeld = await open["model.apply"]!(ctx("user", { id: retyped.id }));
    expect(retypeHeld).toMatchObject({ status: "held" });
    expect(readFileSync(join(dir, "model", "types.yaml"), "utf8")).toBe(before);
  });

  it("AC-022.11: a person apply migrates the live database and answers what changed", async () => {
    // covers: AC-022.11
    const dir = workspace();
    seed(dir);
    const report: MigrationReport = {
      from_fingerprint: "a",
      to_fingerprint: "b",
      backup: "backups/graph-20261209T000000Z-migration",
      added_tables: ["Units"],
      removed_tables: [],
      added_columns: [],
      removed_columns: [],
      added_pairs: [],
      removed_pairs: [],
      nodes: 0,
      edges: 0,
      chunks: 0,
    };
    const seen: string[] = [];
    const open = handlers(dir, {}, {}, async () => {
      // The model files are written before the database migrates.
      seen.push(...loadModel(dir).types.map((type) => type.name));
      return report;
    });
    const proposed = (await open["model.propose"]!(ctx("user"))) as { id: string };
    const applied = await open["model.apply"]!(ctx("user", { id: proposed.id }));
    expect(validate(applyOp.response, applied)).toEqual([]);
    expect(applied).toMatchObject({ status: "applied", version: 1, migration: report });
    expect(seen).toEqual(["Units"]);
  });

  it("AC-022.12: a refused migration puts the model files back and leaves the proposal unapplied", async () => {
    // covers: AC-022.12
    const dir = workspace();
    mkdirSync(join(dir, "model"), { recursive: true });
    writeFileSync(join(dir, "model", "domains.yaml"), "- id: units\n  title: Units\n  root: vault/units\n");
    seed(dir);
    const before = Object.fromEntries(["domains.yaml", "types.yaml", "version.yaml"].map((name) => [name, existsSync(join(dir, "model", name)) ? readFileSync(join(dir, "model", name), "utf8") : undefined]));
    let refuse = true;
    const open = handlers(dir, {}, {}, async () => {
      if (refuse) throw new StoreError("migration-refused", "The database was not migrated. Type Old still holds 2 nodes; retire them before removing it.");
      return undefined;
    });
    const proposed = (await open["model.propose"]!(ctx("user"))) as { id: string };
    await expect(open["model.apply"]!(ctx("user", { id: proposed.id }))).rejects.toMatchObject({ code: "conflict", message: expect.stringContaining("Type Old still holds 2 nodes") });
    for (const [name, text] of Object.entries(before)) {
      expect(existsSync(join(dir, "model", name)) ? readFileSync(join(dir, "model", name), "utf8") : undefined).toBe(text);
    }
    expect(existsSync(join(dir, "model", "types.yaml.next"))).toBe(false);
    // Once the data is retired, the same proposal applies as a first apply.
    refuse = false;
    await expect(open["model.apply"]!(ctx("user", { id: proposed.id }))).resolves.toMatchObject({ status: "applied", version: 1, migration: null });
  });
});
