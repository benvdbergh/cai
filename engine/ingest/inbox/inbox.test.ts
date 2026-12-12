// FEAT-029: classify files in the watched inbox. Temp vaults only. No company names.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { ApiError, validate } from "../../api/index.ts";
import { ingestInboxOperations } from "../../api/ops/ingest-inbox.ts";
import { readWorkspace } from "../../caid/index.ts";
import { inboxHandlers } from "../../caid/routes/ingest-inbox.ts";
import { listTools } from "../../../mcp/server.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import { type ClassifyFile, type InboxItem, listInbox, pasteInbox, watchFoldersFrom } from "./index.ts";

const temps: string[] = [];
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), "cai-inbox-"));
  temps.push(d);
  return d;
}

function put(root: string, path: string, text: string): void {
  const file = join(root, ...path.split("/"));
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);
}

function tree(root: string, rel = ""): string[] {
  const abs = rel === "" ? root : join(root, ...rel.split("/"));
  const out: string[] = [];
  for (const name of readdirSync(abs)) {
    const path = rel === "" ? name : `${rel}/${name}`;
    if (statSync(join(abs, name)).isDirectory()) out.push(...tree(root, path));
    else out.push(path);
  }
  return out.sort();
}

const user = { params: {}, query: {}, body: {}, actor: "user" as const };

function classifyByName(): ClassifyFile {
  return ({ path, text }) => ({
    domain: "ops",
    type: "Record",
    folder: "ops/records",
    entity: "REC-1",
    confidence: path.endsWith("high.md") ? 0.9 : path.endsWith("mid.md") ? 0.5 : 0.2,
    evidence: [`${path}#L1`, text.split("\n")[0] ?? ""],
  });
}

describe("FEAT-029 inbox classification", () => {
  it("AC-029.1: a text file in TO BE SORTED is an inbox item", async () => {
    // covers: AC-029.1
    const vault = tempDir();
    put(vault, "TO BE SORTED/note.md", "Sort this note.\n");
    put(vault, "TO BE SORTED/scan.pdf", "%PDF");
    put(vault, "TO BE SORTED/.hidden.md", "Skip this note.\n");
    put(vault, "keep/stay.md", "Leave this note.\n");
    const seen: string[] = [];
    const items = await listInbox({
      vaultRoot: vault,
      classify: (file) => {
        seen.push(file.path);
        if (file.path.endsWith(".pdf")) throw new Error("A non-text file was classified.");
        return { domain: "ops", type: "Record", folder: "ops/records", entity: "REC-1", confidence: 0.6, evidence: ["note"] };
      },
    });
    expect(items.map((i) => i.path)).toEqual(["TO BE SORTED/note.md"]);
    expect(seen).toEqual(["TO BE SORTED/note.md"]);
  });

  it("AC-029.2: the folder argument selects the watched folders", async () => {
    // covers: AC-029.2
    const vault = tempDir();
    put(vault, "Queue/one.md", "First note.\n");
    put(vault, "Other/two.txt", "Second note.\n");
    put(vault, "TO BE SORTED/three.md", "Third note.\n");
    const items = await listInbox({
      vaultRoot: vault,
      watchFolders: ["Queue", "Other"],
      classify: () => ({ domain: "ops", type: "Record", folder: "ops/records", entity: "REC-1", confidence: 0.5, evidence: ["line"] }),
    });
    expect(items.map((i) => i.path).sort()).toEqual(["Other/two.txt", "Queue/one.md"]);
  });

  it("AC-029.3: a parsed workspace document supplies the watched folders", async () => {
    // covers: AC-029.3
    const dir = tempDir();
    const vault = join(dir, "vault");
    mkdirSync(vault);
    writeFileSync(join(dir, "workspace.yaml"), "name: inbox-test\nfolders:\n  inbox: [Queue]\ningest:\n  watch_folders: [Other]\n");
    put(vault, "Queue/one.md", "Queued note.\n");
    put(vault, "Other/two.md", "Other note.\n");
    const doc = parse(readFileSync(join(dir, "workspace.yaml"), "utf8")) as unknown;
    expect(watchFoldersFrom(doc)).toEqual(["Queue"]);
    expect(watchFoldersFrom({ ingest: { watch_folders: ["Other"] } })).toEqual(["Other"]);
    expect(watchFoldersFrom({})).toEqual(["TO BE SORTED"]);
    expect(watchFoldersFrom({ folders: { inbox: "TO BE SORTED" } })).toEqual(["TO BE SORTED"]);
    const loaded = readWorkspace(dir);
    expect(JSON.stringify(loaded)).not.toContain("Queue");
    const items = await listInbox({
      vaultRoot: vault,
      workspace: doc,
      classify: () => ({ domain: "ops", type: "Record", folder: "ops/records", entity: "REC-1", confidence: 0.5, evidence: ["line"] }),
    });
    expect(items.map((i) => i.path)).toEqual(["Queue/one.md"]);
  });

  it("AC-029.4: an item shows the classifier result", async () => {
    // covers: AC-029.4
    const vault = tempDir();
    put(vault, "TO BE SORTED/note.md", "Sort this note.\n");
    const [item] = await listInbox({
      vaultRoot: vault,
      classify: ({ path, text }) => ({
        domain: "ops",
        type: "Record",
        folder: "ops/records",
        entity: "REC-1",
        confidence: 0.8,
        evidence: [`${path}#L1`, text.trim()],
      }),
    });
    expect(item).toEqual({
      path: "TO BE SORTED/note.md",
      domain: "ops",
      type: "Record",
      folder: "ops/records",
      entity: "REC-1",
      confidence: 0.8,
      evidence: ["TO BE SORTED/note.md#L1", "Sort this note."],
    });
  });

  it("AC-029.5: the list is ranked by confidence", async () => {
    // covers: AC-029.5
    const vault = tempDir();
    put(vault, "TO BE SORTED/mid.md", "Middle note.\n");
    put(vault, "TO BE SORTED/low.md", "Low note.\n");
    put(vault, "TO BE SORTED/high.md", "High note.\n");
    put(vault, "TO BE SORTED/also-mid.md", "Other middle note.\n");
    const items = await listInbox({ vaultRoot: vault, classify: classifyByName() });
    expect(items.map((i) => [i.path, i.confidence])).toEqual([
      ["TO BE SORTED/high.md", 0.9],
      ["TO BE SORTED/also-mid.md", 0.5],
      ["TO BE SORTED/mid.md", 0.5],
      ["TO BE SORTED/low.md", 0.2],
    ]);
  });

  it("AC-029.6: a list does not move files", async () => {
    // covers: AC-029.6
    const vault = tempDir();
    put(vault, "TO BE SORTED/note.md", "Sort this note.\n");
    put(vault, "keep/stay.md", "Leave this note.\n");
    const before = tree(vault);
    await listInbox({
      vaultRoot: vault,
      classify: () => ({ domain: "ops", type: "Record", folder: "ops/records", entity: "REC-1", confidence: 0.8, evidence: ["note"] }),
    });
    expect(tree(vault)).toEqual(before);
    expect(before).toEqual(["TO BE SORTED/note.md", "keep/stay.md"]);
    expect(existsSync(join(vault, "ops"))).toBe(false);
  });

  it("AC-029.7: pasted text becomes a markdown file and joins the list", async () => {
    // covers: AC-029.7
    const vault = tempDir();
    put(vault, "Queue/high.md", "High note.\n");
    const text = "A note to sort.\n";
    const items = await pasteInbox({
      vaultRoot: vault,
      watchFolders: ["Queue", "Other"],
      text,
      classify: classifyByName(),
    });
    const created = tree(vault).filter((p) => p.startsWith("Queue/paste-") && p.endsWith(".md"));
    expect(created).toHaveLength(1);
    expect(readFileSync(join(vault, ...created[0]!.split("/")), "utf8")).toBe(text);
    expect(tree(vault).some((p) => p.startsWith("Other/"))).toBe(false);
    expect(items.map((i) => i.path)).toContain(created[0]);
    expect(items[0]?.path).toBe("Queue/high.md");
    const handlers = inboxHandlers({ vaultRoot: vault, classify: classifyByName() });
    const listed = (await handlers["ingest.items.paste"]!({ ...user, body: { text: "Sort this note.\n" } })) as { items: InboxItem[] };
    const pasted = listed.items.find((i) => i.path.startsWith("TO BE SORTED/paste-"));
    expect(pasted?.path.endsWith(".md")).toBe(true);
    expect(readFileSync(join(vault, ...pasted!.path.split("/")), "utf8")).toBe("Sort this note.\n");
  });

  it("AC-029.8: GET /ingest/items returns the ranked list", async () => {
    // covers: AC-029.8
    const vault = tempDir();
    put(vault, "TO BE SORTED/low.md", "Low note.\n");
    put(vault, "TO BE SORTED/high.md", "High note.\n");
    const handlers = inboxHandlers({ vaultRoot: vault, classify: classifyByName() });
    const body = (await handlers["ingest.items.list"]!(user)) as { items: InboxItem[] };
    const op = ingestInboxOperations.find((o) => o.id === "ingest.items.list");
    expect(op?.method).toBe("GET");
    expect(op?.path).toBe("/ingest/items");
    expect(validate(op!.response, body)).toEqual([]);
    expect(body.items.map((i) => i.path)).toEqual(["TO BE SORTED/high.md", "TO BE SORTED/low.md"]);
    expect(body.items[0]).toMatchObject({ domain: "ops", type: "Record", folder: "ops/records", entity: "REC-1", confidence: 0.9 });
  });

  it("AC-029.9: blank text writes no file", async () => {
    // covers: AC-029.9
    const vault = tempDir();
    put(vault, "keep/stay.md", "Leave this note.\n");
    const before = tree(vault);
    await expect(pasteInbox({ vaultRoot: vault, text: "  \n", classify: classifyByName() })).rejects.toThrow(/empty/);
    const handlers = inboxHandlers({ vaultRoot: vault, classify: classifyByName() });
    await expect(handlers["ingest.items.paste"]!({ ...user, body: { text: "" } })).rejects.toBeInstanceOf(ApiError);
    await expect(handlers["ingest.items.paste"]!({ ...user, body: { text: " " } })).rejects.toMatchObject({ code: "bad-param" });
    expect(tree(vault)).toEqual(before);
  });

  it("AC-029.10: list_ingest_items is the read-only list tool", () => {
    // covers: AC-029.10
    const list = ingestInboxOperations.find((o) => o.id === "ingest.items.list");
    const paste = ingestInboxOperations.find((o) => o.id === "ingest.items.paste");
    expect(list?.tool).toMatchObject({ name: "list_ingest_items", readOnly: true });
    expect(paste?.tool).toBeUndefined();
    expect(paste).toMatchObject({ method: "POST", path: "/ingest/items" });
    const tools = listTools().filter((t) => t.name.endsWith("_ingest_items"));
    expect(tools.map((t) => t.name)).toEqual(["list_ingest_items"]);
    expect(tools[0]?.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(tools[0]?.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
    expect(tools[0]?.outputSchema).toBe(list?.response);
  });

  it("calls classifyNote when the route has no injected classifier", async () => {
    const vault = tempDir();
    put(vault, "TO BE SORTED/harbor.md", "Harbor watch.\n");
    const model: ModelLoadResult = {
      valid: true,
      domains: [{ id: "sort", root: "TO BE SORTED" }],
      types: [{ name: "Watch", prefix: "WH", domain: "sort", label: "Watch" }],
      relations: [],
      unmapped: [],
      findings: [],
    };
    const handlers = inboxHandlers({ vaultRoot: vault, model });
    const body = (await handlers["ingest.items.list"]!(user)) as { items: InboxItem[] };
    expect(body.items[0]).toMatchObject({ path: "TO BE SORTED/harbor.md", domain: "sort", folder: "TO BE SORTED" });
    expect(tree(vault)).toEqual(["TO BE SORTED/harbor.md"]);
  });
});
