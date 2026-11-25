// FEAT-030 per-folder enforcement. Temp workspaces only. No real vault.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { afterEach, describe, expect, it } from "vitest";
import { loadModel } from "../../model/load.ts";
import { openStore, type Store } from "../../store/index.ts";
import {
  coverageByFolder,
  enforcedFoldersPath,
  commitGateFindings,
  folderCoverage,
  folderFindings,
  folderOf,
  graduateFolder,
  meetsCoverageTarget,
  readCoverageTarget,
  readEnforcedFolders,
} from "./index.ts";

const OPTS = { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 };
const MODEL = {
  "domains.yaml": "- id: org\n  root: vault/org\n",
  "types.yaml": "- name: Team\n  prefix: TM\n  domain: org\n  label: Team\n",
  "relations.yaml": "- type: REPORTS_INTO\n  from: [Team]\n  to: [Team]\n  cardinality: many\n  vocabulary: composition\n",
};
const ENTITY = "TM-00000001-0001";

const temps: string[] = [];
const stores: Store[] = [];
afterEach(async () => {
  for (const store of stores.splice(0)) await store.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-feat030-"));
  temps.push(dir);
  return dir;
}

function workspace(yaml = "name: test\n"): string {
  const dir = tempDir();
  writeFileSync(join(dir, "workspace.yaml"), yaml);
  mkdirSync(join(dir, "model"));
  for (const [name, text] of Object.entries(MODEL)) writeFileSync(join(dir, "model", name), text);
  return dir;
}

async function open(yaml?: string): Promise<{ dir: string; store: Store }> {
  const dir = workspace(yaml);
  const store = await openStore(dir, loadModel(dir), OPTS);
  stores.push(store);
  await store.graph.writeNode({
    id: ENTITY,
    kind: "entity",
    layer: "core",
    type: "Team",
    state: "baseline",
    title: "Team",
    status: "active",
  });
  return { dir, store };
}

async function putNote(store: Store, id: string, path: string, over: { hub?: boolean; ignored?: boolean; status?: string } = {}): Promise<void> {
  await store.graph.writeNode({
    id,
    kind: "note",
    layer: "core",
    title: path,
    status: over.status ?? "active",
    created_at: "2026-11-01T00:00:00.000Z",
    ...(over.ignored ? { props: { ignored: true } } : {}),
    note: { path, note_kind: over.hub ? "hub" : "note" },
  });
}

async function link(store: Store, noteId: string, edgeId: string, closed = false): Promise<void> {
  await store.graph.writeEdge({
    id: edgeId,
    type: "DESCRIBES",
    from: noteId,
    to: ENTITY,
    layer: "core",
    confidence: 1,
    props: { role: "primary" },
  });
  if (closed) await store.graph.updateEdge(edgeId, { valid_to: "2026-11-24T01:00:00.000Z" });
}

describe("FEAT-030 per-folder enforcement", () => {
  it("AC-030.2: the default target is 0.95, a set value replaces it, and 19 of 20 meets it", () => {
    // covers: AC-030.2
    const plain = tempDir();
    writeFileSync(join(plain, "workspace.yaml"), "name: test\n");
    expect(readCoverageTarget(plain)).toBe(0.95);
    writeFileSync(join(plain, "workspace.yaml"), "name: test\ningest:\n  coverage_target: 0.5\n");
    expect(readCoverageTarget(plain)).toBe(0.5);
    writeFileSync(join(plain, "workspace.yaml"), "name: test\ningest:\n  coverage_target: 1.2\n");
    expect(() => readCoverageTarget(plain)).toThrow(/ingest.coverage_target/);
    writeFileSync(join(plain, "workspace.yaml"), "name: test\ningest:\n  coverage_target: high\n");
    expect(() => readCoverageTarget(plain)).toThrow(/ingest.coverage_target/);
    expect(meetsCoverageTarget(19, 20, 0.95)).toBe(true);
    expect(meetsCoverageTarget(18, 20, 0.95)).toBe(false);
    expect(meetsCoverageTarget(0, 0, 0.95)).toBe(true);
  });

  it("AC-030.10: a missing state file enforces nothing and a bad file fails the read", () => {
    // covers: AC-030.10
    const dir = tempDir();
    expect(readEnforcedFolders(dir)).toEqual([]);
    mkdirSync(join(dir, ".state"));
    writeFileSync(enforcedFoldersPath(dir), "{ not json\n");
    expect(() => readEnforcedFolders(dir)).toThrow(/cannot be parsed/);
    writeFileSync(enforcedFoldersPath(dir), `${JSON.stringify({ version: 2, folders: [] })}\n`);
    expect(() => readEnforcedFolders(dir)).toThrow(/version 1/);
  });

  it("AC-030.1: hubs are excluded, an ignored note is resolved, a child is separate, and a closed link is unresolved", async () => {
    // covers: AC-030.1
    expect(folderOf("loose.md")).toBe("");
    expect(folderOf("org/a.md")).toBe("org");
    expect(folderOf("org/team/a.md")).toBe("org/team");
    expect(folderOf("org\\a.md")).toBe("org");

    const { dir, store } = await open();
    await putNote(store, "NOTE-00000001-0001", "org/linked.md");
    await link(store, "NOTE-00000001-0001", "EDG-00000001-0001");
    await putNote(store, "NOTE-00000001-0002", "org/ignored.md", { ignored: true });
    await putNote(store, "NOTE-00000001-0003", "org/_org.md", { hub: true });
    await putNote(store, "NOTE-00000001-0004", "org/open.md");
    await putNote(store, "NOTE-00000001-0005", "org/closed.md");
    await link(store, "NOTE-00000001-0005", "EDG-00000001-0002", true);
    await putNote(store, "NOTE-00000001-0006", "org/team/child.md");
    await putNote(store, "NOTE-00000001-0007", "org/both.md", { ignored: true });
    await link(store, "NOTE-00000001-0007", "EDG-00000001-0003");
    await putNote(store, "NOTE-00000001-0008", "org/old.md", { status: "archived" });

    const org = await folderCoverage(store, dir, "org");
    expect(org).toMatchObject({ folder: "org", in_scope: 5, linked: 2, ignored: 2, unresolved: 2, coverage: 0.6, meets_target: false });
    const child = await folderCoverage(store, dir, "org/team");
    expect(child).toMatchObject({ folder: "org/team", in_scope: 1, linked: 0, ignored: 0, unresolved: 1, coverage: 0 });
    const rows = await coverageByFolder(store, dir);
    expect(rows.map((row) => row.folder)).toEqual(["org", "org/team"]);
  });

  it("AC-030.3: graduate writes a folder at the target and does not write a folder below it", async () => {
    // covers: AC-030.3
    const low = await open();
    await putNote(low.store, "NOTE-00000001-0001", "org/linked.md");
    await link(low.store, "NOTE-00000001-0001", "EDG-00000001-0001");
    await putNote(low.store, "NOTE-00000001-0002", "org/open.md");
    await expect(graduateFolder(low.store, low.dir, "org", () => "2026-11-24T12:00:00.000Z")).rejects.toThrow(/below ingest.coverage_target 0.95/);
    expect(existsSync(enforcedFoldersPath(low.dir))).toBe(false);

    const ready = await open();
    await putNote(ready.store, "NOTE-00000001-0001", "org/linked.md");
    await link(ready.store, "NOTE-00000001-0001", "EDG-00000001-0001");
    const record = await graduateFolder(ready.store, ready.dir, "org/", () => "2026-11-24T12:00:00.000Z");
    expect(record).toEqual({
      folder: "org",
      graduated_at: "2026-11-24T12:00:00.000Z",
      coverage: 1,
      note_ids: ["NOTE-00000001-0001"],
    });
    const doc = JSON.parse(readFileSync(enforcedFoldersPath(ready.dir), "utf8")) as { version: number; folders: Record<string, unknown>[] };
    expect(doc.version).toBe(1);
    expect(Object.keys(doc).sort()).toEqual(["folders", "version"]);
    expect(Object.keys(doc.folders[0] ?? {}).sort()).toEqual(["coverage", "folder", "graduated_at", "note_ids"]);
    expect(readFileSync(enforcedFoldersPath(ready.dir), "utf8")).not.toContain("linked.md");
    const yaml = parse(readFileSync(join(ready.dir, "workspace.yaml"), "utf8")) as { validation?: { enforced_folders?: string[] } };
    expect(yaml.validation?.enforced_folders).toEqual(["org"]);
  });

  it("AC-030.4: a second graduate keeps the first time and the note ids", async () => {
    // covers: AC-030.4
    const { dir, store } = await open();
    await putNote(store, "NOTE-00000001-0001", "org/linked.md");
    await link(store, "NOTE-00000001-0001", "EDG-00000001-0001");
    await graduateFolder(store, dir, "org", () => "2026-11-24T12:00:00.000Z");
    const before = readFileSync(enforcedFoldersPath(dir), "utf8");
    await putNote(store, "NOTE-00000001-0002", "org/later.md");
    const again = await graduateFolder(store, dir, "org", () => "2026-11-24T13:00:00.000Z");
    expect(again.graduated_at).toBe("2026-11-24T12:00:00.000Z");
    expect(again.note_ids).toEqual(["NOTE-00000001-0001"]);
    expect(readFileSync(enforcedFoldersPath(dir), "utf8")).toBe(before);
  });

  it("AC-030.5: an unlinked note in a folder that is not enforced is a warning and does not block", async () => {
    // covers: AC-030.5
    const { dir, store } = await open();
    await putNote(store, "NOTE-00000001-0001", "org/open.md");
    const findings = await folderFindings(store, dir);
    expect(findings).toEqual([
      expect.objectContaining({
        folder: "org",
        path: "org/open.md",
        note_id: "NOTE-00000001-0001",
        severity: "warning",
        code: "note.unlinked",
        blocks: false,
      }),
    ]);
    expect(findings.every((f) => f.severity !== "warning" || f.blocks === false)).toBe(true);
  });

  it("AC-030.6: a new unlinked note in a graduated folder is an error and blocks", async () => {
    // covers: AC-030.6
    const { dir, store } = await open();
    await putNote(store, "NOTE-00000001-0001", "org/linked.md");
    await link(store, "NOTE-00000001-0001", "EDG-00000001-0001");
    await graduateFolder(store, dir, "org", () => "2026-11-24T12:00:00.000Z");
    await putNote(store, "NOTE-00000001-0002", "org/new.md");
    await putNote(store, "NOTE-00000001-0003", "org/also-linked.md");
    await link(store, "NOTE-00000001-0003", "EDG-00000001-0002");
    const findings = await folderFindings(store, dir);
    expect(findings).toEqual([
      expect.objectContaining({
        path: "org/new.md",
        severity: "error",
        code: "note.unlinked",
        blocks: true,
      }),
    ]);
  });

  it("AC-030.7: an unlinked note from the graduation set stays a warning and does not block", async () => {
    // covers: AC-030.7
    const { dir, store } = await open("name: test\ningest:\n  coverage_target: 0.5\n");
    await putNote(store, "NOTE-00000001-0001", "org/linked.md");
    await link(store, "NOTE-00000001-0001", "EDG-00000001-0001");
    await putNote(store, "NOTE-00000001-0002", "org/open.md");
    await graduateFolder(store, dir, "org", () => "2026-11-24T12:00:00.000Z");
    const findings = await folderFindings(store, dir);
    expect(findings).toEqual([
      expect.objectContaining({
        path: "org/open.md",
        severity: "warning",
        code: "note.unlinked",
        blocks: false,
      }),
    ]);
    expect(findings.some((f) => f.severity === "error" || f.blocks)).toBe(false);
  });

  it("AC-030.8: a new ignored note and a new hub have no error", async () => {
    // covers: AC-030.8
    const { dir, store } = await open();
    await putNote(store, "NOTE-00000001-0001", "org/linked.md");
    await link(store, "NOTE-00000001-0001", "EDG-00000001-0001");
    await graduateFolder(store, dir, "org", () => "2026-11-24T12:00:00.000Z");
    await putNote(store, "NOTE-00000001-0002", "org/skip.md", { ignored: true });
    await putNote(store, "NOTE-00000001-0003", "org/_org.md", { hub: true });
    const findings = await folderFindings(store, dir);
    expect(findings).toEqual([]);
  });

  it("AC-030.9: notes in an excluded folder are out of scope and that folder cannot graduate", async () => {
    // covers: AC-030.9
    const { dir, store } = await open("name: test\nexcluded_folders: [secret]\n");
    await putNote(store, "NOTE-00000001-0001", "org/linked.md");
    await link(store, "NOTE-00000001-0001", "EDG-00000001-0001");
    await putNote(store, "NOTE-00000001-0002", "secret/open.md");
    await putNote(store, "NOTE-00000001-0003", "secret/nested/open.md");
    expect((await coverageByFolder(store, dir)).map((row) => row.folder)).toEqual(["org"]);
    expect(await folderCoverage(store, dir, "secret")).toMatchObject({ in_scope: 0, coverage: 1 });
    await expect(graduateFolder(store, dir, "secret")).rejects.toThrow(/cannot graduate/);
    await expect(graduateFolder(store, dir, ".hidden")).rejects.toThrow(/cannot graduate/);
    expect(await folderFindings(store, dir)).toEqual([]);
  });

  it("the commit gate blocks a new unlinked note and a Tier 1 error in an enforced folder", async () => {
    const { dir, store } = await open();
    const model = loadModel(dir);
    expect(await commitGateFindings(dir, model, store)).toEqual([]);
    await putNote(store, "NOTE-00000001-0001", "org/linked.md");
    await link(store, "NOTE-00000001-0001", "EDG-00000001-0001");
    await graduateFolder(store, dir, "org", () => "2026-11-24T12:00:00.000Z");
    await putNote(store, "NOTE-00000001-0002", "org/new.md");
    mkdirSync(join(dir, "vault", "org"), { recursive: true });
    mkdirSync(join(dir, "vault", "other"), { recursive: true });
    writeFileSync(join(dir, "vault", "org", "broken.md"), "---\nentity_id: TM-00000001-0099\nnote_kind: note\n---\n");
    writeFileSync(join(dir, "vault", "other", "loose.md"), "---\n---\n");
    const findings = await commitGateFindings(dir, model, store);
    expect(findings.some((finding) => finding.path === "org/new.md" && finding.blocks)).toBe(true);
    expect(findings.some((finding) => finding.path === "org/broken.md" && finding.blocks && finding.message.includes("Missing required"))).toBe(true);
    expect(findings.some((finding) => finding.path === "other/loose.md")).toBe(false);
  });
});
