// covers: AC-026.1, AC-026.2, AC-026.3, AC-026.4, AC-026.5, AC-026.7, AC-026.8, AC-026.9
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { validate } from "../../api/schema.ts";
import { ingestBatchOperations, INGEST_BATCHES_LIST, INGEST_BATCHES_REVERT } from "../../api/ops/ingest-batch.ts";
import { ingestBatchHandlers } from "../../caid/routes/ingest-batch.ts";
import { gateOperation } from "../../caid/dispatch.ts";
import { operation } from "../../api/index.ts";
import { AutonomyGate, readAutonomySettings } from "../../autonomy/index.ts";
import { appendPendingBatch, IngestBatchError, listIngestBatches, recordIngestBatch, revertIngestBatch, type IngestBatchRecord } from "./batch.ts";

const platform = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const platformHead = execFileSync("git", ["rev-parse", "HEAD"], { cwd: platform, encoding: "utf8" }).trim();
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

afterAll(() => {
  expect(execFileSync("git", ["rev-parse", "HEAD"], { cwd: platform, encoding: "utf8" }).trim()).toBe(platformHead);
});

function git(repo: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=Northwind Tester", "-c", "user.email=tester@northwind.example", "-c", "commit.gpgsign=false", ...args], {
    cwd: repo,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-batch-"));
  temps.push(dir);
  writeFileSync(join(dir, ".gitignore"), ".state/\n");
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.name", "Northwind Tester");
  git(dir, "config", "user.email", "tester@northwind.example");
  writeFileSync(join(dir, "README.md"), "Northwind fixture\n");
  git(dir, "add", "README.md", ".gitignore");
  git(dir, "commit", "-q", "-m", "Initial commit.");
  return dir;
}

function put(repo: string, path: string, text: string): void {
  const file = join(repo, ...path.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const note = (title: string, summary: string) =>
  `---\ntitle: ${title}\nnote_kind: note\nstatus: active\nsummary: ${summary}\n---\n\n# ${title}\n\nFictional harbor text.\n`;

function handlers(repo: string) {
  const autonomy = new AutonomyGate(readAutonomySettings({}), join(repo, ".state", "logs", "actions.jsonl"));
  const routes = ingestBatchHandlers({ workspaceDir: repo });
  return Object.fromEntries(Object.entries(routes).map(([id, route]) => [id, gateOperation(operation(id), route, autonomy)]));
}

const caller = { query: {}, body: {}, actor: "user" as const };

async function list(repo: string): Promise<{ batches: IngestBatchRecord[] }> {
  return handlers(repo)[INGEST_BATCHES_LIST]!({ ...caller, params: {} }) as Promise<{ batches: IngestBatchRecord[] }>;
}

async function revert(repo: string, id: string): Promise<{ batch: IngestBatchRecord }> {
  return handlers(repo)[INGEST_BATCHES_REVERT]!({ ...caller, params: { id } }) as Promise<{ batch: IngestBatchRecord }>;
}

function commitPaths(repo: string): string[] {
  const out = git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD");
  return out === "" ? [] : out.split("\n").sort();
}

describe("ingest batches (FEAT-026)", () => {
  it("records one commit and appends the batch file", async () => {
    // covers: AC-026.1
    const repo = fixture();
    put(repo, "vault/inbox/harbor.md", note("Harbor watch", "Harbor watch"));
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "Add the harbor note.");
    const target = join(repo, "vault", "ops", "harbor.md");
    mkdirSync(dirname(target), { recursive: true });
    renameSync(join(repo, "vault", "inbox", "harbor.md"), target);
    writeFileSync(target, note("Harbor watch", "Harbor watch note"));
    put(repo, "vault/other.md", note("Other berth", "Other berth"));

    const record = await recordIngestBatch(repo, { id: "batch-harbor", files: ["vault/inbox/harbor.md", "vault/ops/harbor.md"] });

    expect(record).toMatchObject({ id: "batch-harbor", files: ["vault/inbox/harbor.md", "vault/ops/harbor.md"] });
    expect(record.commit).toMatch(/^[0-9a-f]{7,64}$/);
    expect(Number.isNaN(Date.parse(record.createdAt))).toBe(false);
    expect(record.revertedAt).toBeUndefined();
    expect(git(repo, "log", "-1", "--format=%B")).toContain("CAI-Batch: batch-harbor");
    expect(commitPaths(repo)).toEqual(["vault/inbox/harbor.md", "vault/ops/harbor.md"]);
    expect(existsSync(target)).toBe(true);
    expect(existsSync(join(repo, "vault", "inbox", "harbor.md"))).toBe(false);
    expect(readFileSync(target, "utf8")).toContain("summary: Harbor watch note");
    expect(JSON.parse(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8"))).toEqual([record]);
    expect(git(repo, "status", "--porcelain")).toContain("vault/other.md");
  });

  it("runs Git without blocking the event loop, and two batches started together commit one after the other", async () => {
    const repo = fixture();
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    put(repo, "vault/ops/berth.md", note("Berth list", "Berth list"));
    let ticks = 0;
    const timer = setInterval(() => ticks++, 1);
    try {
      const [dock, berth] = await Promise.all([
        recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] }),
        recordIngestBatch(repo, { id: "batch-berth", files: ["vault/ops/berth.md"] }),
      ]);
      expect(git(repo, "rev-parse", "HEAD")).toBe(berth.commit);
      expect(git(repo, "rev-parse", "HEAD^")).toBe(dock.commit);
    } finally {
      clearInterval(timer);
    }
    expect(ticks).toBeGreaterThan(0);
    expect(listIngestBatches(repo).map((batch) => batch.id)).toEqual(["batch-dock", "batch-berth"]);
    expect(git(repo, "status", "--porcelain", "--", "vault")).toBe("");
  });

  it("lists the batch file and an empty list when the file is absent", async () => {
    // covers: AC-026.2
    const repo = fixture();
    const listOp = ingestBatchOperations.find((op) => op.id === INGEST_BATCHES_LIST)!;
    expect(await list(repo)).toEqual({ batches: [] });
    expect(validate(listOp.response, { batches: [] })).toEqual([]);

    const seeded: IngestBatchRecord = { id: "batch-old", files: ["vault/old.md"], commit: "abc123def", createdAt: "2026-11-24T00:00:00.000Z" };
    mkdirSync(join(repo, ".state"));
    writeFileSync(join(repo, ".state", "ingest-batches.json"), `${JSON.stringify([seeded])}\n`);
    expect(await list(repo)).toEqual({ batches: [seeded] });

    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    const body = await list(repo);
    expect(body.batches.map((batch) => batch.id)).toEqual(["batch-old", "batch-dock"]);
    expect(body.batches[0]).toEqual(seeded);
    expect(validate(listOp.response, body)).toEqual([]);
    expect(listIngestBatches(repo)[1]?.files).toEqual(["vault/ops/dock.md"]);
  });

  it("reverts an earlier batch when a later batch uses other files", async () => {
    // covers: AC-026.3
    const repo = fixture();
    put(repo, "vault/inbox/harbor.md", note("Harbor watch", "Harbor watch"));
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "Add the harbor note.");
    const harbor = join(repo, "vault", "ops", "harbor.md");
    mkdirSync(dirname(harbor), { recursive: true });
    renameSync(join(repo, "vault", "inbox", "harbor.md"), harbor);
    writeFileSync(harbor, note("Harbor watch", "Harbor watch note"));
    const first = await recordIngestBatch(repo, { id: "batch-harbor", files: ["vault/inbox/harbor.md", "vault/ops/harbor.md"] });
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    const second = await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });

    const result = await revert(repo, "batch-harbor");

    expect(result.batch.revertedAt).toEqual(expect.any(String));
    expect(result.batch.commit).toBe(first.commit);
    expect(existsSync(join(repo, "vault", "inbox", "harbor.md"))).toBe(true);
    expect(readFileSync(join(repo, "vault", "inbox", "harbor.md"), "utf8")).toContain("summary: Harbor watch");
    expect(existsSync(harbor)).toBe(false);
    expect(readFileSync(join(repo, "vault", "ops", "dock.md"), "utf8")).toContain("summary: Dock list");
    const stored = listIngestBatches(repo);
    expect(stored[0]?.revertedAt).toBe(result.batch.revertedAt);
    expect(stored[1]).toEqual(second);
    // Revert writes only the batch file, plus the autonomy action log of the gated call (FEAT-006).
    expect(readdirSync(join(repo, ".state")).sort()).toEqual(["ingest-batches.json", "logs"]);
    expect(readdirSync(join(repo, ".state", "logs"))).toEqual(["actions.jsonl"]);
    expect(git(repo, "cat-file", "-t", first.commit)).toBe("commit");
    expect(git(repo, "rev-parse", "HEAD")).not.toBe(first.commit);
    const revertOp = ingestBatchOperations.find((op) => op.id === INGEST_BATCHES_REVERT)!;
    expect(validate(revertOp.response, result)).toEqual([]);
  });

  it("refuses a revert when a later batch lists the same file", async () => {
    // covers: AC-026.4
    const repo = fixture();
    put(repo, "vault/ops/harbor.md", note("Harbor watch", "Harbor watch"));
    const first = await recordIngestBatch(repo, { id: "batch-harbor", files: ["vault/ops/harbor.md"] });
    writeFileSync(join(repo, "vault", "ops", "harbor.md"), note("Harbor watch", "Harbor watch revised"));
    await recordIngestBatch(repo, { id: "batch-revise", files: ["vault/ops/harbor.md"] });
    const head = git(repo, "rev-parse", "HEAD");
    const file = readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8");
    const text = readFileSync(join(repo, "vault", "ops", "harbor.md"), "utf8");

    await expect(revert(repo, "batch-harbor")).rejects.toMatchObject({ code: "conflict", status: 409 });

    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
    expect(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8")).toBe(file);
    expect(readFileSync(join(repo, "vault", "ops", "harbor.md"), "utf8")).toBe(text);
    expect(first.revertedAt).toBeUndefined();

    await revert(repo, "batch-revise");
    const blocked = git(repo, "rev-parse", "HEAD");
    await expect(revert(repo, "batch-harbor")).rejects.toMatchObject({ code: "conflict", status: 409 });
    expect(git(repo, "rev-parse", "HEAD")).toBe(blocked);
    expect(listIngestBatches(repo).find((batch) => batch.id === "batch-harbor")?.revertedAt).toBeUndefined();
  });

  it("returns not-found for an unknown batch and leaves the repository", async () => {
    // covers: AC-026.5
    const repo = fixture();
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    const head = git(repo, "rev-parse", "HEAD");
    const file = readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8");

    await expect(revert(repo, "batch-missing")).rejects.toMatchObject({ code: "not-found", status: 404 });

    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
    expect(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8")).toBe(file);
  });

  it("refuses a second revert and keeps the revert commit", async () => {
    // covers: AC-026.7
    const repo = fixture();
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    await revert(repo, "batch-dock");
    const head = git(repo, "rev-parse", "HEAD");

    await expect(revert(repo, "batch-dock")).rejects.toMatchObject({ code: "conflict", status: 409 });

    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
    expect(listIngestBatches(repo)[0]?.revertedAt).toEqual(expect.any(String));
  });

  it("refuses a revert when a vault file has uncommitted changes", async () => {
    // covers: AC-026.8
    const repo = fixture();
    put(repo, "vault/ops/berth.md", note("Berth list", "Berth list"));
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "Add the berth note.");
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    writeFileSync(join(repo, "vault", "ops", "berth.md"), note("Berth list", "Berth list changed"));
    const head = git(repo, "rev-parse", "HEAD");
    const file = readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8");

    await expect(revert(repo, "batch-dock")).rejects.toMatchObject({ code: "conflict", status: 409 });

    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
    expect(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8")).toBe(file);
    expect(readFileSync(join(repo, "vault", "ops", "berth.md"), "utf8")).toContain("Berth list changed");
  });

  it("reverts when only a workspace file outside the vault has changes", async () => {
    // covers: AC-026.8
    const repo = fixture();
    writeFileSync(join(repo, "workspace.yaml"), "name: northwind\n");
    git(repo, "add", "workspace.yaml");
    git(repo, "commit", "-q", "-m", "Add the workspace file.");
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    writeFileSync(join(repo, "workspace.yaml"), "name: northwind\nvalidation:\n  enforced_folders: [ops]\n");
    writeFileSync(join(repo, "README.md"), "Northwind fixture changed\n");

    const result = await revert(repo, "batch-dock");

    expect(result.batch.revertedAt).toEqual(expect.any(String));
    expect(existsSync(join(repo, "vault", "ops", "dock.md"))).toBe(false);
    expect(readFileSync(join(repo, "workspace.yaml"), "utf8")).toContain("enforced_folders");
  });

  it("normalizes batch paths from the file, and a later directory entry blocks the revert", async () => {
    const repo = fixture();
    put(repo, "vault/ops/harbor.md", note("Harbor watch", "Harbor watch"));
    const first = await recordIngestBatch(repo, { id: "batch-harbor", files: ["vault/ops/harbor.md"] });
    const stored = JSON.parse(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8")) as IngestBatchRecord[];
    const edited = [
      { ...stored[0]!, files: ["vault/./ops//harbor.md"] },
      { id: "batch-dir", files: ["vault\\ops\\"], commit: first.commit, createdAt: "2026-11-28T00:00:00.000Z" },
    ];
    writeFileSync(join(repo, ".state", "ingest-batches.json"), `${JSON.stringify(edited)}\n`);

    expect(listIngestBatches(repo).map((batch) => batch.files)).toEqual([["vault/ops/harbor.md"], ["vault/ops"]]);
    await expect(revert(repo, "batch-harbor")).rejects.toMatchObject({ code: "conflict", message: expect.stringContaining("later batch batch-dir") });

    writeFileSync(join(repo, ".state", "ingest-batches.json"), `${JSON.stringify([{ ...stored[0]!, files: ["../outside.md"] }])}\n`);
    expect(() => listIngestBatches(repo)).toThrow(/Batch record 0/);
  });

  it("ignores GIT_DIR, GIT_WORK_TREE and GIT_INDEX_FILE from the environment", async () => {
    const repo = fixture();
    const other = fixture();
    const otherHead = git(other, "rev-parse", "HEAD");
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    const saved = { GIT_DIR: process.env.GIT_DIR, GIT_WORK_TREE: process.env.GIT_WORK_TREE, GIT_INDEX_FILE: process.env.GIT_INDEX_FILE };
    process.env.GIT_DIR = join(other, ".git");
    process.env.GIT_WORK_TREE = repo;
    process.env.GIT_INDEX_FILE = join(other, ".git", "index");
    let record: IngestBatchRecord;
    try {
      record = await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    expect(git(repo, "rev-parse", "HEAD")).toBe(record.commit);
    expect(git(other, "rev-parse", "HEAD")).toBe(otherHead);
  });

  it("runs the batch commit without the workspace hooks", async () => {
    const repo = fixture();
    const hooks = join(repo, "hooks");
    mkdirSync(hooks);
    writeFileSync(join(hooks, "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    git(repo, "config", "core.hooksPath", hooks);
    put(repo, "vault/ops/probe.md", note("Probe", "Probe"));
    git(repo, "add", "vault/ops/probe.md");
    expect(() => git(repo, "commit", "-q", "-m", "Probe the hook.")).toThrow();
    git(repo, "reset", "-q");
    rmSync(join(repo, "vault", "ops", "probe.md"));
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));

    const record = await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });

    expect(git(repo, "rev-parse", "HEAD")).toBe(record.commit);
  });

  it("keeps the revert commit and reports the failure when the batch file cannot be written", async () => {
    const repo = fixture();
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    const head = git(repo, "rev-parse", "HEAD");
    const file = readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8");
    mkdirSync(join(repo, ".state", `ingest-batches.json.${process.pid}.tmp`));

    await expect(revert(repo, "batch-dock")).rejects.toMatchObject({ code: "conflict", message: expect.stringContaining("reverts batch batch-dock") });

    expect(git(repo, "rev-parse", "HEAD^")).toBe(head);
    expect(existsSync(join(repo, "vault", "ops", "dock.md"))).toBe(false);
    expect(git(repo, "status", "--porcelain", "--", "vault")).toBe("");
    expect(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8")).toBe(file);
  });

  it("keeps the batch commit when the batch file cannot be written", async () => {
    const repo = fixture();
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    mkdirSync(join(repo, ".state", `ingest-batches.json.${process.pid}.tmp`), { recursive: true });

    await expect(recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] })).rejects.toThrow(/holds batch batch-dock/);

    expect(git(repo, "log", "-1", "--format=%B")).toContain("CAI-Batch: batch-dock");
    expect(existsSync(join(repo, "vault", "ops", "dock.md"))).toBe(true);
  });

  it("says Nothing changed only when Git left HEAD and the vault as they were", async () => {
    const repo = fixture();
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    await recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    const head = git(repo, "rev-parse", "HEAD");
    writeFileSync(join(repo, ".git", "index.lock"), "");

    await expect(revert(repo, "batch-dock")).rejects.toMatchObject({ code: "conflict", message: "Git cannot revert that batch. Nothing changed." });

    rmSync(join(repo, ".git", "index.lock"));
    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
  });

  it("refuses the CAI platform repository before Git runs", async () => {
    // covers: AC-026.9
    const dir = mkdtempSync(join(tmpdir(), "cai-platform-"));
    temps.push(dir);
    mkdirSync(join(dir, "blueprint"), { recursive: true });
    mkdirSync(join(dir, "engine", "caid"), { recursive: true });
    writeFileSync(join(dir, "blueprint", "00-product-core.md"), "marker\n");
    writeFileSync(join(dir, "engine", "caid", "service.ts"), "marker\n");

    await expect(recordIngestBatch(dir, { id: "batch-platform", files: ["vault/note.md"] })).rejects.toThrow(IngestBatchError);
    await expect(recordIngestBatch(dir, { id: "batch-platform", files: ["vault/note.md"] })).rejects.toMatchObject({
      code: "conflict",
      message: "The CAI platform repository is not a workspace.",
    });
    await expect(revert(dir, "batch-platform")).rejects.toMatchObject({
      code: "conflict",
      message: "The CAI platform repository is not a workspace.",
    });
  });

  it("refuses a batch whose commit is null and changes nothing", async () => {
    const repo = fixture();
    const head = git(repo, "rev-parse", "HEAD");
    const record = appendPendingBatch(repo, ["vault/inbox/pending.md"]);
    const before = readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8");
    expect(listIngestBatches(repo)).toEqual([expect.objectContaining({ id: record.id, commit: null, files: ["vault/inbox/pending.md"] })]);

    await expect(revertIngestBatch(repo, record.id)).rejects.toMatchObject({
      code: "conflict",
      message: `Batch ${record.id} has no commit. Revert changes nothing.`,
    });

    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
    expect(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8")).toBe(before);
  });
});
