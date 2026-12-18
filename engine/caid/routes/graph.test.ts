// caid endpoints for graph writes and impact (FEAT-010 to FEAT-012). Runs on LadybugDB.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AutonomyGate, readAutonomySettings } from "../../autonomy/index.ts";
import { entities, STORE_OPTIONS, testWorkspace } from "../../graph/testing.ts";
import { DEFAULT_GRAPH_SETTINGS, proposeEdge, rejectEdge } from "../../graph/index.ts";
import { loadModel } from "../../model/load.ts";
import { openStore } from "../../store/index.ts";
import { type Caid, CaidStartError, startCaid } from "../index.ts";
import { ingestItemHandlers } from "./ingest.ts";
import { gateOperation } from "../dispatch.ts";
import { operation } from "../../api/index.ts";

const temps: string[] = [];
const running: Caid[] = [];
afterEach(async () => {
  for (const c of running.splice(0)) await c.stop().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function workspaceWith(ids: string[], yaml?: string): Promise<string> {
  const dir = testWorkspace(yaml);
  temps.push(dir);
  const store = await openStore(dir, loadModel(dir), STORE_OPTIONS);
  await entities(store, ids);
  await store.close();
  return dir;
}

async function start(dir: string): Promise<Caid> {
  const caid = await startCaid(dir, { port: 0, store: STORE_OPTIONS, dailyBackups: false, dailyPriority: false });
  running.push(caid);
  return caid;
}

/** Calls as an agent through cai-mcp would (the cai-actor header), so the autonomy levels apply. */
function call(caid: Caid, method: string, path: string, body?: unknown, actor: "agent" | "user" = "agent"): Promise<{ status: number; body: any }> {
  const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
  return new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", port: caid.port, method, path, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(actor === "agent" ? { "cai-actor": "agent" } : {}) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        ok({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : undefined });
      });
    });
    req.on("error", fail);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

describe("caid graph write endpoints and impact (FEAT-010, FEAT-011, FEAT-012)", () => {
  it("AC-010.10: PUT /nodes/{id}/edges reconciles each edge and logs the action", async () => {
    const dir = await workspaceWith(["PR-1", "AP-1", "TM-1"]);
    const caid = await start(dir);
    const r = await call(caid, "PUT", "/nodes/PR-1/edges", {
      edges: [
        { type: "RUNS_ON", to: "AP-1", confidence: 0.9, evidence: ["vault/p.md"] },
        { type: "OWNED_BY", to: "TM-1", confidence: 0.5 },
        { type: "RUNS_ON", to: "TM-1", confidence: 0.9 },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.body.results.map((x: { outcome: string }) => x.outcome)).toEqual(["add", "add", "refused"]);
    expect(r.body.results[1].queued).toBe(true);
    const log = readFileSync(join(dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.filter((l) => l.class === "core.write")).toHaveLength(3);
    expect((await call(caid, "PUT", "/nodes/XX-1/edges", { edges: [] })).status).toBe(404);
    expect((await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "RUNS_ON", to: "AP-1", confidence: 0.9, colour: 1 }] })).status).toBe(400);
  });

  it("AC-010.7: a user's PUT /nodes/{id}/edges revives a rejected edge; an agent's does not", async () => {
    const dir = await workspaceWith(["PR-1", "AP-1"]);
    const store = await openStore(dir, loadModel(dir), STORE_OPTIONS);
    const edge = await proposeEdge(store, loadModel(dir), DEFAULT_GRAPH_SETTINGS, { type: "RUNS_ON", from: "PR-1", to: "AP-1", confidence: 0.9 });
    await rejectEdge(store, edge.edge_id!);
    await store.close();
    const caid = await start(dir);
    const edges = { edges: [{ type: "RUNS_ON", to: "AP-1", confidence: 0.9 }] };
    expect((await call(caid, "PUT", "/nodes/PR-1/edges", edges)).body.results[0]).toMatchObject({ outcome: "ignore" });
    expect((await call(caid, "PUT", "/nodes/PR-1/edges", edges, "user")).body.results[0]).toMatchObject({ outcome: "update", edge_id: edge.edge_id });
  });

  it("AC-010.11: a set_edges edge that supersedes a core edge is checked as edge.supersede", async () => {
    // core.write at auto applies the agent's edges; edge.supersede at notify runs the supersede and logs it with its own class.
    const dir = await workspaceWith(["PR-1", "TM-1", "TM-2", "TM-3"], "name: graph-test\nautonomy:\n  core.write: auto\n  edge.supersede: notify\n");
    const caid = await start(dir);
    await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "OWNED_BY", to: "TM-1", confidence: 0.9 }] });
    const r = await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "OWNED_BY", to: "TM-2", confidence: 0.3 }] });
    expect(r.body.results[0]).toMatchObject({ outcome: "supersede", queued: false });
    const log = readFileSync(join(dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.filter((l) => l.class === "edge.supersede")).toEqual([expect.objectContaining({ level: "notify", outcome: "execute", notify: true })]);
  });

  it("AC-010.11: at the default edge.supersede level the successor is stored as a proposal; blocked refuses it", async () => {
    const dir = await workspaceWith(["PR-1", "TM-1", "TM-2"], "name: graph-test\nautonomy:\n  core.write: auto\n");
    const caid = await start(dir);
    const first = await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "OWNED_BY", to: "TM-1", confidence: 0.9 }] });
    const held = await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "OWNED_BY", to: "TM-2", confidence: 0.95 }] });
    expect(held.body.results[0]).toMatchObject({ outcome: "supersede", queued: true, pending_supersede: first.body.results[0].edge_id });
    const node = await call(caid, "GET", "/node/PR-1");
    expect(node.body.edges.filter((e: { type: string }) => e.type === "OWNED_BY").map((e: { id: string }) => e.id)).toEqual([first.body.results[0].edge_id]);

    const blockedDir = await workspaceWith(["PR-1", "TM-1", "TM-2"], "name: graph-test\nautonomy:\n  core.write: auto\n  edge.supersede: blocked\n");
    const blocked = await start(blockedDir);
    await call(blocked, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "OWNED_BY", to: "TM-1", confidence: 0.9 }] });
    const refused = await call(blocked, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "OWNED_BY", to: "TM-2", confidence: 0.9 }] });
    expect(refused).toMatchObject({ status: 403, body: { error: { code: "blocked" } } });
  });

  it("AC-060.13: at the default core.write level an agent's edge is a proposal at any confidence; a user's applies", async () => {
    const dir = await workspaceWith(["PR-1", "AP-1", "AP-2"]);
    const caid = await start(dir);
    const agent = await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "RUNS_ON", to: "AP-1", confidence: 0.95 }] });
    expect(agent.body.results[0]).toMatchObject({ outcome: "add", queued: true });
    const user = await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "RUNS_ON", to: "AP-2", confidence: 0.2 }] }, "user");
    expect(user.body.results[0]).toMatchObject({ outcome: "add", queued: false });
    const node = await call(caid, "GET", "/node/PR-1");
    expect(node.body.edges.map((e: { node: { id: string } }) => e.node.id)).toEqual(["AP-2"]);
    const queue = await call(caid, "GET", "/review?kind=edge", undefined, "user");
    expect(queue.body.items.map((i: { target_id: string }) => i.target_id)).toEqual([agent.body.results[0].edge_id]);
  });

  it("AC-060.14, AC-060.9: an agent proposes a confidence change on MCP; an edit refused by the catalog names its field", async () => {
    const dir = await workspaceWith(["PR-1", "AP-1", "TM-1"]);
    const caid = await start(dir);
    const current = await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "RUNS_ON", to: "AP-1", confidence: 0.9 }] }, "user");
    const id = current.body.results[0].edge_id as string;
    const change = await call(caid, "POST", "/proposals", { target: id, values: { confidence: 0.85 }, evidence: ["vault/meeting.md"], rationale: "One team deviates" });
    expect(change).toMatchObject({ status: 200, body: { kind: "edge", outcome: "update", proposes: id } });
    const queue = await call(caid, "GET", "/review?kind=edge", undefined, "user");
    expect(queue.body.items).toEqual([expect.objectContaining({ target_id: change.body.id, confidence: 0.85, original: expect.objectContaining({ id, confidence: 0.9 }) })]);

    const refused = await call(caid, "PATCH", `/proposals/${change.body.id}`, { to: "TM-1" }, "user");
    expect(refused).toMatchObject({ status: 409, body: { error: { code: "conflict", details: [{ path: "/to", rule: "endpoint-not-allowed" }] } } });
    const edited = await call(caid, "PATCH", `/proposals/${change.body.id}`, { confidence: 0.8 }, "user");
    expect(edited).toMatchObject({ status: 200, body: { id: change.body.id, kind: "edge", replaced: null } });
    const accepted = await call(caid, "POST", `/review/edge:${change.body.id}/decide`, { decision: "confirm" }, "user");
    expect(accepted.status).toBe(200);
    const node = await call(caid, "GET", "/node/PR-1");
    expect(node.body.edges).toEqual([expect.objectContaining({ id, confidence: 0.8 })]);
    expect((await call(caid, "PATCH", "/proposals/EDG-nope", { confidence: 0.1 }, "user")).status).toBe(404);
    expect((await call(caid, "PATCH", `/proposals/${id}`, { confidence: 0.1 }, "user")).status).toBe(409);
  });

  it("a later refused edge writes nothing, and the log records edge.supersede rather than an executed core.write", async () => {
    const yaml = "name: graph-test\nautonomy:\n  core.write: auto\n  edge.supersede: blocked\n";
    const dir = await workspaceWith(["PR-1", "AP-1", "TM-1", "TM-2"], yaml);
    const caid = await start(dir);
    const first = await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "OWNED_BY", to: "TM-1", confidence: 0.9 }] });
    const before = readFileSync(join(dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").length;
    const refused = await call(caid, "PUT", "/nodes/PR-1/edges", {
      edges: [
        { type: "RUNS_ON", to: "AP-1", confidence: 0.9 },
        { type: "OWNED_BY", to: "TM-2", confidence: 0.9 },
      ],
    });
    expect(refused).toMatchObject({ status: 403, body: { error: { code: "blocked" } } });
    const node = await call(caid, "GET", "/node/PR-1");
    expect(node.body.edges.filter((e: { type: string }) => e.type === "RUNS_ON")).toEqual([]);
    expect(node.body.edges.filter((e: { type: string }) => e.type === "OWNED_BY").map((e: { id: string }) => e.id)).toEqual([first.body.results[0].edge_id]);
    const added = readFileSync(join(dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").slice(before).map((l) => JSON.parse(l));
    expect(added).toEqual([expect.objectContaining({ class: "edge.supersede", level: "blocked", outcome: "refuse" })]);

    // The second edge would supersede the first edge of the same request, which is not in the graph yet.
    const fresh = await workspaceWith(["PR-1", "TM-1", "TM-2"], yaml);
    const blocked = await start(fresh);
    const both = await call(blocked, "PUT", "/nodes/PR-1/edges", {
      edges: [
        { type: "OWNED_BY", to: "TM-1", confidence: 0.9 },
        { type: "OWNED_BY", to: "TM-2", confidence: 0.9 },
      ],
    });
    expect(both).toMatchObject({ status: 403, body: { error: { code: "blocked" } } });
    expect((await call(blocked, "GET", "/node/PR-1")).body.edges.filter((e: { type: string }) => e.type === "OWNED_BY")).toEqual([]);
    const log = readFileSync(join(fresh, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.some((l) => l.class === "core.write" && l.outcome === "execute")).toBe(false);
    expect(log).toEqual([expect.objectContaining({ class: "edge.supersede", level: "blocked", outcome: "refuse" })]);
  });

  it("AC-011.10: POST /graph/query with name impact answers grouped by term; GET /model lists the vocabulary", async () => {
    const dir = await workspaceWith(["PR-1", "AP-1"]);
    const caid = await start(dir);
    await call(caid, "PUT", "/nodes/PR-1/edges", { edges: [{ type: "RUNS_ON", to: "AP-1", confidence: 0.9 }] }, "user");
    const r = await call(caid, "POST", "/graph/query", { name: "impact", params: { node_id: "AP-1" } });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ rows: [expect.objectContaining({ term: "serving", travel: "source-to-target", id: "PR-1", relation: "RUNS_ON", distance: 1, via: "AP-1" })] });
    expect((await call(caid, "POST", "/graph/query", { name: "impact", params: { node_id: "AP-1", depth: 0 } })).body.error.code).toBe("bad-param");
    const model = await call(caid, "GET", "/model");
    expect(model.body.vocabulary.find((t: { term: string }) => t.term === "serving").relations[0].type).toBe("RUNS_ON");
  });

  it("AC-012.11: POST /working remembers; an agent's promote and merge wait for a person at the default levels", async () => {
    const dir = await workspaceWith(["AP-1"]);
    const caid = await start(dir);
    const r = await call(caid, "POST", "/working", { title: "Ledger service", evidence: ["e1", "e2"] });
    expect(r).toMatchObject({ status: 200, body: { outcome: "created" } });
    const id = r.body.node_id as string;
    const promoted = await call(caid, "POST", `/working/${id}/promote`, { type: "App", confidence: 0.95 });
    expect(promoted.body).toMatchObject({ status: "queued", decision: { class: "working.promote", level: "propose" } });
    const merged = await call(caid, "POST", `/working/${id}/promote`, { merge_into: "AP-1" });
    expect(merged.body).toMatchObject({ status: "queued", decision: { class: "working.merge" } });
    expect((await call(caid, "POST", "/working", { summary: "no title" })).status).toBe(400);
    // covers: AC-012.14. Only a live working node is promoted or merged, even when the call would be queued.
    expect((await call(caid, "POST", "/working/AP-1/promote", { type: "App", confidence: 0.95 })).status).toBe(409);
    expect((await call(caid, "POST", `/working/${id}/promote`, { merge_into: "PR-404" })).status).toBe(409);
    expect((await call(caid, "POST", "/working/MEM-404/promote", { type: "App", confidence: 0.95 })).status).toBe(404);
  });

  it("AC-012.12, AC-070.8: at autonomy level auto, an agent's promote runs at any confidence, and the node takes the value the agent set", async () => {
    const dir = await workspaceWith([], "name: graph-test\nautonomy:\n  working.promote: auto\n");
    const caid = await start(dir);
    const id = (await call(caid, "POST", "/working", { title: "Ledger service" })).body.node_id as string;
    const r = await call(caid, "POST", `/working/${id}/promote`, { type: "App", confidence: 0.4 });
    expect(r.status).toBe(200);
    expect(r.body.node_id).toMatch(/^AP-/);
    expect((await call(caid, "GET", `/node/${r.body.node_id}`)).body.node.confidence).toBe(0.4);
    const other = (await call(caid, "POST", "/working", { title: "Payroll service" })).body.node_id as string;
    const unrated = await call(caid, "POST", `/working/${other}/promote`, { type: "App" });
    expect((await call(caid, "GET", `/node/${unrated.body.node_id}`)).body.node.confidence).toBeNull();
  });

  it("AC-071.7, AC-071.8: POST /sources creates a source once per URL; an agent at core.write propose gets a proposal", async () => {
    const dir = await workspaceWith([], "name: graph-test\nautonomy:\n  core.write: propose\n");
    const caid = await start(dir);
    const body = { title: "Ops dashboard", source_kind: "dashboard", locator: "https://bi.example/ops" };
    const mine = await call(caid, "POST", "/sources", body, "user");
    expect(mine.status).toBe(200);
    expect(mine.body.node_id).toMatch(/^SRC-/);
    expect((await call(caid, "GET", `/node/${mine.body.node_id}`)).body.node).toMatchObject({ kind: "source", status: "active", domain: null });
    expect((await call(caid, "POST", "/sources", body, "user")).body).toMatchObject({ node_id: mine.body.node_id, existing: true });
    const agent = await call(caid, "POST", "/sources", { ...body, locator: "https://wiki.example/p" });
    expect(agent.body).toMatchObject({ proposed: true });
    expect((await call(caid, "POST", "/sources", { ...body, locator: "https://wiki.example/p" })).body).toMatchObject({ node_id: agent.body.node_id, existing: true, proposed: true });
  });

  it("AC-021.1: a typed-node read reports ignored after a user ignore", async () => {
    const dir = await workspaceWith([]);
    const store = await openStore(dir, loadModel(dir), STORE_OPTIONS);
    try {
      await store.graph.writeNode({
        id: "NOTE-1",
        kind: "note",
        layer: "core",
        title: "Loose note",
        note: { path: "vault/org/loose.md", note_kind: "note" },
      });
      expect((await store.graph.getTypedNode("NOTE-1"))?.props.ignored).toBeUndefined();
      const autonomy = new AutonomyGate(readAutonomySettings({}), join(dir, ".state", "logs", "actions.jsonl"));
      const decision = await gateOperation(operation("ingest.decide"), ingestItemHandlers({ store })["ingest.decide"]!, autonomy)({
        params: { id: "NOTE-1" },
        query: {},
        body: { decision: "ignore" },
        actor: "user",
      });
      expect(decision).toEqual({ id: "NOTE-1", ignored: true });
      const typed = await store.graph.getTypedNode("NOTE-1");
      expect(typed?.props.ignored).toBe(true);
      expect((await store.graph.getNode("NOTE-1"))?.props.ignored).toBe(true);
    } finally {
      await store.close();
    }
  });

  it("AC-021.1: a user ignore keeps one props.ignored mark", async () => {
    const dir = await workspaceWith([]);
    const store = await openStore(dir, loadModel(dir), STORE_OPTIONS);
    await store.graph.writeNode({
      id: "NOTE-1",
      kind: "note",
      layer: "core",
      title: "Loose note",
      note: { path: "vault/org/loose.md", note_kind: "note" },
    });
    await store.close();
    const caid = await start(dir);
    const first = await call(caid, "POST", "/ingest/items/NOTE-1/decide", { decision: "ignore" }, "user");
    expect(first).toMatchObject({ status: 200, body: { id: "NOTE-1", ignored: true } });
    const node = await call(caid, "GET", "/node/NOTE-1");
    expect(node.body.node.props.ignored).toBe(true);
    expect(Object.keys(node.body.node.props).filter((k: string) => k === "ignored")).toEqual(["ignored"]);
    const props = node.body.node.props;
    const second = await call(caid, "POST", "/ingest/items/NOTE-1/decide", { decision: "ignore" }, "user");
    expect(second).toMatchObject({ status: 200, body: { id: "NOTE-1", ignored: true } });
    const again = await call(caid, "GET", "/node/NOTE-1");
    expect(again.body.node.props).toEqual(props);
    expect(again.body.node.props.ignored).toBe(true);
    const log = readFileSync(join(dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.filter((l) => l.class === "review.decide")).toEqual([
      expect.objectContaining({ actor: "user", outcome: "execute", targets: ["NOTE-1"] }),
      expect.objectContaining({ actor: "user", outcome: "execute", targets: ["NOTE-1"] }),
    ]);
  });

  it("AC-021.2: an agent ignore is queued and does not set the mark", async () => {
    const dir = await workspaceWith([]);
    const store = await openStore(dir, loadModel(dir), STORE_OPTIONS);
    await store.graph.writeNode({
      id: "NOTE-1",
      kind: "note",
      layer: "core",
      title: "Loose note",
      note: { path: "vault/org/loose.md", note_kind: "note" },
    });
    await store.close();
    const caid = await start(dir);
    const queued = await call(caid, "POST", "/ingest/items/NOTE-1/decide", { decision: "ignore" });
    expect(queued).toMatchObject({
      status: 200,
      body: { status: "queued", decision: { class: "review.decide", level: "propose", reason: "An agent ignore waits until 01 names a class for it." } },
    });
    expect((await call(caid, "GET", "/node/NOTE-1")).body.node.props.ignored).toBeUndefined();
    const log = readFileSync(join(dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.filter((l) => l.class === "review.decide")).toEqual([
      expect.objectContaining({ actor: "agent", outcome: "queue", level: "propose", targets: ["NOTE-1"] }),
    ]);
  });

  it("AC-021.3: a blocked domain refuses an agent ignore and a propose override queues it", async () => {
    const yaml = "name: graph-test\nautonomy:\n  overrides:\n    - class: review.decide\n      domain: ops\n      level: blocked\n    - class: review.decide\n      domain: fleet\n      level: propose\n";
    const dir = await workspaceWith([], yaml);
    const store = await openStore(dir, loadModel(dir), STORE_OPTIONS);
    await store.graph.writeNode({
      id: "NOTE-OPS",
      kind: "note",
      layer: "core",
      domain: "ops",
      title: "Ops note",
      note: { path: "vault/org/ops.md", note_kind: "note" },
    });
    await store.graph.writeNode({
      id: "NOTE-FLEET",
      kind: "note",
      layer: "core",
      domain: "fleet",
      title: "Fleet note",
      note: { path: "vault/org/fleet.md", note_kind: "note" },
    });
    await store.close();
    const caid = await start(dir);
    const refused = await call(caid, "POST", "/ingest/items/NOTE-OPS/decide", { decision: "ignore" });
    expect(refused).toMatchObject({ status: 403, body: { error: { code: "blocked" } } });
    const held = await call(caid, "POST", "/ingest/items/NOTE-FLEET/decide", { decision: "ignore" });
    expect(held).toMatchObject({ status: 200, body: { status: "queued", decision: { class: "review.decide", level: "propose" } } });
    expect((await call(caid, "GET", "/node/NOTE-OPS")).body.node.props.ignored).toBeUndefined();
    expect((await call(caid, "GET", "/node/NOTE-FLEET")).body.node.props.ignored).toBeUndefined();
    const log = readFileSync(join(dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.filter((l) => l.class === "review.decide")).toEqual([
      expect.objectContaining({ outcome: "refuse", level: "blocked", targets: ["NOTE-OPS"] }),
      expect.objectContaining({ outcome: "queue", level: "propose", targets: ["NOTE-FLEET"] }),
    ]);
  });

  /** A workspace with entities AP-1 and AP-2 and notes NOTE-A and NOTE-B, without a vault connector. */
  async function noteWorkspace(): Promise<string> {
    const dir = await workspaceWith(["AP-1", "AP-2"]);
    const store = await openStore(dir, loadModel(dir), STORE_OPTIONS);
    for (const [id, path] of [["NOTE-A", "systems/a.md"], ["NOTE-B", "systems/b.md"]] as const) {
      await store.graph.writeNode({ id, kind: "note", layer: "core", title: id, status: "active", note: { path, note_kind: "note" } });
    }
    await store.close();
    return dir;
  }

  it("AC-072.10, AC-072.9, AC-072.8: set_edges proposes a note link with its role, default supporting", async () => {
    const caid = await start(await noteWorkspace());
    const primary = await call(caid, "PUT", "/nodes/NOTE-A/edges", { edges: [{ type: "DESCRIBES", to: "AP-1", role: "primary", evidence: ["systems/a.md"] }] });
    expect(primary.body.results[0]).toMatchObject({ outcome: "add", queued: true });
    const plain = await call(caid, "PUT", "/nodes/NOTE-B/edges", { edges: [{ type: "DESCRIBES", to: "AP-2" }] });
    expect(plain.body.results[0]).toMatchObject({ outcome: "add", queued: true });
    const queue = await call(caid, "GET", "/review?kind=edge", undefined, "user");
    const roles = Object.fromEntries(queue.body.items.map((i: { target_id: string; proposal: { role: string } }) => [i.target_id, i.proposal.role]));
    expect(roles).toEqual({ [primary.body.results[0].edge_id]: "primary", [plain.body.results[0].edge_id]: "supporting" });

    // covers: AC-072.9
    const wrong = await call(caid, "PUT", "/nodes/NOTE-A/edges", { edges: [{ type: "MENTIONS", to: "AP-1", role: "primary" }] });
    expect(wrong).toMatchObject({ status: 400, body: { error: { code: "bad-param" } } });

    // covers: AC-072.8. Once the primary link applies, a second primary link for the note is refused.
    expect((await call(caid, "POST", `/review/edge:${primary.body.results[0].edge_id}/decide`, { decision: "confirm" }, "user")).status).toBe(200);
    const second = await call(caid, "PUT", "/nodes/NOTE-A/edges", { edges: [{ type: "DESCRIBES", to: "AP-2", role: "primary" }] });
    expect(second).toMatchObject({ status: 409, body: { error: { code: "conflict" } } });
    expect(second.body.error.message).toContain(primary.body.results[0].edge_id);
  });

  it("AC-072.1, AC-072.2: propose_change queues a retire or a role change, and refuses retire on a node", async () => {
    const dir = await noteWorkspace();
    const store = await openStore(dir, loadModel(dir), STORE_OPTIONS);
    await store.graph.writeEdge({ id: "EDG-S", type: "DESCRIBES", from: "NOTE-A", to: "AP-1", layer: "core", state: "baseline", props: { role: "supporting" } });
    await store.close();
    const caid = await start(dir);
    const retire = await call(caid, "POST", "/proposals", { target: "EDG-S", values: { retire: true }, evidence: ["vault/meeting.md"], rationale: "No longer about it" });
    expect(retire).toMatchObject({ status: 200, body: { kind: "edge", outcome: "update", proposes: "EDG-S" } });
    const role = await call(caid, "POST", "/proposals", { target: "EDG-S", values: { role: "primary" } }, "user");
    expect(role).toMatchObject({ status: 200, body: { kind: "edge", proposes: "EDG-S" } });
    const queue = await call(caid, "GET", "/review?kind=edge", undefined, "user");
    const byId = new Map(queue.body.items.map((i: { target_id: string }) => [i.target_id, i]));
    expect(byId.get(retire.body.id)).toMatchObject({ proposal: { retire: true, proposes: "EDG-S", role: "supporting" }, original: { id: "EDG-S", role: "supporting" }, replaces: null });
    expect(byId.get(role.body.id)).toMatchObject({ proposal: { role: "primary", proposes: "EDG-S" }, original: { id: "EDG-S", role: "supporting" } });
    expect((await call(caid, "GET", "/node/AP-1")).body.notes).toEqual([expect.objectContaining({ edge_id: "EDG-S", valid_to: null })]);

    // covers: AC-072.2
    const onNode = await call(caid, "POST", "/proposals", { target: "AP-1", values: { retire: true } });
    expect(onNode).toMatchObject({ status: 400, body: { error: { code: "bad-param" } } });
    expect(onNode.body.error.message).toContain("retire_node");
    expect((await call(caid, "POST", "/proposals", { target: "EDG-S", values: { retire: false } })).status).toBe(400);
    expect((await call(caid, "POST", "/proposals", { target: "EDG-S", values: { retire: true, confidence: 0.2 } })).status).toBe(400);
    expect((await call(caid, "POST", "/proposals", { target: retire.body.id, values: { retire: true } })).status).toBe(409);
  });

  it("AC-073.3, AC-073.4, AC-073.13: on LadybugDB a refused or dry-run change set rolls back; a valid one files one batch", async () => {
    const dir = await workspaceWith(["PR-1", "TM-1"]);
    const caid = await start(dir);
    const set = {
      title: "Billing platform",
      rationale: "The sync note names the ledger and its owner",
      nodes: [{ ref: "ledger", type: "App", title: "Ledger" }],
      edges: [
        { from: "PR-1", type: "RUNS_ON", to: "ref:ledger" },
        { from: "ref:ledger", type: "OWNED_BY", to: "TM-1" },
      ],
    };
    const refused = await call(caid, "POST", "/proposals/set", { ...set, edges: [...set.edges, { from: "PR-1", type: "RUNS_ON", to: "TM-1" }] });
    expect(refused).toMatchObject({ status: 409, body: { error: { code: "conflict", details: [{ path: "/edges/2", rule: "endpoint-not-allowed" }] } } });
    const dry = await call(caid, "POST", "/proposals/set", { ...set, dry_run: true });
    expect(dry).toMatchObject({ status: 200, body: { dry_run: true, run_id: null } });
    expect((await call(caid, "GET", "/review", undefined, "user")).body.items).toEqual([]);

    const filed = await call(caid, "POST", "/proposals/set", set);
    expect(filed.status).toBe(200);
    const queue = await call(caid, "GET", `/review?batch=${filed.body.run_id}`, undefined, "user");
    expect(queue.body.items).toHaveLength(3);
    expect(queue.body.batches).toEqual([expect.objectContaining({ source_kind: "agent", title: "Billing platform", rationale: set.rationale })]);
    expect((await call(caid, "GET", `/node/${filed.body.refs.ledger}`)).body.node.status).toBe("proposed");
    const log = readFileSync(join(dir, ".state", "logs", "actions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(log.filter((l) => l.class === "proposals.queue").map((l) => l.outcome)).toEqual(["execute", "execute", "execute"]);
  });

  it("AC-012.13: invalid resolution or promotion settings stop caid at the workspace step", async () => {
    const dir = await workspaceWith([]);
    writeFileSync(join(dir, "workspace.yaml"), "name: graph-test\npromotion:\n  min_evidence: 0\n");
    await expect(start(dir)).rejects.toMatchObject({ step: "workspace" });
    writeFileSync(join(dir, "workspace.yaml"), "name: graph-test\nresolution:\n  merge_threshold: 1.5\n");
    await expect(start(dir)).rejects.toBeInstanceOf(CaidStartError);
  });
});
