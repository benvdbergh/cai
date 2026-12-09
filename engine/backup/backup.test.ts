import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type Caid, startCaid } from "../caid/index.ts";
import { loadModel } from "../model/load.ts";
import { search } from "../search/index.ts";
import { openStore, type OpenOptions, type Store, StoreError } from "../store/index.ts";
import { type BackupSettings, findBackup, listBackups, pruneBackups, readBackupSettings, restoreBackup, startDailyBackups, takeBackup } from "./index.ts";

const FIXTURE = join(process.cwd(), "tests/fixtures/kestrel-bay-ferries");
const DIM = 4;
// The fixture model has many typed tables, and a search records each hit's use in one write
// transaction (FEAT-008). Touching a note there runs out of a 64 MB buffer pool, so these tests use 256 MB.
const OPTS: OpenOptions = { dimensions: DIM, bufferPoolBytes: 256 * 1024 * 1024 };

const temps: string[] = [];
const open: Store[] = [];
const running: Caid[] = [];
afterEach(async () => {
  for (const c of running.splice(0)) await c.stop().catch(() => undefined);
  for (const s of open.splice(0)) await s.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A copy of the fixture's workspace.yaml and model, without its vault. */
function workspace(yamlExtra = ""): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-backup-"));
  temps.push(dir);
  writeFileSync(join(dir, "workspace.yaml"), readFileSync(join(FIXTURE, "workspace.yaml"), "utf8") + yamlExtra);
  cpSync(join(FIXTURE, "model"), join(dir, "model"), { recursive: true });
  return dir;
}

async function openTracked(dir: string): Promise<Store> {
  const store = await openStore(dir, loadModel(dir), OPTS);
  open.push(store);
  return store;
}

async function closeAll(): Promise<void> {
  for (const s of open.splice(0)) await s.close();
}

const vec = (...xs: number[]) => [...xs, ...Array(DIM - xs.length).fill(0)];

/** Core entities of two types, a note, a source, working items, chunks, and edges of each kind. */
async function seed(store: Store): Promise<void> {
  const g = store.graph;
  await g.writeNode({ id: "FG-1", kind: "entity", layer: "core", type: "FerryGoal", title: "Reliable crossings", summary: "On-time sailings", aliases: ["punctuality"], embedding: vec(1), created_at: "2026-11-01T08:00:00.000Z", use_count: 4 });
  await g.writeNode({ id: "FG-2", kind: "entity", layer: "core", type: "FerryGoal", title: "Lower emissions", state: "target", embedding: vec(0, 1) });
  await g.writeNode({ id: "FI-1", kind: "entity", layer: "core", type: "FerryInitiative", title: "Hybrid ferry refit", confidence: 0.8, evidence: ["vault/strategy/refit.md"], embedding: vec(0.9, 0.1) });
  await g.writeNode({ id: "NT-1", kind: "note", layer: "core", title: "Refit plan", note: { path: "vault/strategy/refit.md", content_hash: "abc", note_kind: "plan", front_matter: { owner: "fleet", tags: ["refit", "a, b"] } } });
  await g.writeNode({ id: "SR-1", kind: "source", layer: "core", title: "Refit ticket", source: { source_kind: "jira", locator: "FLEET-12", last_synced: "2026-11-20T09:30:00.000Z" } });
  await g.writeNode({ id: "WK-1", kind: "entity", layer: "working", title: "Ask about dry dock", domain: "fleet", status: "open", props: { note: "line one\nline two" } });
  await g.writeEdge({ id: "E-1", type: "ADVANCES", from: "FI-1", to: "FG-1", layer: "core", confidence: 0.9, valid_from: "2026-01-01T00:00:00.000Z" });
  await g.writeEdge({ id: "E-2", type: "DESCRIBES", from: "NT-1", to: "FI-1", layer: "core", props: { role: "primary" } });
  await g.writeEdge({ id: "E-3", type: "DESCRIBES", from: "NT-1", to: "FG-2", layer: "core" });
  await g.writeEdge({ id: "E-4", type: "HAS_SOURCE", from: "FI-1", to: "SR-1", layer: "core", props: { direction: "in" } });
  await g.writeEdge({ id: "E-5", type: "follows-up", from: "WK-1", to: "FI-1", layer: "working", status: "open" });
  await g.writeChunk({ id: "CH-1", node_id: "NT-1", heading_path: ["Refit plan", "Budget"], text_ref: "vault/strategy/refit.md#budget", embedding: vec(0.5, 0.5), entity_ids: ["FI-1"], domains: ["strategy"] });
}

const NODE_IDS = ["FG-1", "FG-2", "FI-1", "NT-1", "SR-1", "WK-1"];
const EDGE_IDS = ["E-1", "E-2", "E-3", "E-4", "E-5"];

/** Everything a reader can see of the seeded graph, for comparing before and after a restore. */
async function snapshot(store: Store) {
  const g = store.graph;
  const nodes = await Promise.all(NODE_IDS.map(async (id) => [await g.getNode(id), await g.getTypedNode(id)]));
  const edges = await Promise.all(EDGE_IDS.map(async (id) => [await g.getEdge(id), await g.getTypedEdge(id)]));
  const counts = [
    await g.readQuery("MATCH (n:Node) RETURN count(*) AS n"),
    await g.readQuery("MATCH ()-[e:Edge]->() RETURN count(*) AS n"),
    await g.readQuery("MATCH (c:Chunk) RETURN count(*) AS n"),
  ];
  const chunks = await g.readQuery("MATCH (c:Chunk) RETURN c.id AS id, c.node_id AS node_id, c.heading_path AS heading_path, c.text_ref AS text_ref, c.entity_ids AS entity_ids, c.domains AS domains");
  const nearest = await store.vectors.nearestNodes(vec(1), { k: 3 });
  const nearestStrategy = await store.vectors.nearestNodes(vec(0, 1), { k: 3, domain: "strategy" });
  const nearestChunks = await store.vectors.nearestChunks(vec(0.5, 0.5), { k: 1 });
  const text = await g.readQuery("CALL QUERY_FTS_INDEX('Node', 'node_text', 'refit') RETURN node.id AS id ORDER BY id");
  // caid search (FEAT-008) on the same graph, embedding the query like the seeded nodes.
  const options = { now: new Date("2026-11-21T00:00:00.000Z"), embed: async () => vec(1) };
  const searched = await search(store, { text: "refit crossings", include_working: true, include_target: true }, options);
  return { nodes, edges, counts, chunks, nearest, nearestStrategy, nearestChunks, text, searched };
}

function call(caid: Caid, method: string, path: string): Promise<{ status: number; body: any }> {
  const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
  return new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", port: caid.port, method, path, headers: { authorization: `Bearer ${token}` } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
    });
    req.on("error", fail);
    req.end();
  });
}

/** A fake backup folder with only a manifest, for the listing and retention rules. */
function fakeBackup(settings: BackupSettings, name: string, created_at: string, trigger: "daily" | "manual"): void {
  mkdirSync(join(settings.dir, name), { recursive: true });
  writeFileSync(join(settings.dir, name, "manifest.json"), JSON.stringify({ format: 1, created_at, trigger, fingerprint: "x", dimensions: DIM, nodes: 0, edges: 0, chunks: 0, files: [] }));
}

describe("graph backups and restore (FEAT-009)", () => {
  it("AC-009.1: deleting .state/ and restoring the backup brings back every node, edge, chunk and index", async () => {
    const dir = workspace();
    const store = await openTracked(dir);
    await seed(store);
    // Back up before the snapshot: its search counts each hit as a use (FEAT-008), so the live
    // graph changes once it runs, and the restored graph must match the graph that was backed up.
    const info = await takeBackup(store, readBackupSettings(dir), "manual");
    expect(info).toMatchObject({ trigger: "manual", nodes: 6, edges: 5, chunks: 1 });
    const before = await snapshot(store);
    await closeAll();

    rmSync(join(dir, ".state"), { recursive: true, force: true });
    const { manifest } = await restoreBackup(dir, loadModel(dir), undefined, OPTS);
    expect(manifest.nodes).toBe(6);
    const after = await snapshot(await openTracked(dir));
    expect(after).toEqual(before);
    expect(before.nearest[0]?.id).toBe("FG-1");
    expect(before.text.map((r) => r.id)).toEqual(expect.arrayContaining(["FI-1", "NT-1"]));
    expect(JSON.stringify(before.searched)).toContain("FI-1");
  }, 30_000);

  it("AC-009.2: a restore replaces a live database and keeps the replaced one as db.replaced", async () => {
    const dir = workspace();
    const store = await openTracked(dir);
    await seed(store);
    const settings = readBackupSettings(dir);
    await takeBackup(store, settings, "manual");
    await store.graph.writeNode({ id: "FG-3", kind: "entity", layer: "core", type: "FerryGoal", title: "Written after the backup" });
    await closeAll();

    await restoreBackup(dir, loadModel(dir), undefined, OPTS);
    expect(existsSync(join(dir, ".state", "db.replaced"))).toBe(true);
    const restored = await openTracked(dir);
    expect(await restored.graph.getNode("FG-3")).toBeUndefined();
    expect(await restored.graph.getNode("FG-1")).toBeDefined();
  }, 30_000);

  it("AC-009.3: a restore while the database is open is refused and changes nothing", async () => {
    const dir = workspace();
    const store = await openTracked(dir);
    await seed(store);
    await takeBackup(store, readBackupSettings(dir), "manual");
    await expect(restoreBackup(dir, loadModel(dir), undefined, OPTS)).rejects.toMatchObject({ code: "locked" });
    expect(await store.graph.getNode("FG-1")).toBeDefined();
    expect(existsSync(join(dir, ".state", "db.restoring"))).toBe(false);
  });

  it("AC-009.4: a backup taken with another model is refused and the live database is kept", async () => {
    const dir = workspace();
    const store = await openTracked(dir);
    await seed(store);
    await takeBackup(store, readBackupSettings(dir), "manual");
    await closeAll();
    const types = join(dir, "model", "types.yaml");
    writeFileSync(types, `${readFileSync(types, "utf8")}\n- { name: ExtraType, prefix: EX, domain: strategy, label: Extra }\n`);
    await expect(restoreBackup(dir, loadModel(dir), undefined, OPTS)).rejects.toMatchObject({ code: "model-changed" });
    expect(existsSync(join(dir, ".state", "db"))).toBe(true);
    expect(existsSync(join(dir, ".state", "db.replaced"))).toBe(false);
  });

  it("AC-009.5: a damaged backup is refused and the live database is kept", async () => {
    const dir = workspace();
    const store = await openTracked(dir);
    await seed(store);
    const info = await takeBackup(store, readBackupSettings(dir), "manual");
    await closeAll();
    const data = readdirSync(info.path).find((f) => f.endsWith(".parquet"))!;
    rmSync(join(info.path, data));
    await expect(restoreBackup(dir, loadModel(dir), info.name, OPTS)).rejects.toMatchObject({ code: "bad-backup" });
    const live = await openTracked(dir);
    expect(await live.graph.getNode("FG-1")).toBeDefined();
  });

  it("AC-009.6: a running caid takes a daily backup at start and on POST /graph/backup a manual one", async () => {
    const dir = workspace();
    const caid = await startCaid(dir, { port: 0, store: OPTS });
    running.push(caid);
    const settings = readBackupSettings(dir);
    for (let i = 0; i < 100 && listBackups(settings).length === 0; i++) await new Promise((r) => setTimeout(r, 50));
    expect(listBackups(settings).map((b) => b.trigger)).toEqual(["daily"]);
    const reply = await call(caid, "POST", "/graph/backup");
    expect(reply.status).toBe(200);
    expect(reply.body.backup).toMatchObject({ trigger: "manual", nodes: 0 });
    expect(listBackups(settings).map((b) => b.trigger).sort()).toEqual(["daily", "manual"]);
    expect(readFileSync(join(settings.dir, ".gitignore"), "utf8")).toContain("*");
  });

  it("AC-009.6: no daily backup when the newest backup is less than a day old, or when backup.daily is false", async () => {
    const dir = workspace();
    const store = await openTracked(dir);
    const settings = readBackupSettings(dir);
    const first = await takeBackup(store, settings, "manual");
    const daily = startDailyBackups(store, settings, { now: () => new Date(Date.parse(first.created_at) + 60_000) });
    await daily.running;
    await daily.stop();
    expect(listBackups(settings)).toHaveLength(1);
    await closeAll();

    const off = workspace("backup:\n  daily: false\n");
    const caid = await startCaid(off, { port: 0, store: OPTS });
    running.push(caid);
    await new Promise((r) => setTimeout(r, 200));
    expect(listBackups(readBackupSettings(off))).toHaveLength(0);
  });

  it("AC-009.7: daily backups beyond backup.keep are deleted, manual ones and the newest dailies are kept", () => {
    const dir = workspace("backup:\n  keep: 2\n");
    const settings = readBackupSettings(dir);
    expect(settings).toMatchObject({ dir: join(dir, "backups"), keep: 2, daily: true });
    fakeBackup(settings, "graph-20261101T070000Z-daily", "2026-11-01T07:00:00.000Z", "daily");
    fakeBackup(settings, "graph-20261102T070000Z-daily", "2026-11-02T07:00:00.000Z", "daily");
    fakeBackup(settings, "graph-20261103T070000Z-daily", "2026-11-03T07:00:00.000Z", "daily");
    fakeBackup(settings, "graph-20261101T090000Z-manual", "2026-11-01T09:00:00.000Z", "manual");
    mkdirSync(join(settings.dir, "graph-20261104T070000Z-daily.partial"));
    mkdirSync(join(settings.dir, "graph-20261104T080000Z-daily"));
    const removed = pruneBackups(settings);
    expect(removed.sort()).toEqual(["graph-20261101T070000Z-daily", "graph-20261104T070000Z-daily.partial", "graph-20261104T080000Z-daily"]);
    expect(listBackups(settings).map((b) => b.name)).toEqual(["graph-20261103T070000Z-daily", "graph-20261102T070000Z-daily", "graph-20261101T090000Z-manual"]);
    expect(findBackup(settings)).toBe(join(settings.dir, "graph-20261103T070000Z-daily"));
    expect(findBackup(settings, "graph-20261101T090000Z-manual")).toBe(join(settings.dir, "graph-20261101T090000Z-manual"));
    expect(() => findBackup(settings, "graph-19990101T000000Z-daily")).toThrow(StoreError);
  });

  it("AC-009.8: bad backup settings are refused with the setting's name", () => {
    expect(() => readBackupSettings(workspace("backup:\n  keep: 0\n"))).toThrow(/backup\.keep/);
    expect(() => readBackupSettings(workspace("backup:\n  daily: sometimes\n"))).toThrow(/backup\.daily/);
    expect(() => readBackupSettings(workspace("backup:\n  dir: .state/backups\n"))).toThrow(/backup\.dir/);
    expect(() => readBackupSettings(workspace("backup:\n  dir: .state\n"))).toThrow(/backup\.dir/);
    // A sibling folder whose name only starts with .state is fine.
    expect(readBackupSettings(workspace("backup:\n  dir: .state-archive\n")).dir).toMatch(/\.state-archive$/);
  });

  it("AC-009.6: a manual backup taken while another backup runs does not break it; both complete", async () => {
    const dir = workspace();
    const store = await openTracked(dir);
    await seed(store);
    const settings = readBackupSettings(dir);
    const now = new Date("2026-11-22T10:00:00.000Z");
    const [daily, manual, again] = await Promise.all([takeBackup(store, settings, "daily", now), takeBackup(store, settings, "manual", now), takeBackup(store, settings, "manual", now)]);
    expect([daily.trigger, manual.trigger, again.trigger]).toEqual(["daily", "manual", "manual"]);
    expect(new Set([daily.name, manual.name, again.name]).size).toBe(3);
    expect(listBackups(settings)).toHaveLength(3);
    expect(readdirSync(settings.dir).filter((n) => n.endsWith(".partial"))).toEqual([]);
  });
});
