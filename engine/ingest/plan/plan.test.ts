import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validate } from "../../api/schema.ts";
import { ingestOperations } from "../../api/ops/ingest.ts";
import { loadModel, type ModelLoadResult } from "../../model/load.ts";
import { openStore, type Store } from "../../store/index.ts";
import { parseNote } from "../parse.ts";
import { applyVault, defaultClassify, planVault, scanVault, type ClassifyFn } from "./index.ts";

const OPTS = { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 };
const temps: string[] = [];
const stores: Store[] = [];

afterEach(async () => {
  for (const store of stores.splice(0)) await store.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-feat023-"));
  temps.push(dir);
  return dir;
}

function gitRepo(dir: string): void {
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Ferry Tester");
  git("config", "user.email", "tester@ferry.example");
}

function put(root: string, path: string, text: string): void {
  const file = join(root, ...path.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const MODEL = {
  "domains.yaml": "- id: org\n  root: vault/org\n- id: systems\n  root: vault/systems\n",
  "types.yaml": [
    "- name: Team",
    "  prefix: TM",
    "  domain: org",
    "  label: Team",
    "  placement: teams",
    "- name: Role",
    "  prefix: RL",
    "  domain: org",
    "  label: Role",
    "  placement: roles",
    "- name: App",
    "  prefix: AP",
    "  domain: systems",
    "  label: Application",
    "  placement: apps",
  ].join("\n"),
  "relations.yaml": "- type: OWNED_BY\n  from: [App]\n  to: [Team]\n  cardinality: one\n  vocabulary: association\n",
};

const BRIDGE = `---
title: Bridge watch
note_kind: team
status: active
summary: Watches the span
entity_id: TM-11111111-2222
---

The watch keeps the span.
`;

const RELIEF = `---
title: Relief crew
---

The crew takes the next watch.
`;

const BOOKING = `---
title: Ticket desk
note_kind: system
status: active
summary: Sells crossings
owner: Ada
confidence: 0.2
tags:
  - ferry
  - ops
template: meeting
"template/kind": daily
related_entity_ids:
  - TM-11111111-2222
---

The desk sells crossings.
`;

const HUB = `---
title: Org
note_kind: hub
status: active
summary: The org domain
---

The org domain.
`;

const MISC = `---
title: Misc page
note_kind: note
status: active
summary: No single type
---

A page with no placement.
`;

const LOOSE = `---
title: Loose page
note_kind: note
status: active
summary: No domain
---

A page outside every domain.
`;

const OLD = `---
title: Old watch
note_kind: note
status: active
---

Old text.
`;

function writeVault(root: string): void {
  writeFileSync(join(root, "workspace.yaml"), "name: Ferry Test\nexcluded_folders: [private]\n");
  mkdirSync(join(root, "model"));
  for (const [name, text] of Object.entries(MODEL)) writeFileSync(join(root, "model", name), text);
  put(root, "vault/org/teams/bridge.md", BRIDGE);
  put(root, "vault/org/teams/relief.md", RELIEF);
  put(root, "vault/org/misc.md", MISC);
  put(root, "vault/org/bad.md", "---\n- not\n- a map\n---\nBody\n");
  put(root, "vault/org/_org.md", HUB);
  put(root, "vault/systems/booking.md", BOOKING);
  put(root, "vault/systems/photo.png", "not text");
  put(root, "vault/inbox/loose.md", LOOSE);
  put(root, "vault/private/secret.md", "secret\n");
  put(root, "vault/.obsidian/config.md", "hidden\n");
}

function readVaultFile(root: string, path: string): string {
  return readFileSync(join(root, "vault", ...path.split("/")), "utf8");
}

function responseOf(id: string) {
  const op = ingestOperations.find((item) => item.id === id);
  if (!op) throw new Error(`missing ${id}`);
  return op.response;
}

async function open(root: string): Promise<{ store: Store; model: ModelLoadResult }> {
  const model = loadModel(root);
  expect(model.valid).toBe(true);
  const store = await openStore(root, model, OPTS);
  stores.push(store);
  return { store, model };
}

const stub = (path: string, folder: string) => ({ path, folder, title: "A", front_matter: null, template_tags: [], entity_id: null });

describe("FEAT-023 scan, plan and apply", () => {
  it("AC-023.3: the default classifier uses the domain folder", () => {
    // covers: AC-023.3
    const model: ModelLoadResult = {
      valid: true,
      domains: [
        { id: "org", root: "vault/org" },
        { id: "systems", root: "vault/systems" },
      ],
      types: [],
      relations: [],
      unmapped: [],
      findings: [],
    };
    expect(defaultClassify(stub("org/a.md", "org"), model)).toEqual({
      domain: "org",
      confidence: 0.5,
      method: "folder",
      ambiguous: false,
      evidence: ["vault/org"],
    });
    expect(defaultClassify(stub("inbox/a.md", "inbox"), model)).toEqual({
      domain: null,
      confidence: 0,
      method: "folder",
      ambiguous: true,
      evidence: [],
    });
    const nested: ModelLoadResult = { ...model, domains: [{ id: "all", root: "vault" }, { id: "org", root: "vault/org" }] };
    expect(defaultClassify(stub("org/a.md", "org"), nested).domain).toBe("org");
  });

  it("AC-023.1: scan inventories notes and skips excluded folders", async () => {
    // covers: AC-023.1
    const root = tempDir();
    writeVault(root);
    const scan = await scanVault(root);
    expect(scan.notes.map((note) => note.path)).toEqual([
      "inbox/loose.md",
      "org/_org.md",
      "org/bad.md",
      "org/misc.md",
      "org/teams/bridge.md",
      "org/teams/relief.md",
      "systems/booking.md",
    ]);
    expect(scan.needs_text).toEqual(["systems/photo.png"]);
    const booking = scan.notes.find((note) => note.path === "systems/booking.md");
    expect(booking).toMatchObject({
      folder: "systems",
      parseable: true,
      has_front_matter: true,
      missing_keys: [],
      legacy_aliases: ["confidence"],
      entity_id: null,
      template_tags: ["ferry", "ops", "meeting", "template/kind"],
    });
    const relief = scan.notes.find((note) => note.path === "org/teams/relief.md");
    expect(relief?.missing_keys).toEqual(["note_kind", "status", "summary"]);
    expect(relief?.folder).toBe("org/teams");
    expect(scan.notes.find((note) => note.path === "org/teams/bridge.md")?.entity_id).toBe("TM-11111111-2222");
    expect(scan.notes.find((note) => note.path === "org/bad.md")?.parseable).toBe(false);
    expect(existsSync(join(root, ".state"))).toBe(false);
    expect(validate(responseOf("ingest.scan"), { scan })).toEqual([]);
  });

  it("AC-023.2 and AC-023.8 and AC-023.9: the plan is a dry-run diff with counts", async () => {
    // covers: AC-023.2
    // covers: AC-023.8
    // covers: AC-023.9
    const root = tempDir();
    writeVault(root);
    const before = readVaultFile(root, "systems/booking.md");
    const model = loadModel(root);
    const plan = await planVault(root, model);
    expect(readVaultFile(root, "systems/booking.md")).toBe(before);
    expect(existsSync(join(root, ".state"))).toBe(false);
    const booking = plan.notes.find((note) => note.path === "systems/booking.md");
    expect(booking).toMatchObject({
      status: "planned",
      ambiguous: false,
      domain: { value: "systems", confidence: 0.5, method: "folder", evidence: ["vault/systems"] },
      type: { value: "App", confidence: 0.5, method: "only-type" },
      placement: { value: "systems/apps/booking.md", method: "placement", evidence: ["placement:apps"] },
    });
    expect(booking?.diff).toEqual([
      { op: "add", key: "entity_id", to: expect.stringMatching(/^AP-[0-9a-f]{8}-[0-9a-f]{4}$/) },
      { op: "remove", key: "confidence", from: 0.2 },
    ]);
    expect(booking?.links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "primary", confidence: 0.5, evidence: ["systems/booking.md"], cross_domain: false }),
        expect.objectContaining({
          role: "supporting",
          to: "TM-11111111-2222",
          cross_domain: true,
          confidence: 1,
          evidence: ["related_entity_ids"],
        }),
      ]),
    );
    const relief = plan.notes.find((note) => note.path === "org/teams/relief.md");
    expect(relief).toMatchObject({ status: "planned", type: { value: "Team", method: "placement", confidence: 0.5 } });
    expect(plan.notes.find((note) => note.path === "org/misc.md")).toMatchObject({ status: "review", ambiguous: true, diff: [] });
    expect(plan.review).toEqual(["inbox/loose.md", "org/bad.md", "org/misc.md"]);
    expect(plan.counts).toEqual({
      by_folder: {
        inbox: { linked: 0, planned: 0, review: 1 },
        org: { linked: 0, planned: 0, review: 2 },
        "org/teams": { linked: 1, planned: 1, review: 0 },
        systems: { linked: 0, planned: 1, review: 0 },
      },
      by_domain: {
        "(none)": { linked: 0, planned: 0, review: 1 },
        org: { linked: 1, planned: 1, review: 2 },
        systems: { linked: 0, planned: 1, review: 0 },
      },
    });
    expect(validate(responseOf("ingest.plan"), { plan })).toEqual([]);
  });

  it("AC-023.10: a caller classify function replaces the folder default", async () => {
    // covers: AC-023.10
    const root = tempDir();
    put(root, "vault/inbox/loose.md", LOOSE);
    const model: ModelLoadResult = {
      valid: true,
      domains: [{ id: "systems", root: "vault/systems" }],
      types: [{ name: "App", prefix: "AP", domain: "systems", label: "Application" }],
      relations: [],
      unmapped: [],
      findings: [],
    };
    const plain = await planVault(root, model);
    expect(plain.notes[0]).toMatchObject({ status: "review", ambiguous: true, domain: { value: null, confidence: 0, method: "folder" } });
    const classify: ClassifyFn = () => ({ domain: "systems", confidence: 0.91, method: "caller", ambiguous: false, evidence: ["caller"] });
    const planned = await planVault(root, model, { classify });
    expect(planned.notes[0]).toMatchObject({
      status: "planned",
      domain: { value: "systems", confidence: 0.91, method: "caller", evidence: ["caller"] },
      type: { value: "App", method: "only-type" },
    });
  });

  it("AC-023.4, AC-023.5, AC-023.6, AC-023.8 and AC-023.12: apply writes only for a user", async () => {
    // covers: AC-023.4
    // covers: AC-023.5
    // covers: AC-023.6
    // covers: AC-023.8
    // covers: AC-023.12
    const root = tempDir();
    writeVault(root);
    gitRepo(root);
    put(root, "vault/org/teams/old.md", OLD);
    const { store, model } = await open(root);
    await store.graph.writeNode({
      id: "NOTE-abcdefab-cdef",
      kind: "note",
      layer: "core",
      title: "Old watch",
      confidence: 1,
      note: { path: "org/teams/old.md", note_kind: "note" },
    });
    await store.graph.updateNode("NOTE-abcdefab-cdef", { props: { ignored: true } });
    const unchanged = ["inbox/loose.md", "org/_org.md", "org/bad.md", "org/misc.md", "org/teams/bridge.md", "org/teams/old.md"];
    const before = new Map(unchanged.map((path) => [path, readVaultFile(root, path)]));
    const dry = await applyVault(root, model, store, { actor: "user" });
    const dryTrue = await applyVault(root, model, store, { actor: "user", dry_run: true });
    const agent = await applyVault(root, model, store, { actor: "agent", dry_run: false });
    expect(dry.applied).toBe(false);
    expect(dry.dry_run).toBe(true);
    expect(dryTrue.applied).toBe(false);
    expect(agent).toMatchObject({ applied: false, dry_run: false, held: "Apply waits for a person." });
    expect(existsSync(join(root, ".state", "ingest-batches.json"))).toBe(false);
    for (const path of unchanged) expect(readVaultFile(root, path)).toBe(before.get(path));

    const applied = await applyVault(root, model, store, { actor: "user", dry_run: false });
    expect(applied.applied).toBe(true);
    expect(applied.dry_run).toBe(false);
    expect(validate(responseOf("ingest.apply"), applied)).toEqual([]);
    for (const path of unchanged) expect(readVaultFile(root, path)).toBe(before.get(path));
    expect(existsSync(join(root, "vault/systems/booking.md"))).toBe(false);
    expect(existsSync(join(root, "vault/systems/apps/booking.md"))).toBe(true);

    const booking = parseNote("systems/apps/booking.md", readVaultFile(root, "systems/apps/booking.md"));
    expect(booking.front_matter).toMatchObject({ title: "Ticket desk", owner: "Ada", "template/kind": "daily" });
    expect(booking.front_matter?.confidence).toBeUndefined();
    expect(booking.front_matter?.entity_id).toMatch(/^AP-[0-9a-f]{8}-[0-9a-f]{4}$/);
    const relief = parseNote("org/teams/relief.md", readVaultFile(root, "org/teams/relief.md"));
    expect(relief.front_matter).toMatchObject({ title: "Relief crew", note_kind: "note", status: "active", summary: "Relief crew" });
    expect(relief.front_matter?.entity_id).toMatch(/^TM-[0-9a-f]{8}-[0-9a-f]{4}$/);

    const notes = (await store.graph.readQuery("MATCH (n:Note) RETURN n.path AS path, n.id AS id")) as { path: string; id: string }[];
    expect(notes.map((row) => row.path)).toEqual(expect.arrayContaining(["systems/apps/booking.md", "org/teams/relief.md", "org/teams/bridge.md", "org/_org.md"]));
    const entities = (await store.graph.readQuery("MATCH (n:Node) WHERE n.kind = 'entity' RETURN n.id AS id, n.title AS title")) as { id: string; title: string }[];
    expect(entities.map((row) => row.title).sort()).toEqual(["Bridge watch", "Relief crew", "Ticket desk"]);
    // AC-070.7: the plan showed the type score; the new entity is unrated, and the note has no confidence.
    expect((await store.graph.getNode(booking.front_matter?.entity_id as string))!.confidence).toBeNull();
    const bookingNote = notes.find((row) => row.path === "systems/apps/booking.md")!;
    expect((await store.graph.getNode(bookingNote.id))!.confidence).toBeNull();
    const edges = (await store.graph.readQuery(
      "MATCH (a:Note)-[e:DESCRIBES]->(b) WHERE e.valid_to IS NULL RETURN a.path AS path, b.id AS to, e.role AS role",
    )) as { path: string; to: string; role: string }[];
    expect(edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "org/teams/bridge.md", to: "TM-11111111-2222", role: "primary" }),
        expect.objectContaining({ path: "systems/apps/booking.md", to: "TM-11111111-2222", role: "supporting" }),
        expect.objectContaining({ path: "systems/apps/booking.md", to: booking.front_matter?.entity_id, role: "primary" }),
      ]),
    );
    expect(edges.some((edge) => edge.path === "org/_org.md")).toBe(false);

    const batches = JSON.parse(readFileSync(join(root, ".state", "ingest-batches.json"), "utf8")) as { id: string; files: string[]; commit: string; createdAt: string }[];
    expect(batches).toHaveLength(1);
    expect(batches[0]?.files).toEqual(expect.arrayContaining(["vault/org/teams/relief.md", "vault/systems/booking.md", "vault/systems/apps/booking.md"]));
    expect(batches[0]?.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(batches[0]?.id).toMatch(/^BATCH-[0-9a-f]{8}-[0-9a-f]{4}$/);
    expect(execFileSync("git", ["log", "-1", "--format=%B"], { cwd: root, encoding: "utf8" })).toContain(`CAI-Batch: ${batches[0]?.id}`);

    await applyVault(root, model, store, { actor: "user", dry_run: false });
    const again = JSON.parse(readFileSync(join(root, ".state", "ingest-batches.json"), "utf8")) as unknown[];
    expect(again).toHaveLength(1);
  });

  it("AC-023.7: apply by folder writes only that folder", async () => {
    // covers: AC-023.7
    const root = tempDir();
    writeVault(root);
    gitRepo(root);
    const reliefBefore = readVaultFile(root, "org/teams/relief.md");
    const { store, model } = await open(root);
    const applied = await applyVault(root, model, store, { actor: "user", dry_run: false, folder: "systems" });
    expect(applied.written).toEqual(["systems/apps/booking.md"]);
    expect(readVaultFile(root, "org/teams/relief.md")).toBe(reliefBefore);
    expect(parseNote("systems/apps/booking.md", readVaultFile(root, "systems/apps/booking.md")).front_matter?.entity_id).toMatch(/^AP-/);
    const batches = JSON.parse(readFileSync(join(root, ".state", "ingest-batches.json"), "utf8")) as { files: string[]; commit: string }[];
    expect(batches[0]?.files).toEqual(expect.arrayContaining(["vault/systems/booking.md", "vault/systems/apps/booking.md"]));
    expect(batches[0]?.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("AC-023.13: a linked note outside its domain root, of a type with no placement hint, is filed at that root", async () => {
    // covers: AC-023.13
    const root = tempDir();
    writeVault(root);
    writeFileSync(join(root, "model", "types.yaml"), `${MODEL["types.yaml"]}\n- name: Desk\n  prefix: DK\n  domain: systems\n  label: Desk\n`);
    const desk = (id: string) => `---\ntitle: Desk\nnote_kind: note\nstatus: active\nsummary: A desk\nentity_id: ${id}\n---\n\nBody.\n`;
    put(root, "vault/org/desk.md", desk("DK-11111111-2222"));
    put(root, "vault/systems/old/kept.md", desk("DK-33333333-4444"));
    const { store, model } = await open(root);
    const plan = await planVault(root, model, { store });
    expect(plan.notes.find((n) => n.path === "org/desk.md")).toMatchObject({ status: "linked", placement: { value: "systems/desk.md", method: "domain-root" } });
    expect(plan.notes.find((n) => n.path === "systems/old/kept.md")?.placement).toMatchObject({ value: "systems/old/kept.md", method: "path" });
    // A note that already sits under a domain root of a hinted type still follows its hint.
    expect(plan.notes.find((n) => n.path === "org/teams/bridge.md")?.placement.value).toBe("org/teams/bridge.md");
  });

  it("AC-023.15: a note already in its type's placement folder or a subfolder keeps its path; a note outside it is filed into it", async () => {
    // covers: AC-023.15
    const root = tempDir();
    writeVault(root);
    const team = (id: string) => `---\ntitle: Watch\nnote_kind: note\nstatus: active\nsummary: A watch\nentity_id: ${id}\n---\n\nBody.\n`;
    put(root, "vault/org/teams/north/harbor.md", team("TM-33333333-4444"));
    put(root, "vault/org/stray.md", team("TM-55555555-6666"));
    put(root, "vault/systems/apps/legacy/gate.md", "---\ntitle: Gate\n---\n\nThe gate app.\n");
    const plan = await planVault(root, loadModel(root));
    const placement = (path: string) => plan.notes.find((n) => n.path === path)?.placement;
    expect(placement("org/teams/north/harbor.md")).toMatchObject({ value: "org/teams/north/harbor.md", method: "path" });
    expect(placement("org/teams/bridge.md")).toMatchObject({ value: "org/teams/bridge.md", method: "path" });
    expect(placement("systems/apps/legacy/gate.md")).toMatchObject({ value: "systems/apps/legacy/gate.md", method: "path" });
    expect(placement("org/stray.md")).toMatchObject({ value: "org/teams/stray.md", method: "placement" });
    expect(placement("systems/booking.md")).toMatchObject({ value: "systems/apps/booking.md", method: "placement" });
  });

  it("AC-021.4: a note tagged cai/vault-only is ignored by the plan, not classified, and left unchanged by apply", async () => {
    // covers: AC-021.4
    const root = tempDir();
    writeVault(root);
    const text = "---\ntitle: Crew roster\ntags:\n  - roster\n  - cai/vault-only\n---\n\nNames.\n";
    put(root, "vault/org/teams/roster.md", text);
    gitRepo(root);
    const seen: string[] = [];
    const classify: ClassifyFn = async (note, model) => {
      seen.push(note.path);
      return defaultClassify(note, model);
    };
    const { store, model } = await open(root);
    const plan = await planVault(root, model, { store, classify });
    expect(plan.notes.find((n) => n.path === "org/teams/roster.md")).toMatchObject({ status: "ignored", entity_id: null, diff: [], links: [] });
    expect(seen).not.toContain("org/teams/roster.md");
    expect(plan.review).not.toContain("org/teams/roster.md");
    await applyVault(root, model, store, { actor: "user", dry_run: false, classify });
    expect(readVaultFile(root, "org/teams/roster.md")).toBe(text);
  });

  it("AC-023.14: plan and apply with paths select only those notes", async () => {
    // covers: AC-023.14
    const root = tempDir();
    writeVault(root);
    writeFileSync(join(root, "model", "types.yaml"), `${MODEL["types.yaml"]}\n- name: Desk\n  prefix: DK\n  domain: systems\n  label: Desk\n`);
    put(root, "vault/org/desk.md", "---\ntitle: Desk\nnote_kind: note\nstatus: active\nsummary: A desk\nentity_id: DK-11111111-2222\n---\n\nBody.\n");
    gitRepo(root);
    const before = { hub: readVaultFile(root, "org/_org.md"), relief: readVaultFile(root, "org/teams/relief.md"), booking: readVaultFile(root, "systems/booking.md") };
    const { store, model } = await open(root);
    const plan = await planVault(root, model, { store, paths: ["org/desk.md"] });
    expect(plan.notes.map((n) => n.path)).toEqual(["org/desk.md"]);
    const applied = await applyVault(root, model, store, { actor: "user", dry_run: false, paths: ["org/desk.md"] });
    expect(applied.written).toEqual(["systems/desk.md"]);
    expect(readVaultFile(root, "systems/desk.md")).toContain("entity_id: DK-11111111-2222");
    expect(existsSync(join(root, "vault", "org", "desk.md"))).toBe(false);
    expect(readVaultFile(root, "org/_org.md")).toBe(before.hub);
    expect(readVaultFile(root, "org/teams/relief.md")).toBe(before.relief);
    expect(readVaultFile(root, "systems/booking.md")).toBe(before.booking);
    expect((await store.graph.listNotes()).map((n) => n.path).sort()).toEqual(["systems/desk.md"]);
    const batches = JSON.parse(readFileSync(join(root, ".state", "ingest-batches.json"), "utf8")) as { files: string[] }[];
    expect(batches[0]?.files.sort()).toEqual(["vault/org/desk.md", "vault/systems/desk.md"]);
    await expect(planVault(root, model, { paths: ["../x.md"] })).rejects.toThrow("paths must stay inside the vault.");
  });
});
