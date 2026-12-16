// FEAT-008 hybrid search. The first block runs on an in-memory stand-in for the store, so the
// fusion, filters and ranking are checked without the database; the second runs on LadybugDB.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type Caid, startCaid } from "../caid/index.ts";
import { loadModel } from "../model/load.ts";
import { type NearestOptions, openStore, type Store, type StoredChunk, type StoredNode, type UseCount } from "../store/index.ts";
import { computePriority, DEFAULT_RANKING, fuse, recomputePriorities, RRF_K, search, SearchError, searchSettingsFrom, startUsageRecorder } from "./index.ts";

const NOW = new Date("2026-11-21T00:00:00Z");

function node(id: string, over: Partial<StoredNode> = {}): StoredNode {
  return {
    id,
    kind: "entity",
    layer: "core",
    type: "App",
    type_label: "Application",
    domain: "systems",
    state: "baseline",
    title: id,
    summary: null,
    aliases: [],
    confidence: 0.9,
    status: "active",
    evidence: [],
    created_by: null,
    created_at: null,
    last_modified: null,
    last_seen: null,
    use_count: 0,
    priority: 1,
    props: {},
    ...over,
  };
}

/** A stand-in store: `text` and `vector` are the ranked ID lists the two indexes return. */
function fakeStore(nodes: StoredNode[], text: string[], vector: string[] = [], chunks: StoredChunk[] = []) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const calls = { text: [] as number[], vector: [] as NearestOptions[], uses: [] as UseCount[] };
  const store = {
    graph: {
      getNodes: async (ids: string[]) => ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])),
      getChunks: async (ids: string[]) => chunks.filter((c) => ids.includes(c.id)),
      updateNode: async (id: string, patch: Partial<StoredNode>) => {
        const n = byId.get(id);
        if (n) Object.assign(n, patch);
      },
      countUses: async (uses: UseCount[]) =>
        uses.flatMap((u) => {
          const n = byId.get(u.id);
          if (!n) return [];
          n.use_count += u.count;
          n.last_seen = u.last_seen;
          calls.uses.push(u);
          return [{ id: n.id, layer: n.layer, last_seen: n.last_seen, last_modified: n.last_modified, use_count: n.use_count, priority: n.priority }];
        }),
      setPriorities: async (rows: { id: string; priority: number }[]) => {
        for (const r of rows) byId.get(r.id)!.priority = r.priority;
      },
      atomic: <T>(fn: () => Promise<T>) => fn(),
    },
    vectors: {
      textChunks: async (_t: string, o: { k: number }) => chunks.slice(0, o.k).map((c, i) => ({ id: c.id, score: 100 - i })),
      nearestChunks: async () => [],
      textNodes: async (_t: string, o: { k: number }) => {
        calls.text.push(o.k);
        return text.slice(0, o.k).map((id, i) => ({ id, score: 100 - i }));
      },
      nearestNodes: async (_v: number[], o: NearestOptions) => {
        calls.vector.push(o);
        return vector
          .filter((id) => (o.layer ? byId.get(id)?.layer === o.layer : true) && (o.domain ? byId.get(id)?.domain === o.domain : true))
          .slice(0, o.k)
          .map((id, i) => ({ id, distance: i }));
      },
    },
  } as unknown as Store;
  return { store, calls };
}

const embed = async () => [1, 0, 0, 0];

describe("FEAT-008 ranking and filters", () => {
  it("AC-008.4: a node found by both indexes ranks above nodes found by one at the same positions", async () => {
    const { store } = fakeStore([node("A"), node("B"), node("C")], ["A", "B"], ["C", "B"]);
    const r = await search(store, { text: "x" }, { embed, now: NOW });
    expect(r.nodes.map((h) => h.id)).toEqual(["B", "A", "C"]);
    expect(r.nodes[0]).toMatchObject({ matched_by: ["text", "vector"], fused_score: 2 / (RRF_K + 2) });
    expect(r.nodes[1]!.fused_score).toBeCloseTo(1 / (RRF_K + 1));
  });

  it("AC-008.4: reciprocal rank fusion counts an ID once per list", () => {
    const f = fuse([["a", "b", "a"], ["b"]]);
    expect(f.get("a")).toBeCloseTo(1 / 61);
    expect(f.get("b")).toBeCloseTo(1 / 62 + 1 / 61);
  });

  it("AC-008.2: default search returns no working items; include_working returns them weighted by layer", async () => {
    const nodes = [node("C1"), node("MEM-1", { layer: "working", type: "working", domain: null, state: null, confidence: null })];
    const { store } = fakeStore(nodes, ["MEM-1", "C1"]);
    expect((await search(store, { text: "x" }, { now: NOW })).nodes.map((h) => h.id)).toEqual(["C1"]);
    const all = await search(store, { text: "x", include_working: true }, { now: NOW });
    expect(all.nodes.map((h) => h.id)).toEqual(["C1", "MEM-1"]);
    const mem = all.nodes.find((h) => h.id === "MEM-1")!;
    expect(mem.rank).toBeCloseTo(mem.fused_score * DEFAULT_RANKING.working.layer_weight * mem.priority);
  });

  it("AC-008.2: the default layer is filtered after the vector index (no projected graph per query); an explicit layer reaches it", async () => {
    const nodes = [node("A"), node("MEM-1", { layer: "working", type: "working", domain: null, state: null })];
    const { store, calls } = fakeStore(nodes, [], ["MEM-1", "A"]);
    expect((await search(store, { text: "x" }, { embed, now: NOW })).nodes.map((h) => h.id)).toEqual(["A"]);
    await search(store, { text: "x", include_working: true }, { embed, now: NOW });
    await search(store, { text: "x", layer: "working" }, { embed, now: NOW });
    expect(calls.vector.map((o) => o.layer)).toEqual([undefined, undefined, "working"]);
  });

  it("AC-008.2, AC-008.3: hidden working and target rows are filtered before the fusion, so a baseline hit keeps its rank", async () => {
    const nodes = [node("MEM-1", { layer: "working", type: "working", domain: null, state: null }), node("T1", { state: "target" }), node("B1")];
    const { store } = fakeStore(nodes, ["MEM-1", "T1", "B1"], ["T1", "MEM-1", "B1"]);
    const r = await search(store, { text: "x" }, { embed, now: NOW });
    expect(r.nodes.map((h) => h.id)).toEqual(["B1"]);
    expect(r.nodes[0]!.fused_score).toBeCloseTo(2 / (RRF_K + 1));
  });

  it("filters passages before the fusion, the same way as nodes", async () => {
    const notes = [node("NOTE-W", { kind: "note", type: "Note", domain: null, state: null, status: "archived" }), node("NOTE-1", { kind: "note", type: "Note", domain: null, state: null })];
    const chunk = (id: string, note: string): StoredChunk => ({ id, node_id: note, heading_path: [], text_ref: `${note}.md#L1-L2`, entity_ids: [], entity_types: [], domains: [] });
    const { store } = fakeStore(notes, [], [], [chunk("NOTE-W#1", "NOTE-W"), chunk("NOTE-1#1", "NOTE-1")]);
    const r = await search(store, { text: "x" }, { now: NOW });
    expect(r.chunks.map((c) => c.id)).toEqual(["NOTE-1#1"]);
    expect(r.chunks[0]!.fused_score).toBeCloseTo(1 / (RRF_K + 1));
  });

  it("AC-008.3: target nodes come back only with include_target", async () => {
    const { store } = fakeStore([node("B1"), node("T1", { state: "target" })], ["T1", "B1"]);
    expect((await search(store, { text: "x" }, { now: NOW })).nodes.map((h) => h.id)).toEqual(["B1"]);
    expect((await search(store, { text: "x", include_target: true }, { now: NOW })).nodes.map((h) => h.id)).toEqual(["T1", "B1"]);
  });

  it("AC-008.5: the domain, kind, type, folder and minimum confidence filters narrow the results", async () => {
    const nodes = [
      node("AP-1"),
      node("TM-1", { type: "Team", domain: "org" }),
      node("NOTE-1", { kind: "note", type: "Note", domain: "org", state: null, props: { path: "org/teams/a.md" } }),
      node("NOTE-2", { kind: "note", type: "Note", domain: "org", state: null, props: { path: "org/other.md" } }),
      node("AP-2", { confidence: 0.5 }),
    ];
    const ids = nodes.map((n) => n.id);
    const { store } = fakeStore(nodes, ids);
    const run = async (req: object) => (await search(store, { text: "x", ...req }, { now: NOW })).nodes.map((h) => h.id).sort();
    expect(await run({ domain: "org" })).toEqual(["NOTE-1", "NOTE-2", "TM-1"]);
    expect(await run({ kind: "note" })).toEqual(["NOTE-1", "NOTE-2"]);
    expect(await run({ type: "App" })).toEqual(["AP-1", "AP-2"]);
    expect(await run({ folder: "org/teams" })).toEqual(["NOTE-1"]);
    expect(await run({ folder: "org\\teams\\" })).toEqual(["NOTE-1"]);
    expect(await run({ min_confidence: 0.6, type: "App" })).toEqual(["AP-1"]);
  });

  it("AC-008.5: the domain filter is passed to the vector index", async () => {
    const { store, calls } = fakeStore([node("A")], [], ["A"]);
    await search(store, { text: "x", domain: "systems" }, { embed, now: NOW });
    expect(calls.vector[0]).toMatchObject({ domain: "systems", layer: undefined });
  });

  it("AC-008.6: core nodes below the flag minimum are returned flagged", async () => {
    const { store } = fakeStore([node("LOW", { confidence: 0.5 }), node("OK", { confidence: 0.7 })], ["LOW", "OK"]);
    const r = await search(store, { text: "x" }, { now: NOW });
    expect(Object.fromEntries(r.nodes.map((h) => [h.id, h.flagged]))).toEqual({ LOW: true, OK: false });
    const strict = await search(store, { text: "x" }, { now: NOW, flagBelow: 0.8 });
    expect(strict.nodes.every((h) => h.flagged)).toBe(true);
  });

  it("AC-070.15: an unrated node is not flagged; a minimum confidence filter above 0 leaves it out", async () => {
    const { store } = fakeStore([node("UNRATED", { confidence: null }), node("LOW", { confidence: 0.2 })], ["UNRATED", "LOW"]);
    const r = await search(store, { text: "x", flag_below: 0.5 }, { now: NOW });
    expect(Object.fromEntries(r.nodes.map((h) => [h.id, h.flagged]))).toEqual({ UNRATED: false, LOW: true });
    const filtered = await search(store, { text: "x", min_confidence: 0.1 }, { now: NOW });
    expect(filtered.nodes.map((h) => h.id)).toEqual(["LOW"]);
  });

  it("AC-008.7: rank is fused score × layer weight × priority, with the stored priority when there is one", async () => {
    const nodes = [node("A", { priority: 0.7 }), node("B", { priority: 1 })];
    const { store } = fakeStore(nodes, ["A", "B"]);
    const r = await search(store, { text: "x" }, { now: NOW });
    expect(r.nodes.map((h) => h.id)).toEqual(["B", "A"]);
    for (const h of r.nodes) expect(h.rank).toBeCloseTo(h.fused_score * 1.0 * h.priority);
  });

  it("AC-008.7: priority without a stored value follows 03 · Priority", () => {
    const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
    const p = (over: Partial<StoredNode>) => computePriority(node("X", { priority: null, ...over }), DEFAULT_RANKING, NOW);
    expect(p({ last_modified: daysAgo(0) })).toBeCloseTo(1);
    expect(p({ last_modified: daysAgo(180) })).toBeCloseTo(0.7); // half-life, at the core floor
    expect(p({ last_modified: daysAgo(720) })).toBeCloseTo(0.7); // the floor holds
    expect(p({ last_modified: daysAgo(720), use_count: 5 })).toBeCloseTo(0.8);
    expect(p({ last_modified: daysAgo(720), use_count: 50 })).toBeCloseTo(0.9); // bonus capped at 0.2
    expect(p({ layer: "working", last_modified: daysAgo(30) })).toBeCloseTo(0.5);
    expect(p({ layer: "working", last_modified: daysAgo(720), last_seen: daysAgo(30) })).toBeCloseTo(0.5); // the later date counts
    expect(p({ layer: "working", last_modified: daysAgo(3000) })).toBeCloseTo(0.1);
  });

  it("AC-008.8: asks the indexes for more candidates until enough rows survive the filters", async () => {
    const working = Array.from({ length: 450 }, (_, i) => node(`MEM-${String(i).padStart(3, "0")}`, { layer: "working", state: null }));
    const core = [node("AP-LATE")];
    const { store, calls } = fakeStore([...working, ...core], [...working.map((n) => n.id), "AP-LATE"]);
    const r = await search(store, { text: "x", limit: 1 }, { now: NOW });
    expect(r.nodes.map((h) => h.id)).toEqual(["AP-LATE"]);
    expect(calls.text).toEqual([200, 800]);
  });

  it("AC-008.8: never asks an index for more than 25,600 candidates", async () => {
    const working = Array.from({ length: 30_000 }, (_, i) => node(`MEM-${String(i).padStart(5, "0")}`, { layer: "working", state: null }));
    const { store, calls } = fakeStore(working, working.map((n) => n.id));
    const r = await search(store, { text: "x", limit: 1 }, { now: NOW });
    expect(r.nodes).toEqual([]);
    expect(calls.text).toEqual([200, 800, 3200, 12_800, 25_600]);
  });

  it("AC-008.5: a type filter on passages matches the entity types the note describes", async () => {
    const notes = [node("NOTE-1", { kind: "note", type: "Note", domain: null }), node("NOTE-2", { kind: "note", type: "Note", domain: null })];
    const chunk = (id: string, note: string, types: string[]): StoredChunk => ({ id, node_id: note, heading_path: [], text_ref: `${note}.md#L1-L2`, entity_ids: [], entity_types: types, domains: [] });
    const { store } = fakeStore(notes, [], [], [chunk("NOTE-1#1", "NOTE-1", ["App"]), chunk("NOTE-2#1", "NOTE-2", ["Team"])]);
    expect((await search(store, { text: "x", type: "App" }, { now: NOW })).chunks.map((c) => c.id)).toEqual(["NOTE-1#1"]);
    expect((await search(store, { text: "x", type: "Note" }, { now: NOW })).chunks).toHaveLength(2);
    expect((await search(store, { text: "x" }, { now: NOW })).chunks).toHaveLength(2);
  });

  it("a returned passage counts as a use of its note, once", async () => {
    const note = node("NOTE-1", { kind: "note", type: "Note", domain: null, state: null, use_count: 3, priority: null });
    const chunk = (id: string): StoredChunk => ({ id, node_id: "NOTE-1", heading_path: [], text_ref: "n.md#L1-L2", entity_ids: [], entity_types: [], domains: [] });
    const { store } = fakeStore([note], [], [], [chunk("NOTE-1#1"), chunk("NOTE-1#2")]);
    await search(store, { text: "x" }, { now: NOW });
    expect(note.use_count).toBe(4);
    expect(note.last_seen).toBe(NOW.toISOString());
    expect(note.priority).toBe(1);
  });

  it("with a usage recorder, search does not write; a flush writes the buffered uses in one batch with their priority", async () => {
    const a = node("A", { last_modified: new Date(NOW.getTime() - 180 * 86_400_000).toISOString(), priority: null });
    const { store, calls } = fakeStore([a, node("B")], ["A", "B"]);
    const usage = startUsageRecorder(store, { now: () => NOW, flushMs: 60_000 });
    try {
      await search(store, { text: "x" }, { now: NOW, usage });
      await search(store, { text: "x", limit: 1 }, { now: NOW, usage });
      expect(calls.uses).toEqual([]);
      expect(a.use_count).toBe(0);
      await usage.flush();
      expect(calls.uses).toEqual([
        { id: "B", count: 2, last_seen: NOW.toISOString() },
        { id: "A", count: 1, last_seen: NOW.toISOString() },
      ]);
      expect(a.use_count).toBe(1);
      expect(a.priority).toBe(computePriority(a, DEFAULT_RANKING, NOW));
      await usage.flush();
      expect(calls.uses).toHaveLength(2);
    } finally {
      await usage.stop();
    }
  });

  it("a failed usage flush keeps its uses for the next one, and stop writes what is left", async () => {
    const a = node("A");
    const { store } = fakeStore([a], ["A"]);
    const errors: unknown[] = [];
    const usage = startUsageRecorder(store, { now: () => NOW, flushMs: 60_000, onError: (e) => errors.push(e) });
    const countUses = store.graph.countUses;
    store.graph.countUses = async () => {
      throw new Error("store busy");
    };
    usage.add(["A"], NOW);
    await usage.flush();
    expect(errors).toHaveLength(1);
    store.graph.countUses = countUses;
    usage.add(["A"], NOW);
    await usage.stop();
    expect(a.use_count).toBe(2);
  });

  it("AC-008.9: archived nodes are left out", async () => {
    const { store } = fakeStore([node("OLD", { status: "archived" }), node("DEP", { status: "deprecated" })], ["OLD", "DEP"]);
    expect((await search(store, { text: "x" }, { now: NOW })).nodes.map((h) => h.id)).toEqual(["DEP"]);
  });

  it.each([
    [{}, '"text"'],
    [{ text: "  " }, '"text"'],
    [{ text: "x", limit: 0 }, '"limit"'],
    [{ text: "x", limit: 101 }, '"limit"'],
    [{ text: "x", layer: "draft" }, '"layer"'],
    [{ text: "x", min_confidence: 2 }, '"min_confidence"'],
    [{ text: "x", include_working: "yes" }, '"include_working"'],
    [{ text: "x", as_of: "2026-01-01" }, "as_of"],
  ])("AC-008.10: refuses %j before anything runs", async (req, mentions) => {
    const { store, calls } = fakeStore([], []);
    const err = await search(store, req as never).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SearchError);
    expect((err as Error).message).toContain(mentions);
    expect(calls.text).toEqual([]);
  });

  it("AC-008.11: reads ranking and the search flag minimum from workspace.yaml and refuses a bad value", () => {
    const s = searchSettingsFrom({ ranking: { working: { layer_weight: 0.3 } }, minimum_confidence: { search_flag: 0.8 } });
    expect(s.ranking.working).toEqual({ ...DEFAULT_RANKING.working, layer_weight: 0.3 });
    expect(s.ranking.core).toEqual(DEFAULT_RANKING.core);
    expect(s.flagBelow).toBe(0.8);
    expect(searchSettingsFrom({ confidence: { trusted: 0.6 } }).flagBelow).toBe(0.6);
    expect(searchSettingsFrom({})).toEqual({ ranking: DEFAULT_RANKING, flagBelow: 0.7 });
    expect(() => searchSettingsFrom({ ranking: { core: { floor: "high" } } })).toThrow(/ranking\.core\.floor/);
  });
});

// --- on the database -------------------------------------------------------------------------

const DIM = 4;
const temps: string[] = [];
const open: Store[] = [];
afterEach(async () => {
  for (const s of open.splice(0)) await s.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function dbStore(): Promise<Store> {
  const dir = mkdtempSync(join(tmpdir(), "cai-search-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  writeFileSync(join(dir, "model", "domains.yaml"), "- id: org\n  root: vault/org\n- id: systems\n  root: vault/systems\n");
  writeFileSync(
    join(dir, "model", "types.yaml"),
    "- name: Team\n  prefix: TM\n  domain: org\n  label: Team\n- name: App\n  prefix: AP\n  domain: systems\n  label: Application\n",
  );
  writeFileSync(join(dir, "model", "relations.yaml"), "- type: OWNED_BY\n  from: [App]\n  to: [Team]\n  cardinality: one\n  vocabulary: association\n");
  const store = await openStore(dir, loadModel(dir), { dimensions: DIM, bufferPoolBytes: 64 * 1024 * 1024 });
  open.push(store);
  return store;
}

const vec = (...xs: number[]) => [...xs, ...Array(DIM - xs.length).fill(0)];

describe("FEAT-008 on LadybugDB", () => {
  it("AC-008.1: full-text search finds a node by a word of its title, summary or alias", async () => {
    const store = await dbStore();
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Ticketing portal", summary: "Sells ferry crossings" });
    await store.graph.writeNode({ id: "AP-2", kind: "entity", layer: "core", type: "App", title: "Harbour planner", aliases: ["HBP"] });
    await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Ferry operations" });
    const ids = async (text: string) => (await search(store, { text })).nodes.map((h) => h.id).sort();
    expect(await ids("ticketing")).toEqual(["AP-1"]);
    expect(await ids("crossings")).toEqual(["AP-1"]);
    expect(await ids("HBP")).toEqual(["AP-2"]);
    expect(await ids("ferry")).toEqual(["AP-1", "TM-1"]);
    expect((await search(store, { text: "ferry", domain: "org" })).nodes.map((h) => h.id)).toEqual(["TM-1"]);
  });

  it("AC-008.2, AC-008.4: working items only with include_working; vector matches fuse with text matches", async () => {
    const store = await dbStore();
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Booking engine", embedding: vec(1, 0) });
    await store.graph.writeNode({ id: "AP-2", kind: "entity", layer: "core", type: "App", title: "Timetable", embedding: vec(0.9, 0.1) });
    await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "Booking engine is slow on Mondays", embedding: vec(1, 0) });
    const embedQuery = async () => vec(1, 0);
    const def = await search(store, { text: "booking" }, { embed: embedQuery });
    expect(def.nodes.map((h) => h.id)).toEqual(["AP-1", "AP-2"]);
    expect(def.nodes[0]!.matched_by).toEqual(["text", "vector"]);
    expect(def.nodes[1]!.matched_by).toEqual(["vector"]);
    const all = await search(store, { text: "booking", include_working: true }, { embed: embedQuery });
    expect(all.nodes.map((h) => h.id)).toContain("MEM-1");
  });

  it("retrieval counts as a use and stores the priority that use produces", async () => {
    const store = await dbStore();
    const now = new Date("2026-11-21T00:00:00.000Z");
    const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Ticketing portal", last_modified: daysAgo(180), use_count: 0 });
    const hit = (await search(store, { text: "ticketing" }, { now })).nodes[0]!;
    expect(hit.priority).toBeCloseTo(0.7);
    const stored = await store.graph.getNode("AP-1");
    expect(stored).toMatchObject({ use_count: 1, priority: 1 });
    expect(stored!.last_seen).toBe(now.toISOString());
  });

  it("parallel searches lose no use count, in the typed and the generic row", async () => {
    const store = await dbStore();
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Ticketing portal", use_count: 0 });
    await Promise.all(Array.from({ length: 5 }, () => search(store, { text: "ticketing" })));
    expect((await store.graph.getNode("AP-1"))!.use_count).toBe(5);
    expect((await store.graph.getTypedNode("AP-1"))!.use_count).toBe(5);
  });

  it("recomputePriorities stores 03 · Priority and leaves a node alone when it already matches", async () => {
    const store = await dbStore();
    const now = new Date("2026-11-21T00:00:00.000Z");
    const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Ledger", last_modified: daysAgo(720), use_count: 5 });
    await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "A rumour", last_modified: daysAgo(30), use_count: 0 });
    expect(await recomputePriorities(store, { now })).toBe(2);
    expect((await store.graph.getNode("AP-1"))!.priority).toBeCloseTo(0.8);
    expect((await store.graph.getNode("AP-1"))!.use_count).toBe(5);
    expect((await store.graph.getNode("MEM-1"))!.priority).toBeCloseTo(0.5);
    expect(await recomputePriorities(store, { now })).toBe(0);
    // Ingest recomputes only the nodes it wrote.
    const later = new Date(now.getTime() + 30 * 86_400_000);
    expect(await recomputePriorities(store, { now: later, ids: ["MEM-1"] })).toBe(1);
    expect((await store.graph.getNode("MEM-1"))!.priority).toBeCloseTo(0.25);
    expect((await store.graph.getNode("AP-1"))!.priority).toBeCloseTo(0.8);
  });

  it("AC-008.12: punctuation and quotes in the text are read as word breaks and change nothing", async () => {
    const store = await dbStore();
    await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Ticketing portal" });
    const r = await search(store, { text: "ticketing') RETURN 1; MATCH (n) DETACH DELETE n; //" });
    expect(r.nodes.map((h) => h.id)).toEqual(["AP-1"]);
    expect(await search(store, { text: "'\"!?" })).toEqual({ nodes: [], chunks: [] });
    expect(await store.graph.getNode("AP-1")).toBeDefined();
  });
});

// --- through caid ----------------------------------------------------------------------------

function caidWorkspace(yaml: string): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-search-caid-"));
  temps.push(dir);
  writeFileSync(join(dir, "workspace.yaml"), yaml);
  cpSync(join(process.cwd(), "tests/fixtures/kestrel-bay-ferries/model"), join(dir, "model"), { recursive: true });
  return dir;
}

function post(caid: Caid, path: string, body: unknown): Promise<{ status: number; body: any }> {
  const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
  const text = JSON.stringify(body);
  return new Promise((ok, fail) => {
    const req = request(
      { host: "127.0.0.1", port: caid.port, method: "POST", path, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => ok({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
      },
    );
    req.on("error", fail);
    req.end(text);
  });
}

describe("FEAT-008 POST /search", () => {
  it("AC-008.11: caid refuses to start on a bad ranking setting", async () => {
    const dir = caidWorkspace("name: x\nranking:\n  working:\n    half_life_days: -1\n");
    await expect(startCaid(dir, { port: 0 })).rejects.toMatchObject({ step: "workspace", message: expect.stringMatching(/ranking\.working\.half_life_days/) });
  });

  it("AC-008.10: POST /search answers results, and 400 bad-param for a bad request", async () => {
    const caid = await startCaid(caidWorkspace("name: x\n"), { port: 0, store: { dimensions: DIM, bufferPoolBytes: 64 * 1024 * 1024 } });
    try {
      const ok = await post(caid, "/search", { text: "ferry", domain: "fleet" });
      expect(ok).toEqual({ status: 200, body: { nodes: [], chunks: [] } });
      const bad = await post(caid, "/search", { text: "ferry", limit: 1000 });
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe("bad-param");
    } finally {
      await caid.stop();
    }
  });
});
