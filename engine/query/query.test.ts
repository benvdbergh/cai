import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadModel } from "../model/load.ts";
import { openStore, type Store } from "../store/index.ts";
import { prepareQueries, type QueryCatalog, type QueryTemplate } from "./index.ts";

const temps: string[] = [];
const open: Store[] = [];
afterEach(async () => {
  for (const s of open.splice(0)) await s.close().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(files: Record<"domains" | "types" | "relations", string>): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-query-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, "model", `${name}.yaml`), text);
  return dir;
}

async function openTracked(dir: string): Promise<Store> {
  const store = await openStore(dir, loadModel(dir), { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 });
  open.push(store);
  return store;
}

const DOMAINS = `
- id: org
  root: vault/org
  hierarchy_relation: PART_OF
- id: systems
  root: vault/systems
- id: ops
  root: vault/ops
`;
const TYPES = `
- { name: Team, prefix: TM, domain: org, label: Team }
- { name: Server, prefix: SV, domain: systems, label: Server }
- { name: App, prefix: AP, domain: systems, label: Application }
- { name: Proc, prefix: PR, domain: ops, label: Process }
`;
// Serving in both stored directions: a server HOSTS an app (forward); a process RUNS_ON an app (inverse).
const RELATIONS = `
- { type: PART_OF, from: [Team], to: [Team], cardinality: many, vocabulary: composition }
- { type: HOSTS, from: [Server], to: [App], cardinality: many, vocabulary: serving }
- { type: RUNS_ON, from: [Proc], to: [App], cardinality: many, vocabulary: serving, inverse: true }
- { type: OWNED_BY, from: [App, Proc], to: [Team], cardinality: one, vocabulary: assignment, inverse: true }
`;
// The same facts, named differently: an app SUPPORTS a process, stored in the term's direction.
const OTHER_RELATIONS = `
- { type: PART_OF, from: [Team], to: [Team], cardinality: many, vocabulary: composition }
- { type: SUPPORTS, from: [App], to: [Proc], cardinality: many, vocabulary: serving }
`;

const model = () => loadModel(workspace({ domains: DOMAINS, types: TYPES, relations: RELATIONS }));

async function seeded(relations = RELATIONS): Promise<{ store: Store; catalog: QueryCatalog }> {
  const dir = workspace({ domains: DOMAINS, types: TYPES, relations });
  const store = await openTracked(dir);
  const node = (id: string, type: string, title: string) => store.graph.writeNode({ id, kind: "entity", layer: "core", type, title });
  await node("SV-1", "Server", "Box one");
  await node("AP-1", "App", "Ledger");
  await node("PR-1", "Proc", "Close the books");
  await node("TM-1", "Team", "Finance");
  await node("TM-2", "Team", "Accounting");
  await node("TM-3", "Team", "Payables");
  return { store, catalog: prepareQueries(loadModel(dir)) };
}

describe("named query catalog (FEAT-004)", () => {
  it("prepares the seed templates and the impact hops (FEAT-011) for a model", () => {
    const catalog = prepareQueries(model());
    expect([...catalog.templates.keys()].sort()).toEqual(["domain-tree", "impact-hop", "impact-hop-back", "neighborhood", "related"]);
  });

  it("AC-004.1: a term expands to its relations, with the arrow reversed for inverse entries", () => {
    const catalog = prepareQueries(model(), [
      { name: "t", description: "", params: {}, cypher: "MATCH (a)-[r:{term:serving}]->(b) RETURN a.id AS a, b.id AS b" },
    ]);
    expect(catalog.expand("t").statements).toEqual([
      "MATCH (a)-[r:`HOSTS`]->(b) RETURN a.id AS a, b.id AS b",
      "MATCH (a)<-[r:`RUNS_ON`]-(b) RETURN a.id AS a, b.id AS b",
    ]);
    const left = prepareQueries(model(), [
      { name: "t", description: "", params: {}, cypher: "MATCH (a)<-[:{term:serving|composition}]-(b) RETURN a.id" },
    ]);
    expect(left.expand("t").statements).toEqual(["MATCH (a)<-[:`HOSTS`|`PART_OF`]-(b) RETURN a.id", "MATCH (a)-[:`RUNS_ON`]->(b) RETURN a.id"]);
  });

  it("expands hierarchy and types placeholders from the model", () => {
    const statements = prepareQueries(model(), [
      { name: "t", description: "", params: { d: { kind: "domain" } }, cypher: "MATCH (n:{types:$d})-[:{hierarchy:org}]->(p) RETURN n.id" },
    ]).expand("t", { d: "systems" }).statements;
    expect(statements).toEqual(["MATCH (n:`App`:`Server`)-[:`PART_OF`]->(p) RETURN n.id"]);
  });

  it("AC-004.6: domain-tree is refused for a domain without a hierarchy relation", () => {
    const catalog = prepareQueries(model());
    expect(() => catalog.expand("domain-tree", { domain: "ops" })).toThrow(/domain "ops" has no hierarchy relation/);
  });

  describe("AC-004.7: templates are checked when the catalog is prepared", () => {
    const bad = (cypher: string, params: QueryTemplate["params"] = {}) => () =>
      prepareQueries(model(), [{ name: "broken", description: "", params, cypher }]);
    it("refuses a write clause", () => {
      expect(bad("MATCH (n:Node) SET n.title = 'x' RETURN n.id")).toThrow(/Template "broken".*read-only.*SET/);
      expect(bad("CREATE (:Node {id: 'x'})")).toThrow(/CREATE/);
    });
    it("refuses an unknown placeholder", () => {
      expect(bad("MATCH (n:{kinds:core}) RETURN n.id")).toThrow(/Template "broken": unknown placeholder \{kinds:core\}/);
    });
    it("refuses an undeclared parameter", () => {
      expect(bad("MATCH (n:Node {id: $id}) RETURN n.id")).toThrow(/Template "broken": parameter "\$id" is not declared/);
      expect(bad("MATCH (a)-[:{term:$t}]->(b) RETURN a.id")).toThrow(/undeclared parameter "t"/);
    });
    it("refuses a term that is not a standard vocabulary term", () => {
      expect(bad("MATCH (a)-[:{term:hosting}]->(b) RETURN a.id")).toThrow(/hosting is not a standard vocabulary term/);
    });
    it("refuses a term placeholder outside a directed single-hop pattern", () => {
      expect(bad("MATCH (a)-[:{term:serving}]-(b) RETURN a.id")).toThrow(/directed single-hop/);
      expect(bad("MATCH (a)<-[:{term:serving}]->(b) RETURN a.id")).toThrow(/directed single-hop/);
    });
  });

  describe("AC-004.8: parameters are checked before anything runs", () => {
    const catalog = prepareQueries(model());
    it("refuses a missing required parameter", () => {
      expect(() => catalog.expand("related", { term: "serving" })).toThrow(/needs parameter "node_id"/);
    });
    it("refuses an unknown term or domain", () => {
      expect(() => catalog.expand("related", { node_id: "AP-1", term: "hosting" })).toThrow(/must be a vocabulary term/);
      expect(() => catalog.expand("domain-tree", { domain: "finance" })).toThrow(/names domain "finance", which the model does not declare/);
    });
    it("refuses a value of the wrong kind and an undeclared parameter", () => {
      expect(() => catalog.expand("neighborhood", { node_id: 7 })).toThrow(/"node_id" must be a string/);
      expect(() => catalog.expand("neighborhood", { node_id: "AP-1", include_working: "yes" })).toThrow(/must be true or false/);
      expect(() => catalog.expand("neighborhood", { node_id: "AP-1", depth: 2 })).toThrow(/has no parameter "depth"/);
    });
    it("refuses an unknown query", () => {
      expect(() => catalog.expand("impact", {})).toThrow(/no named query "impact"/);
    });
  });

  it("AC-004.11: an expansion is cached per structural values, and deterministic across catalogs", () => {
    const m = model();
    const a = prepareQueries(m);
    const first = a.expand("related", { node_id: "AP-1", term: "serving" });
    expect(a.expand("related", { node_id: "PR-1", term: "serving" })).toBe(first);
    expect(a.expand("related", { node_id: "AP-1", term: "assignment" })).not.toBe(first);
    expect(prepareQueries(m).expand("related", { node_id: "AP-1", term: "serving" })).toEqual(first);
  });

  describe("on a store", () => {
    it("AC-004.2: related follows a term in its reading through forward and inverse relations", async () => {
      const { store, catalog } = await seeded();
      await store.graph.writeEdge({ id: "EDG-1", type: "HOSTS", from: "SV-1", to: "AP-1", layer: "core" });
      await store.graph.writeEdge({ id: "EDG-2", type: "RUNS_ON", from: "PR-1", to: "AP-1", layer: "core" });
      // The app serves the process (stored as process RUNS_ON app); the server serves the app.
      expect(await catalog.run(store.graph, "related", { node_id: "AP-1", term: "serving" })).toEqual([
        { id: "PR-1", title: "Close the books", type: "Proc", domain: "ops", relation: "RUNS_ON" },
      ]);
      expect(await catalog.run(store.graph, "related", { node_id: "SV-1", term: "serving" })).toEqual([
        { id: "AP-1", title: "Ledger", type: "App", domain: "systems", relation: "HOSTS" },
      ]);
      expect(await catalog.run(store.graph, "related", { node_id: "PR-1", term: "serving" })).toEqual([]);
    });

    it("AC-004.3: the same template answers on a workspace that names the relation differently", async () => {
      const { store, catalog } = await seeded(OTHER_RELATIONS);
      await store.graph.writeEdge({ id: "EDG-1", type: "SUPPORTS", from: "AP-1", to: "PR-1", layer: "core" });
      expect(await catalog.run(store.graph, "related", { node_id: "AP-1", term: "serving" })).toEqual([
        { id: "PR-1", title: "Close the books", type: "Proc", domain: "ops", relation: "SUPPORTS" },
      ]);
    });

    it("AC-004.4: a term no relation declares returns no rows", async () => {
      const { store, catalog } = await seeded();
      expect(await catalog.run(store.graph, "related", { node_id: "AP-1", term: "flow" })).toEqual([]);
    });

    it("AC-004.5: domain-tree lists each entity of the domain with its parent", async () => {
      const { store, catalog } = await seeded();
      await store.graph.writeEdge({ id: "EDG-1", type: "PART_OF", from: "TM-2", to: "TM-1", layer: "core" });
      await store.graph.writeEdge({ id: "EDG-2", type: "PART_OF", from: "TM-3", to: "TM-2", layer: "core" });
      await store.graph.writeEdge({ id: "EDG-3", type: "PART_OF", from: "TM-3", to: "TM-1", layer: "core" });
      expect(await catalog.run(store.graph, "domain-tree", { domain: "org" })).toEqual([
        { id: "TM-1", title: "Finance", type: "Team", state: null, status: null, parent_id: null },
        { id: "TM-2", title: "Accounting", type: "Team", state: null, status: null, parent_id: "TM-1" },
        { id: "TM-3", title: "Payables", type: "Team", state: null, status: null, parent_id: "TM-1" },
        { id: "TM-3", title: "Payables", type: "Team", state: null, status: null, parent_id: "TM-2" },
      ]);
    });

    it("AC-066.15: domain-tree rows carry each entity's state and status", async () => {
      const { store, catalog } = await seeded();
      await store.graph.writeNode({ id: "TM-4", kind: "entity", layer: "core", type: "Team", title: "Treasury", state: "target", status: "active" });
      await store.graph.writeEdge({ id: "EDG-1", type: "PART_OF", from: "TM-4", to: "TM-1", layer: "core" });
      const rows = await catalog.run(store.graph, "domain-tree", { domain: "org" });
      expect(rows.find((row) => row.id === "TM-4")).toEqual({ id: "TM-4", title: "Treasury", type: "Team", state: "target", status: "active", parent_id: "TM-1" });
    });

    it("AC-004.9: a value parameter holding Cypher is matched as a value", async () => {
      const { store, catalog } = await seeded();
      const injection = "AP-1'}) MATCH (n) DETACH DELETE n //";
      expect(await catalog.run(store.graph, "neighborhood", { node_id: injection })).toEqual([]);
      expect(await store.graph.getNode("AP-1")).toMatchObject({ title: "Ledger" });
    });

    it("AC-004.10: the store's read-only query method refuses a write", async () => {
      const { store, catalog } = await seeded();
      await expect(store.graph.readQuery("MATCH (n:Node {id: 'AP-1'}) SET n.title = 'Changed'")).rejects.toMatchObject({ code: "read-only" });
      expect(await store.graph.getNode("AP-1")).toMatchObject({ title: "Ledger" });
      // The store keeps working after the refusal.
      expect(await store.graph.readQuery("MATCH (n:Node {id: $id}) RETURN n.title AS title", { id: "AP-1" })).toEqual([{ title: "Ledger" }]);
    });

    it("AC-004.12: neighborhood returns core neighbours with direction, working ones on request", async () => {
      const { store, catalog } = await seeded();
      await store.graph.writeEdge({ id: "EDG-1", type: "HOSTS", from: "SV-1", to: "AP-1", layer: "core" });
      await store.graph.writeEdge({ id: "EDG-2", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core" });
      await store.graph.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "Ledger migration idea" });
      await store.graph.writeEdge({ id: "EDG-3", type: "mentions", from: "MEM-1", to: "AP-1", layer: "working" });
      const core = await catalog.run(store.graph, "neighborhood", { node_id: "AP-1" });
      expect(core.map((r) => [r.direction, r.relation, r.id])).toEqual([
        ["in", "HOSTS", "SV-1"],
        ["out", "OWNED_BY", "TM-1"],
      ]);
      const all = await catalog.run(store.graph, "neighborhood", { node_id: "AP-1", include_working: true });
      expect(all.map((r) => [r.direction, r.relation, r.id, r.layer])).toEqual([
        ["in", "HOSTS", "SV-1", "core"],
        ["in", "mentions", "MEM-1", "working"],
        ["out", "OWNED_BY", "TM-1", "core"],
      ]);
    });
  });
});
