// covers: AC-026.1, AC-026.2, AC-026.3, AC-026.4, AC-026.5, AC-026.7, AC-026.8, AC-026.9
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { validate } from "../../api/schema.ts";
import { feat026Operations, INGEST_BATCHES_LIST, INGEST_BATCHES_REVERT } from "../../api/feat-026.ts";
import { ingestBatchHandlers } from "../../caid/routes-026.ts";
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
  return ingestBatchHandlers({ workspaceDir: repo });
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
  it("records one commit and appends the batch file", () => {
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

    const record = recordIngestBatch(repo, { id: "batch-harbor", files: ["vault/inbox/harbor.md", "vault/ops/harbor.md"] });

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

  it("lists the batch file and an empty list when the file is absent", async () => {
    // covers: AC-026.2
    const repo = fixture();
    const listOp = feat026Operations.find((op) => op.id === INGEST_BATCHES_LIST)!;
    expect(await list(repo)).toEqual({ batches: [] });
    expect(validate(listOp.response, { batches: [] })).toEqual([]);

    const seeded: IngestBatchRecord = { id: "batch-old", files: ["vault/old.md"], commit: "abc123def", createdAt: "2026-11-24T00:00:00.000Z" };
    mkdirSync(join(repo, ".state"));
    writeFileSync(join(repo, ".state", "ingest-batches.json"), `${JSON.stringify([seeded])}\n`);
    expect(await list(repo)).toEqual({ batches: [seeded] });

    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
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
    const first = recordIngestBatch(repo, { id: "batch-harbor", files: ["vault/inbox/harbor.md", "vault/ops/harbor.md"] });
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    const second = recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });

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
    expect(readdirSync(join(repo, ".state"))).toEqual(["ingest-batches.json"]);
    expect(git(repo, "cat-file", "-t", first.commit)).toBe("commit");
    expect(git(repo, "rev-parse", "HEAD")).not.toBe(first.commit);
    const revertOp = feat026Operations.find((op) => op.id === INGEST_BATCHES_REVERT)!;
    expect(validate(revertOp.response, result)).toEqual([]);
  });

  it("refuses a revert when a later batch lists the same file", async () => {
    // covers: AC-026.4
    const repo = fixture();
    put(repo, "vault/ops/harbor.md", note("Harbor watch", "Harbor watch"));
    const first = recordIngestBatch(repo, { id: "batch-harbor", files: ["vault/ops/harbor.md"] });
    writeFileSync(join(repo, "vault", "ops", "harbor.md"), note("Harbor watch", "Harbor watch revised"));
    recordIngestBatch(repo, { id: "batch-revise", files: ["vault/ops/harbor.md"] });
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
    recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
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
    recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    await revert(repo, "batch-dock");
    const head = git(repo, "rev-parse", "HEAD");

    await expect(revert(repo, "batch-dock")).rejects.toMatchObject({ code: "conflict", status: 409 });

    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
    expect(listIngestBatches(repo)[0]?.revertedAt).toEqual(expect.any(String));
  });

  it("refuses a revert when a vault file has uncommitted changes", async () => {
    // covers: AC-026.8
    const repo = fixture();
    put(repo, "vault/ops/dock.md", note("Dock list", "Dock list"));
    recordIngestBatch(repo, { id: "batch-dock", files: ["vault/ops/dock.md"] });
    writeFileSync(join(repo, "README.md"), "Northwind fixture changed\n");
    const head = git(repo, "rev-parse", "HEAD");
    const file = readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8");

    await expect(revert(repo, "batch-dock")).rejects.toMatchObject({ code: "conflict", status: 409 });

    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
    expect(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8")).toBe(file);
    expect(readFileSync(join(repo, "README.md"), "utf8")).toBe("Northwind fixture changed\n");
  });

  it("refuses the CAI platform repository before Git runs", async () => {
    // covers: AC-026.9
    const dir = mkdtempSync(join(tmpdir(), "cai-platform-"));
    temps.push(dir);
    mkdirSync(join(dir, "blueprint"), { recursive: true });
    mkdirSync(join(dir, "engine", "caid"), { recursive: true });
    writeFileSync(join(dir, "blueprint", "00-product-core.md"), "marker\n");
    writeFileSync(join(dir, "engine", "caid", "service.ts"), "marker\n");

    expect(() => recordIngestBatch(dir, { id: "batch-platform", files: ["vault/note.md"] })).toThrow(IngestBatchError);
    try {
      recordIngestBatch(dir, { id: "batch-platform", files: ["vault/note.md"] });
    } catch (e) {
      expect(e).toMatchObject({ code: "conflict", message: "The CAI platform repository is not a workspace." });
    }
    await expect(revert(dir, "batch-platform")).rejects.toMatchObject({
      code: "conflict",
      message: "The CAI platform repository is not a workspace.",
    });
  });

  it("refuses a batch whose commit is null and changes nothing", () => {
    const repo = fixture();
    const head = git(repo, "rev-parse", "HEAD");
    const record = appendPendingBatch(repo, ["vault/inbox/pending.md"]);
    const before = readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8");
    expect(listIngestBatches(repo)).toEqual([expect.objectContaining({ id: record.id, commit: null, files: ["vault/inbox/pending.md"] })]);

    expect(() => revertIngestBatch(repo, record.id)).toThrow(IngestBatchError);
    try {
      revertIngestBatch(repo, record.id);
    } catch (e) {
      expect(e).toMatchObject({ code: "conflict", message: `Batch ${record.id} has no commit. Revert changes nothing.` });
    }

    expect(git(repo, "rev-parse", "HEAD")).toBe(head);
    expect(readFileSync(join(repo, ".state", "ingest-batches.json"), "utf8")).toBe(before);
  });
});
