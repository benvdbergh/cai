// The store contract: assertions every GraphStore and VectorStore must pass, run against the
// LadybugDB store and the in-memory store (contract.test.ts). Behaviour the logic tests rely on
// belongs here, so that the in-memory store cannot drift from the database unnoticed.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadModel, type ModelLoadResult } from "../model/load.ts";
import type { Store } from "./types.ts";

export const CONTRACT_DIM = 4;

/** Opens an empty store for `model`; `dir` is a fresh workspace folder with the model in it. */
export type OpenContractStore = (dir: string, model: ModelLoadResult) => Promise<Store>;

const DOMAINS = `
- id: org
  root: vault/org
- id: systems
  root: vault/systems
`;
const TYPES = `
- name: Team
  prefix: TM
  domain: org
  label: Team
  properties:
    headcount: { type: integer }
- name: App
  prefix: AP
  domain: systems
  label: Application
  properties:
    vendor: { type: string }
    cost: { type: number }
    cloud: { type: boolean }
    launched: { type: string, format: date }
    reviewed_at: { type: string, format: date-time }
    tags: { type: array, items: { type: string } }
    ratings: { type: array, items: { type: integer } }
    contract: { type: object }
`;
const RELATIONS = `
- type: OWNED_BY
  from: [App]
  to: [Team]
  cardinality: one
  vocabulary: assignment
`;
const HIERARCHY = {
  domains: "- id: org\n  root: vault/org\n  hierarchy_relation: PART_OF\n",
  types: [
    "- name: OrgUnit",
    "  prefix: OU",
    "  domain: org",
    "  label: Organizational unit",
    "  label_by:",
    "    property: unit_kind",
    '    map: { bu: "Business unit", team: Team }',
    '    hierarchy_level: { 1: "Business unit", 2: Department, 3: Team }',
    "  properties:",
    "    unit_kind: { type: string }",
  ].join("\n"),
  relations: "- { type: PART_OF, from: [OrgUnit], to: [OrgUnit], cardinality: many, vocabulary: composition }\n",
};

const vec = (...xs: number[]) => [...xs, ...Array(CONTRACT_DIM - xs.length).fill(0)];

export function describeStoreContract(name: string, open: OpenContractStore): void {
  describe(`store contract: ${name}`, () => {
    const temps: string[] = [];
    const stores: Store[] = [];
    afterEach(async () => {
      for (const s of stores.splice(0)) await s.close().catch(() => undefined);
      for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
    });

    async function openWith(files: { domains: string; types: string; relations: string } = { domains: DOMAINS, types: TYPES, relations: RELATIONS }): Promise<Store> {
      const dir = mkdtempSync(join(tmpdir(), "cai-contract-"));
      temps.push(dir);
      mkdirSync(join(dir, "model"));
      for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, "model", `${file}.yaml`), text);
      const store = await open(dir, loadModel(dir));
      stores.push(store);
      return store;
    }

    /** AP-1 and TM-1, with AP-1 OWNED_BY TM-1 as EDG-1. */
    async function appAndTeam(store: Store): Promise<void> {
      await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app" });
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
      await store.graph.writeEdge({ id: "EDG-1", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core", confidence: 0.9 });
    }

    it("lists the model's tables and the engine's indexes", async () => {
      const store = await openWith();
      const { node, rel } = await store.graph.tables();
      expect(node).toEqual(expect.arrayContaining(["Team", "App", "Note", "Source", "Node", "Chunk", "CaiSchema"]));
      expect(rel).toEqual(expect.arrayContaining(["OWNED_BY", "DESCRIBES", "HAS_SOURCE", "Edge"]));
      expect(await store.graph.indexes()).toEqual(expect.arrayContaining(["chunk_embedding", "node_embedding", "node_text"]));
    });

    it("AC-003.3: typed row and generic projection hold the same values", async () => {
      const store = await openWith();
      const props = {
        vendor: "Acme",
        cost: 12.5,
        cloud: true,
        launched: "2024-03-01",
        reviewed_at: "2026-11-01T10:00:00.000Z",
        tags: ["crm"],
        ratings: [4, 5],
        contract: { term: 3 },
      };
      await store.graph.writeNode({
        id: "AP-00000001-0001",
        kind: "entity",
        layer: "core",
        type: "App",
        title: "Sales app",
        aliases: ["CRM"],
        evidence: ["vault/systems/sales-app.md"],
        created_at: "2026-11-20T08:00:00.000Z",
        props,
      });
      const generic = await store.graph.getNode("AP-00000001-0001");
      const typed = await store.graph.getTypedNode("AP-00000001-0001");
      expect(generic).toBeDefined();
      const { props: gp, ...gCommon } = generic!;
      const { props: tp, ...tCommon } = typed!;
      expect(tCommon).toEqual(gCommon);
      expect(gCommon).toMatchObject({ type: "App", type_label: "Application", domain: "systems", aliases: ["CRM"], created_at: "2026-11-20T08:00:00.000Z" });
      expect(gp).toEqual(props);
      expect(tp).toEqual(props);
    });

    it("reads back unset columns as null, empty lists and a zero use count", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
      expect(await store.graph.getNode("TM-1")).toEqual({
        id: "TM-1",
        kind: "entity",
        layer: "core",
        type: "Team",
        type_label: "Team",
        domain: "org",
        state: null,
        title: "Sales team",
        summary: null,
        aliases: [],
        confidence: null,
        status: null,
        evidence: [],
        created_by: null,
        created_at: null,
        last_modified: null,
        last_seen: null,
        use_count: 0,
        priority: null,
        props: {},
      });
    });

    it("AC-003.4: if the generic projection fails, the typed row is not kept either", async () => {
      const store = await openWith();
      // A working node takes the ID first, so the write of the core entity fails on its primary key.
      await store.graph.writeNode({ id: "TM-00000001-0001", kind: "entity", layer: "working", title: "Squad idea" });
      await expect(store.graph.writeNode({ id: "TM-00000001-0001", kind: "entity", layer: "core", type: "Team", title: "Platform team" })).rejects.toThrow();
      expect(await store.graph.getTypedNode("TM-00000001-0001")).toBeUndefined();
      expect((await store.graph.getNode("TM-00000001-0001"))?.layer).toBe("working");
      // The store still works after the rollback.
      await store.graph.writeNode({ id: "TM-00000001-0002", kind: "entity", layer: "core", type: "Team", title: "Data team" });
      expect(await store.graph.getTypedNode("TM-00000001-0002")).toBeDefined();
    });

    it("AC-003.5: an edge is in its relationship table and in the generic Edge table", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app" });
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
      await store.graph.writeEdge({ id: "EDG-1", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core", confidence: 0.9, evidence: ["vault/x.md"] });
      const generic = await store.graph.getEdge("EDG-1");
      const typed = await store.graph.getTypedEdge("EDG-1");
      expect(generic).toMatchObject({ type: "OWNED_BY", from: "AP-1", to: "TM-1", confidence: 0.9, state: null, status: null, valid_to: null, evidence: ["vault/x.md"] });
      expect(generic!.recorded_at).not.toBeNull();
      expect(generic!.valid_from).toBe(generic!.recorded_at);
      const { props: _g, ...g } = generic!;
      const { props: _t, ...t } = typed!;
      expect(t).toEqual(g);
    });

    it("AC-003.5: DESCRIBES keeps its role in both rows", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
      await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "Sales team", domain: "org", note: { path: "org/sales.md", note_kind: "hub" } });
      await store.graph.writeEdge({ id: "EDG-2", type: "DESCRIBES", from: "NOTE-1", to: "TM-1", layer: "core", props: { role: "primary" } });
      expect((await store.graph.getEdge("EDG-2"))?.props).toEqual({ role: "primary" });
      expect((await store.graph.getTypedEdge("EDG-2"))?.props).toEqual({ role: "primary" });
      expect((await store.graph.getTypedNode("NOTE-1"))?.props).toMatchObject({ path: "org/sales.md", note_kind: "hub" });
      expect((await store.graph.getNode("NOTE-1"))?.props).toMatchObject({ path: "org/sales.md", note_kind: "hub" });
      expect(await store.graph.getNode("NOTE-1")).toMatchObject({ type: "Note", type_label: "Note", domain: "org" });
    });

    it("AC-003.5: a role written by an update reaches both rows", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
      await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "Sales team", domain: "org", note: { path: "org/sales.md", note_kind: "note" } });
      await store.graph.writeEdge({ id: "EDG-3", type: "DESCRIBES", from: "NOTE-1", to: "TM-1", layer: "core" });
      expect((await store.graph.getTypedEdge("EDG-3"))?.props).toEqual({});
      await store.graph.updateEdge("EDG-3", { props: { role: "primary" } });
      expect((await store.graph.getEdge("EDG-3"))?.props).toEqual({ role: "primary" });
      expect((await store.graph.getTypedEdge("EDG-3"))?.props).toEqual({ role: "primary" });
      await store.graph.updateEdge("EDG-3", { props: { role: "supporting", accepted_at: "2026-12-17T00:00:00.000Z" } });
      expect((await store.graph.getTypedEdge("EDG-3"))?.props).toEqual({ role: "supporting" });
    });

    describe("AC-003.6: writes the model does not allow are refused", () => {
      it("refuses a node of an undeclared type", async () => {
        const store = await openWith();
        await expect(store.graph.writeNode({ id: "X-1", kind: "entity", layer: "core", type: "Server", title: "Box" })).rejects.toMatchObject({ code: "unknown-type" });
        expect(await store.graph.getNode("X-1")).toBeUndefined();
      });
      it("refuses a property the type does not declare", async () => {
        const store = await openWith();
        await expect(store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A", props: { budget: 3 } })).rejects.toMatchObject({
          code: "unknown-type",
        });
      });
      it("refuses an edge whose endpoints the catalog does not allow", async () => {
        const store = await openWith();
        await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app" });
        await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
        await expect(store.graph.writeEdge({ id: "EDG-1", type: "OWNED_BY", from: "TM-1", to: "AP-1", layer: "core" })).rejects.toMatchObject({
          code: "endpoint-not-allowed",
        });
        expect(await store.graph.getEdge("EDG-1")).toBeUndefined();
      });
      it("refuses a core edge of a relation the catalog lacks, to a missing node, or with a used ID", async () => {
        const store = await openWith();
        await appAndTeam(store);
        await expect(store.graph.writeEdge({ id: "EDG-2", type: "HOSTS", from: "AP-1", to: "TM-1", layer: "core" })).rejects.toMatchObject({ code: "unknown-type" });
        await expect(store.graph.writeEdge({ id: "EDG-2", type: "OWNED_BY", from: "AP-1", to: "TM-9", layer: "core" })).rejects.toMatchObject({ code: "not-found" });
        await expect(store.graph.writeEdge({ id: "EDG-1", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core" })).rejects.toMatchObject({ code: "duplicate-id" });
      });
      it("refuses a working note, an embedding of the wrong size and a confidence out of range", async () => {
        const store = await openWith();
        await appAndTeam(store);
        await expect(store.graph.writeNode({ id: "N-1", kind: "note", layer: "working", title: "N" })).rejects.toMatchObject({ code: "bad-input" });
        await expect(store.graph.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "B", embedding: [1] })).rejects.toMatchObject({ code: "bad-input" });
        await expect(store.graph.updateNode("TM-1", { confidence: 2 })).rejects.toMatchObject({ code: "bad-input" });
        await expect(store.graph.updateEdge("EDG-1", { confidence: -1 })).rejects.toMatchObject({ code: "bad-input" });
        await expect(store.graph.updateNode("TM-9", { status: "active" })).rejects.toMatchObject({ code: "not-found" });
        await expect(store.graph.updateEdge("EDG-9", { status: "active" })).rejects.toMatchObject({ code: "not-found" });
      });
    });

    it("AC-003.7: a working node and edge live in the generic tables only", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", type: "preference", title: "Prefers short answers" });
      await store.graph.writeNode({ id: "MEM-2", kind: "entity", layer: "working", title: "Ask about budget" });
      await store.graph.writeEdge({ id: "EDG-3", type: "RELATED_TO", from: "MEM-1", to: "MEM-2", layer: "working" });
      expect((await store.graph.getNode("MEM-1"))?.layer).toBe("working");
      expect((await store.graph.getNode("MEM-2"))?.type).toBe("working");
      expect(await store.graph.getTypedNode("MEM-1")).toBeUndefined();
      expect((await store.graph.getEdge("EDG-3"))?.type).toBe("RELATED_TO");
      expect(await store.graph.getTypedEdge("EDG-3")).toBeUndefined();
    });

    it("updateNode changes the common columns in both rows and merges engine props into the generic row", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app", props: { vendor: "Acme" }, state: "baseline" });
      await store.graph.updateNode("AP-1", { status: "active", confidence: 0.5, aliases: ["CRM"], last_seen: "2026-12-01T00:00:00Z", props: { ignored: true } });
      await store.graph.updateNode("AP-1", { state: null, props: { reason: "x" } });
      const generic = await store.graph.getNode("AP-1");
      expect(generic).toMatchObject({ status: "active", confidence: 0.5, aliases: ["CRM"], last_seen: "2026-12-01T00:00:00.000Z", state: null });
      expect(generic!.props).toEqual({ vendor: "Acme", ignored: true, reason: "x" });
      const typed = await store.graph.getTypedNode("AP-1");
      expect(typed).toMatchObject({ status: "active", confidence: 0.5, aliases: ["CRM"], state: null });
      // The ignore mark is a generic prop, reported by the typed read.
      expect(typed!.props).toEqual({ vendor: "Acme", ignored: true });
      await expect(store.graph.updateNode("AP-1", { props: { vendor: "Other" } })).rejects.toMatchObject({ code: "bad-input" });
    });

    it("countUse adds one per call and sets last_seen, without losing counts to parallel calls", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A" });
      const counts = await Promise.all([1, 2, 3].map(() => store.graph.countUse("TM-1", "2026-12-01T00:00:00.000Z")));
      expect(counts.sort()).toEqual([1, 2, 3]);
      expect(await store.graph.getNode("TM-1")).toMatchObject({ use_count: 3, last_seen: "2026-12-01T00:00:00.000Z" });
      expect(await store.graph.getTypedNode("TM-1")).toMatchObject({ use_count: 3 });
      await expect(store.graph.countUse("TM-9", "2026-12-01T00:00:00.000Z")).rejects.toMatchObject({ code: "not-found" });
    });

    it("updateEdge changes both rows; a null closes nothing that was not asked for", async () => {
      const store = await openWith();
      await appAndTeam(store);
      await store.graph.updateEdge("EDG-1", { status: "rejected", valid_to: "2026-12-01T00:00:00.000Z", props: { reason: "wrong" } });
      expect(await store.graph.getEdge("EDG-1")).toMatchObject({ status: "rejected", valid_to: "2026-12-01T00:00:00.000Z", confidence: 0.9, props: { reason: "wrong" } });
      expect(await store.graph.getTypedEdge("EDG-1")).toMatchObject({ status: "rejected", valid_to: "2026-12-01T00:00:00.000Z" });
      await store.graph.updateEdge("EDG-1", { status: null, valid_to: null });
      expect(await store.graph.getEdge("EDG-1")).toMatchObject({ status: null, valid_to: null, props: { reason: "wrong" } });
    });

    it("findNodes filters by layer, kind, state, name, status, links and props, sorted by ID", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "Data team", aliases: ["Analytics"], state: "target", status: "proposed" });
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team", state: "baseline", status: "active" });
      await store.graph.writeNode({ id: "TM-3", kind: "entity", layer: "core", type: "Team", title: "Old team", status: "archived" });
      await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "Idea", props: { session: "s-42" } });
      await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "Sales", note: { path: "org/sales.md" } });
      await store.graph.writeNode({ id: "NOTE-2", kind: "note", layer: "core", title: "Loose", note: { path: "org/loose.md" } });
      await store.graph.writeEdge({ id: "EDG-1", type: "DESCRIBES", from: "NOTE-1", to: "TM-1", layer: "core" });
      const ids = async (f: Parameters<Store["graph"]["findNodes"]>[0]) => (await store.graph.findNodes(f)).map((n) => n.id);
      // FEAT-060: a proposed node is left out unless the filter asks for proposals.
      expect(await ids({})).toEqual(["MEM-1", "NOTE-1", "NOTE-2", "TM-1", "TM-3"]);
      expect(await ids({ proposals: "include" })).toEqual(["MEM-1", "NOTE-1", "NOTE-2", "TM-1", "TM-2", "TM-3"]);
      expect(await ids({ proposals: "only" })).toEqual(["TM-2"]);
      expect(await ids({ layer: "working" })).toEqual(["MEM-1"]);
      expect(await ids({ kind: "note" })).toEqual(["NOTE-1", "NOTE-2"]);
      expect(await ids({ state: "baseline" })).toEqual(["TM-1"]);
      expect(await ids({ name: " analytics " })).toEqual([]);
      expect(await ids({ name: " analytics ", proposals: "include" })).toEqual(["TM-2"]);
      expect(await ids({ name: "SALES TEAM" })).toEqual(["TM-1"]);
      expect(await ids({ kind: "entity", layer: "core", excludeStatus: ["archived", "proposed"] })).toEqual(["TM-1"]);
      expect(await ids({ kind: "note", unlinked: true })).toEqual(["NOTE-2"]);
      expect(await ids({ propsContainsAny: ["s-41", "s-42"] })).toEqual(["MEM-1"]);
      // Rejected and superseded nodes are kept but left out of default reads (FEAT-060).
      await store.graph.updateNode("TM-2", { status: "rejected" });
      await store.graph.updateNode("TM-3", { status: "superseded" });
      expect(await ids({ kind: "entity", layer: "core" })).toEqual(["TM-1"]);
      expect(await ids({ kind: "entity", layer: "core", proposals: "include" })).toEqual(["TM-1", "TM-2", "TM-3"]);
      // A rejected or closed link does not count.
      await store.graph.updateEdge("EDG-1", { status: "rejected" });
      expect(await ids({ kind: "note", unlinked: true })).toEqual(["NOTE-1", "NOTE-2"]);
    });

    it("findEdges filters by endpoint, type, layer, state, time and confidence, sorted by ID", async () => {
      const store = await openWith();
      await appAndTeam(store);
      await store.graph.writeNode({ id: "AP-2", kind: "entity", layer: "core", type: "App", title: "Data app" });
      await store.graph.writeEdge({ id: "EDG-0", type: "OWNED_BY", from: "AP-2", to: "TM-1", layer: "core", state: "target", status: "proposed" });
      await store.graph.writeEdge({ id: "EDG-2", type: "OWNED_BY", from: "AP-2", to: "TM-1", layer: "core", confidence: 0.4, valid_to: "2026-01-01T00:00:00.000Z" });
      const ids = async (f: Parameters<Store["graph"]["findEdges"]>[0]) => (await store.graph.findEdges(f)).map((e) => e.id);
      // FEAT-060: a proposed edge is left out unless the filter asks for proposals.
      expect(await ids({})).toEqual(["EDG-1", "EDG-2"]);
      expect(await ids({ proposals: "include" })).toEqual(["EDG-0", "EDG-1", "EDG-2"]);
      expect(await ids({ proposals: "only" })).toEqual(["EDG-0"]);
      expect(await ids({ from: "AP-2", proposals: "include" })).toEqual(["EDG-0", "EDG-2"]);
      expect(await ids({ to: "TM-1", type: "OWNED_BY", layer: "core", proposals: "include" })).toEqual(["EDG-0", "EDG-1", "EDG-2"]);
      expect(await ids({ state: "target", proposals: "include" })).toEqual(["EDG-0"]);
      expect(await ids({ current: true, proposals: "include" })).toEqual(["EDG-0", "EDG-1"]);
      expect(await ids({ excludeStatus: ["proposed"], proposals: "include" })).toEqual(["EDG-1", "EDG-2"]);
      expect(await ids({ belowConfidence: 0.5, proposals: "include" })).toEqual(["EDG-0", "EDG-2"]);
      expect(await ids({ minConfidence: 0.5 })).toEqual(["EDG-1"]);
      // Rejected and superseded edges are kept but left out of default reads too.
      await store.graph.updateEdge("EDG-0", { status: "rejected" });
      await store.graph.updateEdge("EDG-2", { status: "superseded" });
      expect(await ids({})).toEqual(["EDG-1"]);
      expect(await ids({ proposals: "only" })).toEqual([]);
      expect(await ids({ proposals: "include" })).toEqual(["EDG-0", "EDG-1", "EDG-2"]);
    });

    it("deleteEdge and deleteNode remove a proposal from both rows (FEAT-060)", async () => {
      const store = await openWith();
      await appAndTeam(store);
      await store.graph.writeNode({ id: "TM-9", kind: "entity", layer: "core", type: "Team", title: "Proposed team", status: "proposed" });
      await store.graph.writeEdge({ id: "EDG-9", type: "OWNED_BY", from: "AP-1", to: "TM-9", layer: "core", status: "proposed" });
      await store.graph.deleteEdge("EDG-9");
      expect(await store.graph.getEdge("EDG-9")).toBeUndefined();
      expect(await store.graph.getTypedEdge("EDG-9")).toBeUndefined();
      await store.graph.writeEdge({ id: "EDG-10", type: "OWNED_BY", from: "AP-1", to: "TM-9", layer: "core", status: "proposed" });
      await store.graph.deleteNode("TM-9");
      expect(await store.graph.getNode("TM-9")).toBeUndefined();
      expect(await store.graph.getTypedNode("TM-9")).toBeUndefined();
      expect(await store.graph.getEdge("EDG-10")).toBeUndefined();
      expect(await store.graph.getNode("TM-1")).toBeDefined();
      await expect(store.graph.deleteEdge("EDG-9")).rejects.toMatchObject({ code: "not-found" });
      await expect(store.graph.deleteNode("TM-9")).rejects.toMatchObject({ code: "not-found" });
    });

    it("getNodes and getChunks leave out unknown IDs and repeat none", async () => {
      const store = await openWith();
      await appAndTeam(store);
      expect((await store.graph.getNodes(["TM-1", "AP-1", "TM-1", "X"])).map((n) => n.id).sort()).toEqual(["AP-1", "TM-1"]);
      expect(await store.graph.getNodes([])).toEqual([]);
      await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "N", note: { path: "a.md" } });
      await store.graph.writeChunk({ id: "C-1", node_id: "NOTE-1", heading_path: ["A"], text_ref: "a.md#L1-L5", entity_ids: ["TM-1"] });
      await store.graph.writeChunk({ id: "C-2", node_id: "NOTE-1", heading_path: ["B"], text_ref: "a.md#L6-L9" });
      expect((await store.graph.getChunks(["C-1", "C-1", "X"]))).toEqual([
        { id: "C-1", node_id: "NOTE-1", heading_path: ["A"], text_ref: "a.md#L1-L5", entity_ids: ["TM-1"], entity_types: [], domains: [] },
      ]);
      expect(await store.graph.deleteChunks("NOTE-1")).toBe(2);
      expect(await store.graph.deleteChunks("NOTE-1")).toBe(0);
      expect(await store.graph.getChunks(["C-1", "C-2"])).toEqual([]);
    });

    it("replaceNode rewrites every column but keeps kind, layer, type and edges", async () => {
      const store = await openWith();
      await appAndTeam(store);
      await store.graph.replaceNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app 2", summary: "New", props: { vendor: "Acme" } });
      expect(await store.graph.getNode("AP-1")).toMatchObject({ title: "Sales app 2", summary: "New", props: { vendor: "Acme" } });
      expect((await store.graph.getTypedNode("AP-1"))?.props).toEqual({ vendor: "Acme" });
      expect(await store.graph.getEdge("EDG-1")).toBeDefined();
      await expect(store.graph.replaceNode({ id: "AP-1", kind: "entity", layer: "core", type: "Team", title: "X" })).rejects.toMatchObject({ code: "bad-input" });
      await expect(store.graph.replaceNode({ id: "AP-9", kind: "entity", layer: "core", type: "App", title: "X" })).rejects.toMatchObject({ code: "not-found" });
    });

    it("AC-003.8: vector search filters by domain and orders by distance", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A", embedding: vec(1, 0) });
      await store.graph.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "B", embedding: vec(0.6, 0.4) });
      await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "C", embedding: vec(0.99, 0.01) });
      await store.graph.writeNode({ id: "TM-3", kind: "entity", layer: "core", type: "Team", title: "D", embedding: vec(0.9, 0.1) });
      const all = await store.vectors.nearestNodes(vec(1, 0), { k: 4 });
      expect(all.map((n) => n.id)).toEqual(["TM-1", "AP-1", "TM-3", "TM-2"]);
      const org = await store.vectors.nearestNodes(vec(1, 0), { k: 4, domain: "org" });
      expect(org.map((n) => n.id)).toEqual(["TM-1", "TM-3", "TM-2"]);
      expect(org.map((n) => n.distance)).toEqual([...org.map((n) => n.distance)].sort((a, b) => a - b));
      expect((await store.vectors.nearestNodes(vec(1, 0), { k: 2 })).map((n) => n.id)).toEqual(["TM-1", "AP-1"]);
      await expect(store.vectors.nearestNodes([1], { k: 1 })).rejects.toMatchObject({ code: "bad-input" });
      await expect(store.vectors.nearestNodes(vec(1, 0), { k: 1, domain: "x' OR 1=1" })).rejects.toMatchObject({ code: "bad-input" });
    });

    it("replaceNode keeps a node's embedding when none is given, and replaces it when one is", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A", embedding: vec(1, 0) });
      await store.graph.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "B", embedding: vec(0, 1) });
      await store.graph.replaceNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A renamed" });
      expect((await store.vectors.nearestNodes(vec(1, 0), { k: 1 }))[0]).toMatchObject({ id: "TM-1" });
      expect((await store.graph.getNode("TM-1"))!.title).toBe("A renamed");
      await store.graph.replaceNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "A renamed", embedding: vec(0, 1) });
      expect((await store.vectors.nearestNodes(vec(1, 0), { k: 2 })).map((n) => n.id).sort()).toEqual(["TM-1", "TM-2"]);
      expect((await store.vectors.nearestNodes(vec(0, 1), { k: 1 }))[0]!.distance).toBeCloseTo(0);
    });

    it("nearest chunks come back closest first", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "N", note: { path: "a.md" } });
      await store.graph.writeChunk({ id: "C-1", node_id: "NOTE-1", heading_path: ["A"], text_ref: "a.md:1-5", embedding: vec(0, 1) });
      await store.graph.writeChunk({ id: "C-2", node_id: "NOTE-1", heading_path: ["B"], text_ref: "a.md:6-9", embedding: vec(1, 0) });
      expect((await store.vectors.nearestChunks(vec(1, 0), { k: 2 })).map((c) => c.id)).toEqual(["C-2", "C-1"]);
    });

    it("writeChunks writes rows with and without vectors in one call, a whole-number vector included", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "N", note: { path: "a.md" } });
      await store.graph.writeChunks([
        { id: "C-1", node_id: "NOTE-1", heading_path: ["A"], text_ref: "a.md#L1-L5", terms: "ferry crossing", entity_ids: ["TM-1"], entity_types: ["Team"], domains: ["org"] },
        { id: "C-2", node_id: "NOTE-1", heading_path: [], text_ref: "a.md#L6-L9", embedding: vec(0.6, 0.8) },
        { id: "C-3", node_id: "NOTE-1", heading_path: ["B", "C"], text_ref: "a.md#L10-L12", embedding: vec(1, 0) },
        { id: "C-4", node_id: "NOTE-1", heading_path: ["D"], text_ref: "a.md#L13-L14", embedding: vec(0.25, 0.5) },
      ]);
      const chunks = (await store.graph.getChunks(["C-1", "C-2", "C-3", "C-4"])).sort((a, b) => a.id.localeCompare(b.id));
      expect(chunks).toEqual([
        { id: "C-1", node_id: "NOTE-1", heading_path: ["A"], text_ref: "a.md#L1-L5", entity_ids: ["TM-1"], entity_types: ["Team"], domains: ["org"] },
        { id: "C-2", node_id: "NOTE-1", heading_path: [], text_ref: "a.md#L6-L9", entity_ids: [], entity_types: [], domains: [] },
        { id: "C-3", node_id: "NOTE-1", heading_path: ["B", "C"], text_ref: "a.md#L10-L12", entity_ids: [], entity_types: [], domains: [] },
        { id: "C-4", node_id: "NOTE-1", heading_path: ["D"], text_ref: "a.md#L13-L14", entity_ids: [], entity_types: [], domains: [] },
      ]);
      expect((await store.vectors.nearestChunks(vec(1, 0), { k: 3 })).map((c) => c.id)).toEqual(["C-3", "C-2", "C-4"]);
      expect((await store.vectors.textChunks("crossing", { k: 5 })).map((c) => c.id)).toEqual(["C-1"]);
      await expect(store.graph.writeChunks([{ id: "C-5", node_id: "NOTE-1", heading_path: [], text_ref: "x", embedding: [1, 2] }])).rejects.toMatchObject({ code: "bad-input" });
      expect(await store.graph.getChunks(["C-5"])).toEqual([]);
    });

    it("countUses and setPriorities change the typed and the generic row in one batch; unknown IDs are skipped", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Ferry operations", use_count: 2 });
      await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "A rumour" });
      const counted = await store.graph.countUses([
        { id: "TM-1", count: 1, last_seen: "2026-11-20T00:00:00.000Z" },
        { id: "TM-1", count: 2, last_seen: "2026-11-21T00:00:00.000Z" },
        { id: "MEM-1", count: 1, last_seen: "2026-11-21T00:00:00.000Z" },
        { id: "NOPE", count: 1, last_seen: "2026-11-21T00:00:00.000Z" },
      ]);
      expect(counted.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
        { id: "MEM-1", layer: "working", last_seen: "2026-11-21T00:00:00.000Z", last_modified: null, use_count: 1, priority: null },
        { id: "TM-1", layer: "core", last_seen: "2026-11-21T00:00:00.000Z", last_modified: null, use_count: 5, priority: null },
      ]);
      await store.graph.setPriorities([
        { id: "TM-1", priority: 1 },
        { id: "MEM-1", priority: 0.35 },
        { id: "NOPE", priority: 0.5 },
      ]);
      expect(await store.graph.getNode("TM-1")).toMatchObject({ use_count: 5, priority: 1, last_seen: "2026-11-21T00:00:00.000Z" });
      expect(await store.graph.getTypedNode("TM-1")).toMatchObject({ use_count: 5, priority: 1, last_seen: "2026-11-21T00:00:00.000Z" });
      expect((await store.graph.getNode("MEM-1"))!.priority).toBeCloseTo(0.35);
      expect((await store.graph.priorityInputs(["TM-1"]))[0]).toMatchObject({ id: "TM-1", use_count: 5, priority: 1 });
      expect((await store.graph.priorityInputs()).map((n) => n.id)).toEqual(["MEM-1", "TM-1"]);
    });

    it("full-text search finds nodes by title, summary and aliases, and chunks by terms", async () => {
      const store = await openWith();
      await store.graph.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Ledger", summary: "Books payments" });
      await store.graph.writeNode({ id: "AP-2", kind: "entity", layer: "core", type: "App", title: "Portal", aliases: ["Gateway"] });
      await store.graph.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Finance" });
      expect((await store.vectors.textNodes("ledger", { k: 5 })).map((m) => m.id)).toEqual(["AP-1"]);
      expect((await store.vectors.textNodes("payments", { k: 5 })).map((m) => m.id)).toEqual(["AP-1"]);
      expect((await store.vectors.textNodes("gateway", { k: 5 })).map((m) => m.id)).toEqual(["AP-2"]);
      const both = await store.vectors.textNodes("ledger, portal!", { k: 5 });
      expect(both.map((m) => m.id).sort()).toEqual(["AP-1", "AP-2"]);
      expect(both.every((m) => m.score > 0)).toBe(true);
      expect(await store.vectors.textNodes("ledger portal", { k: 1 })).toHaveLength(1);
      expect(await store.vectors.textNodes(" -- ", { k: 5 })).toEqual([]);
      await store.graph.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "N", note: { path: "a.md" } });
      await store.graph.writeChunk({ id: "C-1", node_id: "NOTE-1", heading_path: [], text_ref: "a.md#L1-L2", terms: "invoice ledger" });
      await store.graph.writeChunk({ id: "C-2", node_id: "NOTE-1", heading_path: [], text_ref: "a.md#L3-L4", terms: "crew roster" });
      expect((await store.vectors.textChunks("roster", { k: 5 })).map((m) => m.id)).toEqual(["C-2"]);
    });

    describe("read path: pushed-down filters and graph version (B-1, B-5)", () => {
      async function seeded(): Promise<Store> {
        const store = await openWith();
        const g = store.graph;
        await g.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Sales app", props: { vendor: "Acme" } });
        await g.writeNode({ id: "AP-2", kind: "entity", layer: "core", type: "App", title: "Next sales app", state: "target" });
        await g.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
        await g.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "Idea" });
        await g.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "Sales", domain: "org", note: { path: "org/sales.md", note_kind: "hub" } });
        await g.writeEdge({ id: "E-1", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core" });
        await g.writeEdge({ id: "E-2", type: "OWNED_BY", from: "AP-2", to: "TM-1", layer: "core", state: "target" });
        await g.writeEdge({ id: "E-3", type: "DESCRIBES", from: "NOTE-1", to: "TM-1", layer: "core", props: { role: "primary" } });
        await g.writeEdge({ id: "E-4", type: "is about", from: "MEM-1", to: "AP-1", layer: "working" });
        return store;
      }
      const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

      it("findNodes and findEdges filter by type, kind and excluded state, and can skip props", async () => {
        const g = (await seeded()).graph;
        expect(ids(await g.findNodes({ kind: "entity", layer: "core", excludeState: "target" }))).toEqual(["AP-1", "TM-1"]);
        expect(ids(await g.findNodes({ kind: "entity", type: "App" }))).toEqual(["AP-1", "AP-2"]);
        expect((await g.findNodes({ type: "App" }, { props: false }))[0]!.props).toEqual({});
        expect((await g.findNodes({ type: "App" }))[0]!.props).toEqual({ vendor: "Acme" });
        expect(ids(await g.findEdges({ excludeState: "target", excludeTypes: ["DESCRIBES"] }))).toEqual(["E-1", "E-4"]);
        expect(ids(await g.findEdges({ types: ["OWNED_BY", "DESCRIBES"], layer: "core" }))).toEqual(["E-1", "E-2", "E-3"]);
        expect(ids(await g.findEdges({ fromKind: "note", toKind: "entity" }))).toEqual(["E-3"]);
        expect((await g.findEdges({ type: "DESCRIBES" }))[0]!.props).toEqual({ role: "primary" });
        expect((await g.findEdges({ type: "DESCRIBES" }, { props: false }))[0]!.props).toEqual({});
      });

      it("lists notes and typed rows", async () => {
        const g = (await seeded()).graph;
        expect(await g.listNotes()).toEqual([{ id: "NOTE-1", path: "org/sales.md", status: null }]);
        expect(await g.listNotes({ path: "org/sales.md" })).toEqual([{ id: "NOTE-1", path: "org/sales.md", status: null }]);
        expect(await g.listNotes({ path: "org/other.md" })).toEqual([]);
        expect(ids(await g.typedNodeRows("App"))).toEqual(["AP-1", "AP-2"]);
        expect(await g.typedNodeRows("Team")).toEqual([{ id: "TM-1", title: "Sales team", status: null, state: null, domain: "org" }]);
        expect(await g.typedEdgeRows("OWNED_BY")).toEqual([
          { id: "E-1", from: "AP-1", to: "TM-1", status: null, state: null, valid_to: null },
          { id: "E-2", from: "AP-2", to: "TM-1", status: null, state: "target", valid_to: null },
        ]);
      });

      it("the graph version moves after each write, not after a read", async () => {
        const g = (await seeded()).graph;
        const v0 = g.graphVersion();
        await g.getNode("AP-1");
        await g.findEdges({});
        await g.priorityInputs();
        expect(g.graphVersion()).toBe(v0);
        await g.updateNode("AP-1", { status: "active" });
        const v1 = g.graphVersion();
        expect(v1).toBeGreaterThan(v0);
        await g.atomic(async () => {
          await g.updateNode("AP-1", { status: "retired" });
          await g.updateNode("TM-1", { status: "retired" });
        });
        expect(g.graphVersion()).toBe(v1 + 1);
        await expect(g.updateNode("NOPE", { status: "x" })).rejects.toThrow();
        expect(g.graphVersion()).toBe(v1 + 2);
      });
    });

    it("AC-010.13: atomic: a graph operation's writes commit together or not at all, and nested calls join it", async () => {
      const store = await openWith();
      const g = store.graph;
      await expect(
        g.atomic(async () => {
          await g.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Sales team" });
          await g.atomic(() => g.writeNode({ id: "TM-2", kind: "entity", layer: "core", type: "Team", title: "Data team" }));
          expect(await g.getNode("TM-1")).toBeDefined(); // reads see the transaction's own writes
          throw new Error("fails half-way");
        }),
      ).rejects.toThrow("fails half-way");
      expect(await g.getNodes(["TM-1", "TM-2"])).toEqual([]);
      expect(await g.getTypedNode("TM-1")).toBeUndefined();
      // Writes from outside wait for the operation; reads from outside see it whole or not at all
      // (on the database they run on a read connection and see the last commit). A committed one keeps every write.
      const op = g.atomic(async () => {
        await g.writeNode({ id: "TM-3", kind: "entity", layer: "core", type: "Team", title: "Ops team" });
        await new Promise((r) => setTimeout(r, 20));
        await g.updateNode("TM-3", { aliases: ["Ops"] });
      });
      await new Promise((r) => setTimeout(r, 5));
      const outside = await g.getNode("TM-3");
      if (outside !== undefined) expect(outside).toMatchObject({ aliases: ["Ops"] });
      const write = g.writeNode({ id: "TM-4", kind: "entity", layer: "core", type: "Team", title: "Late team" });
      await op;
      await write;
      expect(await g.getNode("TM-3")).toMatchObject({ aliases: ["Ops"] });
      expect(await g.getNode("TM-4")).toBeDefined();
    });

    it("a named query cannot run inside an atomic graph operation", async () => {
      const store = await openWith();
      await expect(store.graph.atomic(() => store.graph.readQuery("MATCH (n:Node) RETURN n.id AS id"))).rejects.toMatchObject({ code: "read-only" });
    });

    it("type_label follows label_by on write: a property map, otherwise depth in the domain hierarchy", async () => {
      const store = await openWith(HIERARCHY);
      await store.graph.writeNode({ id: "OU-1", kind: "entity", layer: "core", type: "OrgUnit", title: "Finance", type_label: "Custom" });
      await store.graph.writeNode({ id: "OU-2", kind: "entity", layer: "core", type: "OrgUnit", title: "Accounting", props: { unit_kind: "team" } });
      await store.graph.writeNode({ id: "OU-3", kind: "entity", layer: "core", type: "OrgUnit", title: "Payables" });
      expect((await store.graph.getNode("OU-1"))!.type_label).toBe("Business unit");
      expect((await store.graph.getTypedNode("OU-2"))!.type_label).toBe("Team");
      // The edge write itself refreshes the label; no rewrite of the node is needed.
      await store.graph.writeEdge({ id: "EDG-1", type: "PART_OF", from: "OU-3", to: "OU-1", layer: "core" });
      expect((await store.graph.getNode("OU-3"))!.type_label).toBe("Department");
      expect((await store.graph.getTypedNode("OU-3"))!.type_label).toBe("Department");
      await store.graph.writeNode({ id: "OU-4", kind: "entity", layer: "core", type: "OrgUnit", title: "Invoices" });
      await store.graph.writeEdge({ id: "EDG-2", type: "PART_OF", from: "OU-4", to: "OU-3", layer: "core" });
      expect((await store.graph.getNode("OU-4"))!.type_label).toBe("Team");
      // A target edge does not move a baseline node (03 · Baseline and target).
      await store.graph.writeNode({ id: "OU-5", kind: "entity", layer: "core", type: "OrgUnit", title: "Treasury" });
      await store.graph.writeEdge({ id: "EDG-3", type: "PART_OF", from: "OU-5", to: "OU-3", layer: "core", state: "target" });
      expect((await store.graph.getNode("OU-5"))!.type_label).toBe("Business unit");
      // Closing a parent edge moves the child and its subtree up one level.
      await store.graph.updateEdge("EDG-1", { valid_to: new Date().toISOString() });
      expect((await store.graph.getNode("OU-3"))!.type_label).toBe("Business unit");
      expect((await store.graph.getNode("OU-4"))!.type_label).toBe("Department");
      expect((await store.graph.getTypedNode("OU-4"))!.type_label).toBe("Department");
    });

    it("a closed store refuses calls", async () => {
      const store = await openWith();
      await store.close();
      await expect(store.graph.getNode("TM-1")).rejects.toMatchObject({ code: "closed" });
    });
  });
}
