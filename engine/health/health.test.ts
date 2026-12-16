// Health checks (FEAT-050). The checks read a loaded context, so these tests run them on an
// in-memory graph: no database, no network. GET /health on a real store is in engine/api/api.test.ts.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { BUILTIN_CHECKS } from "../../checks/index.ts";
import { DEFAULT_GRAPH_SETTINGS } from "../graph/settings.ts";
import { DOMAINS, RELATIONS, TYPES } from "../graph/testing.ts";
import { loadModel } from "../model/load.ts";
import { operation, validate } from "../api/index.ts";
import type { Store, StoredEdge, StoredNode } from "../store/index.ts";
import { CHECK_IDS, HealthConfigError, HealthError, readHealthSettings, readTrend, runHealthChecks } from "./index.ts";
import type { HealthReport } from "./types.ts";

const NOW = new Date("2026-12-09T12:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

function node(over: Partial<StoredNode> & { id: string }): StoredNode {
  return {
    kind: "entity",
    layer: "core",
    type: "Node",
    type_label: null,
    domain: null,
    state: null,
    title: over.id,
    summary: null,
    aliases: [],
    confidence: 1,
    status: "active",
    evidence: [],
    created_by: null,
    created_at: ago(1),
    last_modified: ago(1),
    last_seen: null,
    use_count: 0,
    priority: null,
    props: {},
    ...over,
  };
}

const PREFIX: Record<string, [string, string]> = { TM: ["Team", "org"], AP: ["App", "systems"], PR: ["Process", "processes"], DO: ["DataObject", "data"] };
function entity(id: string, over: Partial<StoredNode> = {}): StoredNode {
  const [type, domain] = PREFIX[id.split("-")[0]!]!;
  return node({ id, type, domain, state: "baseline", ...over });
}
function note(id: string, path: string, over: Partial<StoredNode> = {}, fm: Record<string, unknown> | null = null): StoredNode {
  return node({ id, kind: "note", type: "Note", title: path, ...over, props: { path, note_kind: fm?.note_kind ?? "note", ...(fm ? { front_matter: fm } : {}), ...over.props } });
}
function edge(id: string, type: string, from: string, to: string, over: Partial<StoredEdge> = {}): StoredEdge {
  return { id, type, from, to, layer: "core", state: "baseline", confidence: 0.9, status: null, valid_from: null, valid_to: null, recorded_at: null, evidence: ["note"], created_by: null, props: {}, ...over };
}

/** A Store whose graph serves these rows; typed tables mirror the generic rows unless `typed` overrides them. */
function fakeStore(nodes: StoredNode[], edges: StoredEdge[], typed: { drop?: string[]; title?: Record<string, string> } = {}): Store {
  const keep = (id: string) => !typed.drop?.includes(id);
  const graph = {
    findNodes: async () => nodes,
    findEdges: async () => edges,
    typedNodeRows: async (table: string) =>
      nodes
        .filter((x) => (table === "Note" ? x.kind === "note" : table === "Source" ? x.kind === "source" : x.kind === "entity" && x.layer === "core" && x.type === table))
        .filter((x) => keep(x.id))
        .map((x) => ({ id: x.id, title: typed.title?.[x.id] ?? x.title, status: x.status, state: x.state, domain: x.domain })),
    typedEdgeRows: async (relation: string) =>
      edges
        .filter((x) => x.layer === "core" && x.type === relation && keep(x.id))
        .map((x) => ({ id: x.id, from: x.from, to: x.to, status: x.status, state: x.state, valid_to: x.valid_to })),
  };
  return { graph, vectors: {}, backup: async () => undefined, close: async () => undefined } as unknown as Store;
}

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function workspace(yaml = "name: health-test\nconnectors:\n  vault:\n    root: vault\n", files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-health-"));
  dirs.push(dir);
  mkdirSync(join(dir, "model", "viewpoints"), { recursive: true });
  mkdirSync(join(dir, "vault"), { recursive: true });
  writeFileSync(join(dir, "model", "domains.yaml"), DOMAINS);
  writeFileSync(join(dir, "model", "types.yaml"), TYPES);
  writeFileSync(join(dir, "model", "relations.yaml"), RELATIONS);
  writeFileSync(join(dir, "workspace.yaml"), yaml);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

async function run(dir: string, store: Store, extra: { domain?: string; workspace?: unknown; now?: Date } = {}): Promise<HealthReport> {
  const doc = extra.workspace ?? {};
  return runHealthChecks({
    store,
    model: loadModel(dir),
    workspaceDir: dir,
    workspace: doc,
    graph: DEFAULT_GRAPH_SETTINGS,
    settings: readHealthSettings(doc, CHECK_IDS),
    now: extra.now ?? NOW,
    ...(extra.domain ? { domain: extra.domain } : {}),
  });
}

const check = (r: HealthReport, id: string) => r.checks.find((c) => c.id === id)!;
const texts = (r: HealthReport, id: string) => check(r, id).problems.map((p) => p.text);

describe("FEAT-050 health checks", () => {
  it("AC-050.1: the 21 built-in checks of 01 run on an empty workspace, each scoring 100 ok, with no Engine hygiene check", async () => {
    expect(CHECK_IDS).toEqual([
      "note-coverage",
      "domain-placement",
      "hierarchy-drift",
      "inbox-age",
      "front-matter-validity",
      "dangling-references",
      "cardinality-conflicts",
      "viewpoint-validity",
      "projection-in-sync",
      "expectations",
      "question-readiness",
      "orphan-nodes",
      "edges-missing-evidence",
      "unmapped-relations",
      "low-confidence-edges",
      "staleness",
      "source-freshness",
      "source-link-integrity",
      "duplicate-detection",
      "working-duplicates",
      "promotion-backlog",
    ]);
    const r = await run(workspace(), fakeStore([], []));
    // MENTIONS in the test model has no vocabulary term, so only Unmapped relations has a problem.
    expect(r.checks.filter((c) => c.id !== "unmapped-relations").every((c) => c.score === 100 && c.band === "ok")).toBe(true);
    expect(check(r, "unmapped-relations").problems.map((p) => p.text)).toEqual(["Relation MENTIONS has no vocabulary term."]);
    expect(validate(operation("health.get").response, JSON.parse(JSON.stringify(r)))).toEqual([]);
  });

  it("AC-070.16, AC-070.18: expectations count every current edge by default; a minimum leaves weak and unrated edges out; the health check counts unrated edges", async () => {
    const yaml = (extra: string) => `- id: app-owned\n  for: App\n  path: [OWNED_BY]\n  to: Team\n  min: 1\n${extra}`;
    const nodes = [entity("TM-1"), entity("AP-1"), entity("AP-2"), entity("AP-3")];
    const edges = [
      edge("EDG-1", "OWNED_BY", "AP-1", "TM-1", { confidence: 0.2 }),
      edge("EDG-2", "OWNED_BY", "AP-2", "TM-1", { confidence: null }),
      edge("EDG-3", "OWNED_BY", "AP-3", "TM-1", { confidence: 0.9 }),
    ];
    const all = await run(workspace(undefined, { "model/expectations.yaml": yaml("") }), fakeStore(nodes, edges));
    expect(texts(all, "expectations")).toEqual([]);
    const strict = await run(workspace(undefined, { "model/expectations.yaml": yaml("  min_confidence: 0.5\n") }), fakeStore(nodes, edges));
    expect(texts(strict, "expectations")).toEqual([
      "AP-1 reaches fewer than 1 Team along OWNED_BY (expectation app-owned).",
      "AP-2 reaches fewer than 1 Team along OWNED_BY (expectation app-owned).",
    ]);
    expect(texts(all, "low-confidence-edges")).toEqual(["AP-1 OWNED_BY TM-1 has confidence 0.2, below 0.7.", "AP-2 OWNED_BY TM-1 is not rated."]);
  });

  it("AC-050.2: each check returns a score from 0 to 100 and the offending nodes", async () => {
    const dir = workspace(undefined, {
      "vault/TO BE SORTED/old.md": "old",
      "vault/TO BE SORTED/new.md": "new",
      "vault/systems/exists.pdf": "x",
      "model/expectations.yaml": "- id: app-owned\n  for: App\n  path: [OWNED_BY]\n  to: Team\n  min: 1\n  min_confidence: 0.7\n",
      "model/viewpoints/apps.yaml": "id: apps\nquestion: Who owns each app?\nexpectations: [app-owned]\ntypes: [App, Robot]\nnodes: [AP-1, AP-404]\n",
    });
    utimesSync(join(dir, "vault", "TO BE SORTED", "old.md"), new Date(ago(30)), new Date(ago(30)));
    const nodes = [
      entity("TM-1"),
      entity("TM-2", { aliases: ["Team one"] }),
      entity("TM-3", { title: "Team One" }),
      entity("AP-1"),
      entity("AP-2"),
      entity("AP-3", { title: "Lonely app" }),
      entity("PR-1"),
      node({ id: "MEM-1", layer: "working", type: "idea", title: "team one" }),
      node({ id: "MEM-2", layer: "working", type: "idea", title: "Fresh idea", evidence: ["a", "b"], props: { promotion_proposal: { type: "App", confidence: 0.8 } } }),
      note("NOTE-1", "systems/ap1.md", { domain: "systems" }, { title: "a", note_kind: "entity", status: "active", summary: "s", entity_id: "AP-1" }),
      note("NOTE-2", "org/ap2.md", { domain: "systems" }, { title: "b", note_kind: "entity", status: "active", entity_id: "AP-2", related_entity_ids: ["TM-404"] }),
      note("NOTE-3", "journal/loose.md", { last_modified: ago(400) }),
      note("NOTE-4", "journal/ignored.md", { props: { ignored: true } }),
      note("NOTE-5", "org/tm1.md", { domain: "org" }, { title: "t", note_kind: "entity", status: "active", summary: "s", entity_id: "TM-1" }),
      note("NOTE-6", "org/sub/tm2.md", { domain: "org" }, { title: "t", note_kind: "entity", status: "active", summary: "s", entity_id: "TM-2" }),
      note("NOTE-7", "org/elsewhere/tm3.md", { domain: "org" }, { title: "t", note_kind: "entity", status: "active", summary: "s", entity_id: "TM-3" }),
      note("NOTE-8", "TO BE SORTED/old.md", { created_at: ago(30) }),
      node({ id: "SRC-1", kind: "source", type: "Source", props: { locator: "https://wiki.example/p/1" } }),
      node({ id: "SRC-2", kind: "source", type: "Source", props: { locator: "systems/gone.pdf" } }),
      node({ id: "SRC-3", kind: "source", type: "Source", props: { locator: "systems/exists.pdf", last_synced: ago(30) } }),
      node({ id: "SRC-4", kind: "source", type: "Source", props: { locator: "JIRA-1", last_synced: ago(1) } }),
    ];
    const edges = [
      edge("EDG-1", "OWNED_BY", "AP-1", "TM-1"),
      edge("EDG-2", "OWNED_BY", "AP-1", "TM-2", { evidence: [] }),
      edge("EDG-3", "OWNED_BY", "AP-2", "TM-1", { confidence: 0.5 }),
      edge("EDG-4", "REPORTS_INTO", "TM-2", "TM-1"),
      edge("EDG-5", "REPORTS_INTO", "TM-3", "TM-2"),
      edge("EDG-6", "RUNS_ON", "PR-1", "AP-2", { valid_to: ago(2) }),
      edge("EDG-10", "DESCRIBES", "NOTE-1", "AP-1", { props: { role: "primary" } }),
      edge("EDG-11", "DESCRIBES", "NOTE-2", "AP-2", { props: { role: "primary" } }),
      edge("EDG-12", "DESCRIBES", "NOTE-5", "TM-1", { props: { role: "primary" } }),
      edge("EDG-13", "DESCRIBES", "NOTE-6", "TM-2", { props: { role: "primary" } }),
      edge("EDG-14", "DESCRIBES", "NOTE-7", "TM-3", { props: { role: "primary" } }),
    ];
    const r = await run(dir, fakeStore(nodes, edges, { drop: ["PR-1"], title: { "AP-3": "Renamed" } }), { workspace: { folders: { inbox: ["TO BE SORTED"] } } });
    expect(r.checks.every((c) => Number.isInteger(c.score) && c.score >= 0 && c.score <= 100)).toBe(true);

    expect(texts(r, "note-coverage")).toEqual(["journal/loose.md is not linked to an entity and not ignored.", "TO BE SORTED/old.md is not linked to an entity and not ignored."]);
    expect(check(r, "note-coverage")).toMatchObject({ count: 2, total: 8, score: 75, band: "warn" });
    expect(texts(r, "domain-placement")).toEqual(["org/ap2.md describes AP-2 but is outside the systems root systems."]);
    expect(texts(r, "hierarchy-drift")).toEqual(["TM-3 is filed in org/elsewhere, outside the folder of its parent TM-2."]);
    expect(texts(r, "inbox-age")).toEqual(["TO BE SORTED/old.md has waited 30 days with no decision."]);
    expect(check(r, "inbox-age").problems[0]!.target).toEqual({ kind: "node", id: "NOTE-8" });
    expect(texts(r, "front-matter-validity")).toEqual(["org/ap2.md: missing required front matter: summary."]);
    expect(texts(r, "dangling-references")).toEqual(["org/ap2.md names related entity TM-404, which points at no live entity."]);
    expect(texts(r, "cardinality-conflicts")).toEqual(["AP-1 has 2 current OWNED_BY edges in baseline (TM-1, TM-2); the cardinality is one."]);
    expect(texts(r, "viewpoint-validity")).toEqual(["apps names type Robot, which the model does not have.", "apps names node AP-404, which no longer exists."]);
    expect(check(r, "viewpoint-validity").problems[0]!.target).toEqual({ kind: "viewpoint", id: "apps" });
    expect(texts(r, "projection-in-sync")).toEqual(["AP-3: title differ between the App row and the generic row.", "PR-1 has a generic row but no Process row."]);
    expect(check(r, "projection-in-sync").band).toBe("fail");
    // AP-2's owner edge is below the expectation's min_confidence, so it does not count: AP-2 and AP-3 miss the expectation.
    expect(texts(r, "expectations")).toEqual([
      "AP-2 reaches fewer than 1 Team along OWNED_BY (expectation app-owned).",
      "AP-3 reaches fewer than 1 Team along OWNED_BY (expectation app-owned).",
    ]);
    expect(texts(r, "question-readiness")).toEqual(["apps: AP-2 misses app-owned.", "apps: AP-3 misses app-owned."]);
    expect(texts(r, "orphan-nodes")).toEqual(["AP-3 (Lonely app) has no edge to another entity.", "PR-1 (PR-1) has no edge to another entity."]);
    expect(texts(r, "edges-missing-evidence")).toEqual(["AP-1 OWNED_BY TM-2 (EDG-2) has no evidence."]);
    expect(texts(r, "low-confidence-edges")).toEqual(["AP-2 OWNED_BY TM-1 has confidence 0.5, below 0.7."]);
    expect(texts(r, "staleness")).toEqual(["journal/loose.md not modified since 2025-11-04."]);
    expect(check(r, "staleness").label).toBe("not modified");
    expect(texts(r, "source-freshness")).toEqual([`SRC-3 (source) last synced ${ago(30).slice(0, 10)}.`]);
    expect(texts(r, "source-link-integrity")).toEqual(["SRC-2 points at systems/gone.pdf, which no longer exists."]);
    expect(texts(r, "duplicate-detection")).toEqual(["TM-2 shares a name with TM-3 of the same type.", "TM-3 shares a name with TM-2 of the same type."]);
    expect(texts(r, "working-duplicates")).toEqual(["MEM-1 (team one) matches core node TM-2."]);
    expect(texts(r, "promotion-backlog")).toEqual(["MEM-2 (Fresh idea) waits for a promotion decision as App."]);

    expect(r.counts).toEqual({ core_nodes: 7, confirmed_edges: 4, working_items: 2 });
    expect(r.by_domain.map((d) => d.id)).toEqual(["org", "systems", "processes"]);
    expect(r.by_type.map((t) => t.label)).toEqual(["Team", "Application", "Process"]);
    expect(validate(operation("health.get").response, JSON.parse(JSON.stringify(r)))).toEqual([]);
  });

  it("AC-060.10: Projection in sync does not count proposed, rejected or superseded rows as drift", async () => {
    // covers: AC-060.10
    const nodes = [entity("TM-1"), entity("AP-1"), entity("AP-2", { status: "proposed" }), entity("AP-3", { status: "rejected" })];
    const edges = [
      edge("EDG-1", "OWNED_BY", "AP-1", "TM-1"),
      edge("EDG-2", "OWNED_BY", "AP-1", "TM-1", { status: "proposed" }),
      edge("EDG-3", "OWNED_BY", "AP-1", "TM-1", { status: "rejected" }),
      edge("EDG-4", "OWNED_BY", "AP-1", "TM-1", { status: "superseded" }),
    ];
    const store = fakeStore(nodes, edges);
    const inEffect = (x: { status: string | null }) => x.status === null || !["proposed", "rejected", "superseded"].includes(x.status);
    // Default reads leave proposals out; the typed tables still hold them.
    Object.assign(store.graph, { findNodes: async () => nodes.filter(inEffect), findEdges: async () => edges.filter(inEffect) });
    const r = await run(workspace(), store);
    expect(texts(r, "projection-in-sync")).toEqual([]);
    expect(check(r, "projection-in-sync").band).toBe("ok");
  });

  it("AC-050.3: health.thresholds set the bands, per check or for the workspace, and health.weights weigh the overall score", async () => {
    const dir = workspace();
    const nodes = [entity("TM-1"), entity("AP-1")];
    const edges = [edge("EDG-1", "OWNED_BY", "AP-1", "TM-1", { evidence: [] })];
    const base = await run(dir, fakeStore(nodes, edges));
    expect(check(base, "edges-missing-evidence")).toMatchObject({ score: 0, band: "fail", weight: 1 });
    const tuned = await run(dir, fakeStore(nodes, edges), {
      workspace: { health: { thresholds: { warn: 95, fail: 0, "unmapped-relations": { warn: 50, fail: 10 } }, weights: { "edges-missing-evidence": 0, "unmapped-relations": 3 } } },
    });
    expect(check(tuned, "edges-missing-evidence")).toMatchObject({ band: "warn", weight: 0 });
    expect(check(tuned, "unmapped-relations")).toMatchObject({ score: 83, band: "ok", weight: 3 });
    // 19 checks at 100 and Unmapped relations at 83 with weight 3: (1900 + 249) / 22.
    expect(tuned.score).toBe(98);
    expect(() => readHealthSettings({ health: { thresholds: { warn: 50, fail: 60 } } }, CHECK_IDS)).toThrow(HealthConfigError);
    expect(() => readHealthSettings({ health: { weights: { "no-such-check": 1 } } }, CHECK_IDS)).toThrow(/names no health check/);
    expect(() => readHealthSettings({ health: { thresholds: { stale_after_days: 0 } } }, CHECK_IDS)).toThrow(/stale_after_days/);
  });

  it("AC-050.4: a report can be cut to one domain; an unknown domain is refused", async () => {
    const dir = workspace();
    const nodes = [entity("TM-1"), entity("AP-1"), entity("AP-2")];
    const r = await run(dir, fakeStore(nodes, [edge("EDG-1", "OWNED_BY", "AP-1", "TM-1")]), { domain: "systems" });
    expect(r.domain).toBe("systems");
    expect(texts(r, "orphan-nodes")).toEqual(["AP-2 (AP-2) has no edge to another entity."]);
    expect(check(r, "orphan-nodes")).toMatchObject({ total: 2, score: 50 });
    expect(r.by_domain.map((d) => d.id)).toEqual(["systems"]);
    expect(r.counts.core_nodes).toBe(2);
    await expect(run(dir, fakeStore([], []), { domain: "nowhere" })).rejects.toThrow(HealthError);
  });

  it("AC-050.5: each whole-workspace run keeps the day's snapshot, and the trend lists the last 30 days", async () => {
    const dir = workspace();
    for (let d = 35; d >= 1; d--) await run(dir, fakeStore([entity("AP-1")], []), { now: new Date(NOW.getTime() - d * DAY) });
    await run(dir, fakeStore([entity("AP-1"), entity("TM-1"), ], [edge("EDG-1", "OWNED_BY", "AP-1", "TM-1")]));
    const r = await run(dir, fakeStore([entity("AP-1"), entity("TM-1")], [edge("EDG-1", "OWNED_BY", "AP-1", "TM-1")]), { domain: "systems" });
    const trend = readTrend(dir);
    expect(trend).toHaveLength(30);
    expect(trend.at(-1)!.date).toBe("2026-12-09");
    expect(trend.at(-1)!.score).toBeGreaterThan(trend.at(-2)!.score);
    const snap = JSON.parse(readFileSync(join(dir, ".state", "health", "2026-12-09.json"), "utf8"));
    expect(snap.checks["orphan-nodes"]).toEqual({ score: 100, band: "ok", count: 0, total: 2 });
    // A domain cut does not write a snapshot; its trend is the domain's score per day.
    expect(r.trend.map((p) => p.score)).toEqual(readTrend(dir, "systems").map((p) => p.score));
  });

  it("AC-050.6: a check that cannot run fails on its own and the others still run", async () => {
    const dir = workspace();
    const r = await runHealthChecks({
      store: fakeStore([], []),
      model: loadModel(dir),
      workspaceDir: dir,
      workspace: {},
      graph: DEFAULT_GRAPH_SETTINGS,
      settings: readHealthSettings({}, CHECK_IDS),
      now: NOW,
      snapshot: false,
      checks: [
        { id: "broken", title: "Broken", detail: "Throws.", group: "validity", run: () => { throw new Error("boom"); } },
        BUILTIN_CHECKS[0]!,
      ],
    });
    expect(r.checks.map((c) => [c.id, c.band])).toEqual([["broken", "fail"], ["note-coverage", "ok"]]);
    expect(r.checks[0]!.problems[0]!.text).toBe("The check could not run: boom");
  });

  it("reuses the graph read while the graph version stays the same, and reads again after a write", async () => {
    const dir = workspace();
    const base = fakeStore([entity("AP-1")], []);
    let version = 0;
    let reads = 0;
    const graph = base.graph as unknown as Record<string, unknown>;
    const findNodes = graph.findNodes as () => Promise<StoredNode[]>;
    graph.findNodes = async () => {
      reads += 1;
      return findNodes();
    };
    graph.graphVersion = () => version;
    await run(dir, base);
    await run(dir, base);
    expect(reads).toBe(1);
    version += 1;
    const r = await run(dir, base);
    expect(reads).toBe(2);
    expect(r.counts.core_nodes).toBe(1);
  });
});
