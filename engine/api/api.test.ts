// FEAT-016: the API contract. The first block checks the schema validator and the registry
// without a database; the second checks caid's answers against the registry on LadybugDB.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type Caid, startCaid } from "../caid/index.ts";
import { recordIngestBatch } from "../ingest/batch/batch.ts";
import { loadModel } from "../model/load.ts";
import { openStore, type Store } from "../store/index.ts";
import { API_VERSION, ApiError, CaidClient, ERROR_STATUS, fillPath, matchPath, operation, OPERATIONS, QUERY_TOOLS, toolInputSchema, validate } from "./index.ts";

describe("FEAT-016 schemas and registry", () => {
  it("AC-016.1: the validator reports each issue with its path and rule", () => {
    const schema = toolInputSchema(operation("search"));
    expect(validate(schema, { text: "ferry", limit: 5 })).toEqual([]);
    const issues = validate(schema, { limit: 0, kind: "person", extra: 1, include_working: "yes" });
    expect(issues.map((i) => [i.path, i.rule]).sort()).toEqual(
      [
        ["/text", "required"],
        ["/limit", "minimum"],
        ["/kind", "enum"],
        ["/extra", "additionalProperties"],
        ["/include_working", "type"],
      ].sort(),
    );
    expect(validate({ type: "integer" }, 1.5)[0]?.rule).toBe("type");
    expect(validate({ type: "number" }, 2)).toEqual([]);
    expect(validate({ type: "array", items: { type: "string" } }, ["a", 1])[0]?.path).toBe("/1");
  });

  it("AC-016.2: operations and tools have unique names, and path parameters match their paths", () => {
    const ids = OPERATIONS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    const routes = OPERATIONS.map((o) => `${o.method} ${o.path}`);
    expect(new Set(routes).size).toBe(routes.length);
    const tools = [...OPERATIONS.flatMap((o) => (o.tool ? [o.tool.name] : [])), ...QUERY_TOOLS.map((t) => t.name)];
    expect(new Set(tools).size).toBe(tools.length);
    for (const op of OPERATIONS) {
      const inPath = [...op.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      expect(Object.keys(op.pathParams ?? {}).sort()).toEqual(inPath);
      if (op.body) expect(op.body.type).toBe("object");
      if (op.method === "GET") expect(op.body).toBeUndefined();
      expect(op.response.type).toBe("object");
      if (op.tool) expect(op.tool.name).toMatch(/^[a-z][a-z_]*$/);
    }
  });

  it("AC-016.3: every error code maps to one HTTP status, and errors carry their code", () => {
    for (const status of Object.values(ERROR_STATUS)) expect(status).toBeGreaterThanOrEqual(400);
    const e = new ApiError("bad-param", "x", [{ path: "/a", rule: "type", message: "m" }]);
    expect([e.status, e.body()]).toEqual([400, { error: { code: "bad-param", message: "x", details: [{ path: "/a", rule: "type", message: "m" }] } }]);
    expect(new ApiError("not-found", "y").body()).toEqual({ error: { code: "not-found", message: "y" } });
  });

  it("path matching decodes parameters and fills them encoded", () => {
    expect(matchPath("/node/{id}", "/node/AP-1")).toEqual({ id: "AP-1" });
    expect(matchPath("/node/{id}", "/node/a%2Fb")).toEqual({ id: "a/b" });
    expect(matchPath("/node/{id}", "/node/")).toBeUndefined();
    expect(matchPath("/node/{id}", "/nodes/x")).toBeUndefined();
    expect(fillPath("/node/{id}", { id: "a/b" })).toBe("/node/a%2Fb");
  });
});

// ---- On LadybugDB ----------------------------------------------------------------------------

const DIM = 4;
// Ingest, extract and a bulk review decision run out of a 64 MB pool, the same limit the backup tests hit.
const STORE = { dimensions: DIM, bufferPoolBytes: 256 * 1024 * 1024 };
const temps: string[] = [];
const running: Caid[] = [];
afterEach(async () => {
  for (const c of running.splice(0)) await c.stop().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-api-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  mkdirSync(join(dir, "vault"));
  writeFileSync(join(dir, "workspace.yaml"), "name: api-test\n");
  writeFileSync(join(dir, "model", "domains.yaml"), "- id: org\n  root: vault/org\n- id: systems\n  root: vault/systems\n");
  writeFileSync(join(dir, "model", "types.yaml"), "- name: Team\n  prefix: TM\n  domain: org\n- name: App\n  prefix: AP\n  domain: systems\n");
  writeFileSync(join(dir, "model", "relations.yaml"), "- type: OWNED_BY\n  from: [App]\n  to: [Team]\n  cardinality: one\n  vocabulary: association\n");
  return dir;
}

/** Seed a small graph, then start caid on it (the store allows one writer, so seeding comes first). */
async function seeded(extra?: (g: Store["graph"]) => Promise<void>): Promise<{ dir: string; caid: Caid }> {
  const dir = workspace();
  const store = await openStore(dir, loadModel(dir), STORE);
  const g = store.graph;
  await g.writeNode({ id: "AP-1", kind: "entity", layer: "core", type: "App", title: "Ticketing portal", confidence: 0.9 });
  await g.writeNode({ id: "TM-1", kind: "entity", layer: "core", type: "Team", title: "Ferry operations" });
  await g.writeNode({ id: "AP-9", kind: "entity", layer: "core", type: "App", title: "Planned booking app", state: "target" });
  await g.writeNode({ id: "MEM-1", kind: "entity", layer: "working", title: "Ticketing is slow on Mondays" });
  await g.writeNode({ id: "NOTE-1", kind: "note", layer: "core", title: "Ticketing portal", note: { path: "vault/systems/ticketing.md" } });
  await g.writeNode({ id: "SRC-1", kind: "source", layer: "core", title: "Wiki page", source: { source_kind: "confluence_page", locator: "https://wiki.example/p/1" } });
  // Accepted, so the start-up conversion of the old review queue (FEAT-060) leaves it current.
  await g.writeEdge({
    id: "EDG-1",
    type: "OWNED_BY",
    from: "AP-1",
    to: "TM-1",
    layer: "core",
    confidence: 0.5,
    valid_from: "2026-11-01T00:00:00.000Z",
    evidence: ["vault/systems/ticketing.md"],
    props: { accepted_at: "2026-12-01T00:00:00.000Z" },
  });
  await g.writeEdge({ id: "EDG-2", type: "DESCRIBES", from: "NOTE-1", to: "AP-1", layer: "core", props: { role: "primary" } });
  await g.writeEdge({ id: "EDG-3", type: "HAS_SOURCE", from: "AP-1", to: "SRC-1", layer: "core", props: { direction: "linked" } });
  await g.writeEdge({ id: "EDG-4", type: "MENTIONS", from: "MEM-1", to: "AP-1", layer: "working" });
  await g.writeEdge({ id: "EDG-5", type: "OWNED_BY", from: "AP-9", to: "TM-1", layer: "core", state: "target" });
  await extra?.(g);
  await store.close();
  const caid = await startCaid(dir, { port: 0, store: STORE, dailyBackups: false, dailyPriority: false });
  running.push(caid);
  return { dir, caid };
}

function raw(caid: Caid, method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<{ status: number; headers: Record<string, unknown>; body: any }> {
  const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
  return new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", port: caid.port, method, path, headers: { authorization: `Bearer ${token}`, ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, headers: res.headers, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) }));
    });
    req.on("error", fail);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

describe("FEAT-016 on caid", () => {
  it("AC-016.4: each operation's answer matches its response schema", async () => {
    const { dir } = await seeded();
    const client = new CaidClient({ workspace: dir });
    const git = (args: string[]) => execFileSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd: dir, stdio: "pipe" });
    mkdirSync(join(dir, "vault", "systems"), { recursive: true });
    writeFileSync(join(dir, "vault", "systems", "ticketing.md"), "---\ntitle: Ticketing portal\nnote_kind: entity\nstatus: active\nsummary: Ticketing\nentity_id: AP-1\n---\n\n# Ticketing portal\n");
    writeFileSync(join(dir, "vault", "systems", "sync.md"), "# Sync\n\n## Follow-ups\n\n- [ ] Renew the ticketing licence.\n\nEntity: [[Ticketing portal]]\n");
    writeFileSync(join(dir, ".gitignore"), ".state/\n");
    git(["init", "-q", "-b", "main"]);
    git(["config", "user.name", "Api Tester"]);
    git(["config", "user.email", "api@example.com"]);
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "Initial."]);
    writeFileSync(join(dir, "vault", "systems", "batch-note.md"), "---\ntitle: Batch\nnote_kind: note\nstatus: active\nsummary: Batch\n---\n\n# Batch\n");
    const batch = await recordIngestBatch(dir, { id: "batch-api", files: ["vault/systems/batch-note.md"] });
    const preview = await client.call(operation("model.propose"), {});
    expect([preview.status, validate(operation("model.propose").response, preview.body)]).toEqual([200, []]);
    const proposalId = (preview.body as { id: string }).id;
    // Args may be computed from an earlier answer: working.archive takes the item remember created.
    let remembered = "";
    let proposed = "";
    const calls: [string, Record<string, unknown> | (() => Record<string, unknown>)][] = [
      ["workspace.get", {}],
      ["model.get", {}],
      ["search", { text: "ticketing", include_working: true }],
      ["node.get", { id: "AP-1", include_working: true, include_target: true }],
      ["graph.query", { name: "neighborhood", params: { node_id: "AP-1" } }],
      ["graph.backup", {}],
      ["ingest.run", {}],
      ["ingest.last", {}],
      ["edges.set", { id: "AP-1", edges: [{ type: "OWNED_BY", to: "TM-1", confidence: 0.9 }, { type: "OWNED_BY", to: "AP-1", confidence: 0.9 }] }],
      ["proposals.change", { target: "EDG-1", values: { confidence: 0.4 }, evidence: ["vault/systems/ticketing.md"], rationale: "Ownership is shared" }],
      ["proposals.edit", () => ({ id: proposed, confidence: 0.45 })],
      [
        "proposals.set",
        {
          title: "Ticketing ownership",
          rationale: "The sync note names a new team",
          nodes: [{ ref: "ops", type: "Team", title: "Ticketing ops" }],
          edges: [{ from: "AP-1", type: "OWNED_BY", to: "ref:ops", confidence: 0.7 }],
        },
      ],
      ["working.remember", { title: "Ticketing portal", relations: [{ relation: "is slow for", to: "TM-1" }] }],
      ["working.remember", { title: "New idea", evidence: ["session:1"] }],
      ["sources.create", { title: "Ops dashboard", source_kind: "dashboard", locator: "https://bi.example/ops" }],
      ["working.promote", { id: "MEM-1", type: "App", confidence: 0.9 }],
      ["ingest.decide", { id: "NOTE-1", decision: "ignore" }],
      ["ingest.scan", {}],
      ["ingest.plan", {}],
      ["ingest.apply", {}],
      ["ingest.batches", {}],
      ["ingest.revert", { id: batch.id }],
      ["ingest.items.list", {}],
      ["ingest.items.paste", { text: "Sort this note.\n" }],
      ["ingest.extract", { path: "systems/sync.md" }],
      ["review.list", {}],
      ["review.decide", { id: "bulk", decision: "confirm", min_confidence: 0.99 }],
      ["notifications.list", {}],
      ["notifications.seen", { all: true }],
      ["health.get", {}], // covers: AC-050.7
      ["working.list", { include_archived: true }],
      ["working.archive", () => ({ id: remembered })],
      ["nodes.create", { type: "App", title: "Stub app" }],
      ["nodes.retire", { id: "AP-9", status: "archived" }],
      ["graph.query", { name: "gap", params: {} }],
      ["ingest.folders.graduate", { folder: "empty-folder", dry_run: false }],
      ["viewpoints.save", { id: "apps", viewpoint: { title: "Apps", scope: { domains: ["systems"], types: ["App"] }, layout: "list" } }],
      ["viewpoints.list", {}],
      ["viewpoints.get", { id: "apps" }],
      ["viewpoints.run", { id: "apps" }],
      ["viewpoints.delete", { id: "apps" }],
      ["model.propose", {}],
      ["model.apply", { id: proposalId }],
    ];
    expect([...new Set(calls.map((c) => c[0]))].sort()).toEqual(OPERATIONS.map((o) => o.id).sort());
    for (const [id, given] of calls) {
      const op = operation(id);
      const reply = await client.call(op, typeof given === "function" ? given() : given);
      const created = (reply.body as { node_id?: unknown; outcome?: unknown } | undefined) ?? {};
      if (id === "working.remember" && created.outcome === "created" && typeof created.node_id === "string") remembered = created.node_id;
      if (id === "proposals.change") proposed = (reply.body as { id: string }).id;
      expect([id, reply.status]).toEqual([id, 200]);
      expect([id, validate(op.response, reply.body)]).toEqual([id, []]);
    }
  });

  it("AC-016.5: every answer names the API version; a request for another version is refused", async () => {
    const { caid } = await seeded();
    const ok = await raw(caid, "GET", "/workspace", { "cai-api-version": String(API_VERSION) });
    expect([ok.status, ok.headers["cai-api-version"], ok.body.api_version]).toEqual([200, "1", 1]);
    const bad = await raw(caid, "GET", "/workspace", { "cai-api-version": "2" });
    expect([bad.status, bad.body.error.code, bad.headers["cai-api-version"]]).toEqual([400, "unsupported-version", "1"]);
    const missing = await raw(caid, "GET", "/nope");
    expect(missing.headers["cai-api-version"]).toBe("1");
  });

  it("AC-016.6: a body or query that fails its schema is 400 bad-param with each issue in details", async () => {
    const { caid } = await seeded();
    const bad = await raw(caid, "POST", "/search", { "content-type": "application/json" }, JSON.stringify({ text: "", extra: true }));
    expect([bad.status, bad.body.error.code]).toEqual([400, "bad-param"]);
    expect(bad.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(["/extra", "/text"]);
    const query = await raw(caid, "GET", "/node/AP-1?include_working=maybe");
    expect([query.status, query.body.error.code, query.body.error.details[0].path]).toEqual([400, "bad-param", "/include_working"]);
    const notObject = await raw(caid, "POST", "/search", {}, "[1]");
    expect([notObject.status, notObject.body.error.code]).toEqual([400, "bad-request"]);
  });

  it("AC-016.7: GET /node/{id} returns notes, sources and edges under the default visibility, and 404 for an unknown node", async () => {
    const { dir } = await seeded();
    const client = new CaidClient({ workspace: dir });
    const node = operation("node.get");
    const plain = (await client.call(node, { id: "AP-1" })).body as any;
    expect(plain.node).toMatchObject({ id: "AP-1", type: "App", domain: "systems", layer: "core" });
    expect(plain.notes).toEqual([
      { id: "NOTE-1", title: "Ticketing portal", path: "vault/systems/ticketing.md", role: "primary", edge_id: "EDG-2", confidence: null, valid_from: expect.any(String), valid_to: null },
    ]);
    expect(plain.sources).toEqual([{ id: "SRC-1", title: "Wiki page", source_kind: "confluence_page", locator: "https://wiki.example/p/1", direction: "linked" }]);
    expect(plain.edges.map((e: any) => [e.id, e.type, e.direction, e.node.id, e.flagged])).toEqual([["EDG-1", "OWNED_BY", "out", "TM-1", true]]);
    const all = (await client.call(node, { id: "TM-1", include_target: true })).body as any;
    expect(all.edges.map((e: any) => e.id)).toEqual(["EDG-1", "EDG-5"]);
    const working = (await client.call(node, { id: "AP-1", include_working: true })).body as any;
    expect(working.edges.map((e: any) => e.id)).toEqual(["EDG-4", "EDG-1"]); // by relation type: MENTIONS, then OWNED_BY
    const missing = await client.call(node, { id: "AP-404" });
    expect([missing.status, (missing.body as any).error.code]).toEqual([404, "not-found"]);
  });

  // covers: AC-063.15
  it("AC-063.15: each edge of GET /node/{id} carries its evidence, valid_from, and the other end's type label and state", async () => {
    const { dir } = await seeded();
    const client = new CaidClient({ workspace: dir });
    const body = (await client.call(operation("node.get"), { id: "TM-1", include_target: true })).body as any;
    const [owned, planned] = body.edges;
    expect(owned).toMatchObject({ id: "EDG-1", evidence: ["vault/systems/ticketing.md"], valid_from: "2026-11-01T00:00:00.000Z" });
    expect(owned.node).toMatchObject({ id: "AP-1", type: "App", state: null }); // seeded without a state
    expect(owned.node).toHaveProperty("type_label");
    expect(planned).toMatchObject({ id: "EDG-5", evidence: [] });
    expect(typeof planned.valid_from).toBe("string"); // the store stamps the write time when none is given
    expect(planned.node).toMatchObject({ id: "AP-9", state: "target" });
    expect(validate(operation("node.get").response, body)).toEqual([]);
  });

  // covers: AC-074.1, AC-074.2, AC-074.5, AC-074.6
  it("AC-074.1, AC-074.5, AC-074.6: GET /node/{id} reads current links; include_history, relation, limit and offset come from the query string", async () => {
    const { caid } = await seeded(async (g) => {
      // The edge EDG-1 replaced: closed, so it is history.
      await g.writeEdge({ id: "EDG-0", type: "OWNED_BY", from: "AP-1", to: "TM-1", layer: "core", valid_from: "2026-10-01T00:00:00.000Z", valid_to: "2026-11-01T00:00:00.000Z", props: { superseded_by: "EDG-1" } });
    });
    const current = (await raw(caid, "GET", "/node/AP-1")).body;
    expect([current.edges.map((e: any) => [e.id, e.valid_to, e.role]), current.totals]).toEqual([[["EDG-1", null, null]], { notes: 1, sources: 1, edges: 1 }]);
    const history = (await raw(caid, "GET", "/node/AP-1?include_history=true")).body;
    expect(history.edges.map((e: any) => [e.id, e.valid_to, e.superseded_by])).toEqual([
      ["EDG-0", "2026-11-01T00:00:00.000Z", "EDG-1"],
      ["EDG-1", null, null],
    ]);
    expect(validate(operation("node.get").response, history)).toEqual([]);
    const links = (await raw(caid, "GET", "/node/AP-1?relation=DESCRIBES")).body;
    expect([links.notes.map((n: any) => [n.id, n.edge_id, n.role]), links.sources, links.edges, links.totals]).toEqual([[["NOTE-1", "EDG-2", "primary"]], [], [], { notes: 1, sources: 0, edges: 0 }]);
    const paged = (await raw(caid, "GET", "/node/AP-1?include_history=true&limit=1&offset=1")).body;
    expect([paged.edges.map((e: any) => e.id), paged.totals.edges, paged.notes]).toEqual([["EDG-1"], 2, []]);
    const bad = await raw(caid, "GET", "/node/AP-1?limit=0");
    expect([bad.status, bad.body.error.code, bad.body.error.details[0].path]).toEqual([400, "bad-param", "/limit"]);
  });
});
