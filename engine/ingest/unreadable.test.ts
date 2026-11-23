import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkVault } from "../../connectors/vault/index.ts";
import { loadModel } from "../model/load.ts";
import { openStore, type Store } from "../store/index.ts";
import { ingestVault } from "./index.ts";

// Running as root (CI containers) ignores file modes, so an unreadable file is simulated here:
// readFile throws EACCES for the paths in `blocked`, while lstat still sees a regular file.
const blocked = vi.hoisted(() => new Set<string>());
vi.mock("node:fs/promises", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs/promises")>();
  const readFile = ((path: Parameters<typeof fs.readFile>[0], ...rest: unknown[]) => {
    if (typeof path === "string" && blocked.has(path)) return Promise.reject(Object.assign(new Error(`EACCES: permission denied, open '${path}'`), { code: "EACCES" }));
    return (fs.readFile as (...a: unknown[]) => Promise<unknown>)(path, ...rest);
  }) as typeof fs.readFile;
  return { ...fs, default: { ...fs, readFile }, readFile };
});

const temps: string[] = [];
const stores: Store[] = [];
afterEach(async () => {
  blocked.clear();
  for (const s of stores.splice(0)) await s.close().catch(() => undefined);
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

function workspace(): string {
  const ws = mkdtempSync(join(tmpdir(), "cai-unreadable-"));
  temps.push(ws);
  writeFileSync(join(ws, "workspace.yaml"), "name: test\n");
  mkdirSync(join(ws, "model"));
  writeFileSync(join(ws, "model", "domains.yaml"), "- id: org\n  root: vault/org\n");
  writeFileSync(join(ws, "model", "types.yaml"), "- name: Team\n  prefix: TM\n  domain: org\n  label: Team\n");
  writeFileSync(join(ws, "model", "relations.yaml"), "[]\n");
  mkdirSync(join(ws, "vault"));
  return ws;
}

function put(root: string, path: string, text: string): void {
  const file = join(root, ...path.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const note = (title: string, body: string) => `---\ntitle: ${title}\nnote_kind: note\nstatus: active\nsummary: ${title}\n---\n\n# ${title}\n\n${body}\n`;

async function open(ws: string) {
  const model = loadModel(ws);
  const store = await openStore(ws, model, { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 });
  stores.push(store);
  return { store, model };
}

const statusOf = async (store: Store, path: string) =>
  (await store.graph.readQuery("MATCH (n:Note {path: $p}) RETURN n.status AS status", { p: path }))[0]?.status;

describe("unreadable vault files", () => {
  it("AC-013.5: the vault check reports a file it found but could not read, and does not list it", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/a.md", note("A", "alpha"));
    put(v, "org/b.md", note("B", "beta"));
    await (await checkVault(ws, { mode: "hash" })).save();
    blocked.add(join(v, "org", "a.md"));
    const full = await checkVault(ws, { mode: "hash", full: true });
    expect(full.unreadable).toEqual(["org/a.md"]);
    expect(full.changes.map((c) => c.path)).toEqual(["org/b.md"]);
    put(v, "org/a.md", note("A", "alpha revised at length"));
    const incremental = await checkVault(ws, { mode: "hash" });
    expect(incremental.unreadable).toEqual(["org/a.md"]);
    expect(incremental.changes).toEqual([]);
  });

  it("AC-013.5: the Git check reports an unreadable file and does not list it as deleted", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/a.md", note("A", "alpha"));
    put(v, "org/b.md", note("B", "beta"));
    const g = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: v });
    g("init", "-q");
    g("add", ".");
    g("commit", "-qm", "init");
    const first = await checkVault(ws);
    expect(first.mode).toBe("git");
    await first.save();
    blocked.add(join(v, "org", "a.md"));
    const full = await checkVault(ws, { full: true });
    expect(full.unreadable).toEqual(["org/a.md"]);
    expect(full.changes.map((c) => c.path)).toEqual(["org/b.md"]);
    put(v, "org/a.md", note("A", "alpha revised at length"));
    const incremental = await checkVault(ws);
    expect(incremental.unreadable).toEqual(["org/a.md"]);
    expect(incremental.changes).toEqual([]);
  });

  it("AC-013.5: a full check does not archive a note whose file is there but unreadable, and keeps the cursor", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/a.md", note("A", "alpha"));
    put(v, "org/b.md", note("B", "beta"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);
    const scan = readFileSync(join(ws, ".state", "cache", "vault-scan.json"), "utf8");

    blocked.add(join(v, "org", "a.md"));
    const report = await ingestVault(store, model, ws, { check: { full: true } });
    expect(report.full).toBe(true);
    expect(report.archived).toEqual([]);
    expect(report.findings).toEqual([expect.objectContaining({ path: "org/a.md", rule: "file.unreadable" })]);
    expect(await statusOf(store, "org/a.md")).toBe("active");
    expect(readFileSync(join(ws, ".state", "cache", "vault-scan.json"), "utf8")).toBe(scan);

    blocked.clear();
    const ok = await ingestVault(store, model, ws, { check: { full: true } });
    expect(ok.archived).toEqual([]);
    expect(ok.findings).toEqual([]);
    expect(await statusOf(store, "org/a.md")).toBe("active");
  });

  it("AC-013.5: an incremental check does not treat an edited, unreadable file as deleted", async () => {
    const ws = workspace();
    const v = join(ws, "vault");
    put(v, "org/a.md", note("A", "alpha"));
    const { store, model } = await open(ws);
    await ingestVault(store, model, ws);

    put(v, "org/a.md", note("A", "alpha revised at length"));
    blocked.add(join(v, "org", "a.md"));
    const failed = await ingestVault(store, model, ws);
    expect(failed.archived).toEqual([]);
    expect(failed.findings.map((f) => f.rule)).toEqual(["file.unreadable"]);
    expect(await statusOf(store, "org/a.md")).toBe("active");

    blocked.clear();
    const ok = await ingestVault(store, model, ws);
    expect(ok.updated).toEqual(["org/a.md"]);
  });
});
