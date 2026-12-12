// Studio backend routes (FEAT-035, FEAT-036, FEAT-040) and the gap query (FEAT-011) over HTTP.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { operation } from "../../api/index.ts";
import { listTools } from "../../../mcp/server.ts";
import { type Caid, startCaid } from "../index.ts";

const STORE = { dimensions: 4, bufferPoolBytes: 64 * 1024 * 1024 };
const temps: string[] = [];
const running: Caid[] = [];

afterEach(async () => {
  for (const caid of running.splice(0)) await caid.stop().catch(() => undefined);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-studio-routes-"));
  temps.push(dir);
  mkdirSync(join(dir, "model"));
  mkdirSync(join(dir, "vault", "systems"), { recursive: true });
  mkdirSync(join(dir, "vault", "people"), { recursive: true });
  writeFileSync(join(dir, "workspace.yaml"), "name: studio\nembedding:\n  provider: none\nbackup:\n  daily: false\n");
  writeFileSync(join(dir, "model", "domains.yaml"), "- id: systems\n  root: vault/systems\n- id: people\n  root: vault/people\n");
  writeFileSync(
    join(dir, "model", "types.yaml"),
    "- name: App\n  prefix: APP\n  domain: systems\n  label: Application\n- name: Platform\n  prefix: PLT\n  domain: systems\n  label: Platform\n- name: Team\n  prefix: TEAM\n  domain: people\n  label: Team\n",
  );
  writeFileSync(join(dir, "model", "relations.yaml"), "- type: RUNS_ON\n  from: [App]\n  to: [Platform]\n  cardinality: many\n  vocabulary: serving\n  inverse: true\n");
  return dir;
}

async function start(dir: string): Promise<Caid> {
  const caid = await startCaid(dir, { port: 0, store: STORE, dailyBackups: false, dailyPriority: false, ingestOnStart: false, embedder: false });
  running.push(caid);
  return caid;
}

interface Reply {
  status: number;
  body: any;
}

function call(caid: Caid, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  const token = (JSON.parse(readFileSync(caid.sessionFile, "utf8")) as { token: string }).token;
  return new Promise((ok, fail) => {
    const req = request(
      { host: "127.0.0.1", port: caid.port, method, path, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          ok({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : undefined });
        });
      },
    );
    req.on("error", fail);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

const create = async (caid: Caid, type: string, title: string, state?: "target") => {
  const reply = await call(caid, "POST", "/nodes", { type, title, ...(state ? { state } : {}) });
  expect(reply.status).toBe(200);
  return reply.body.node_id as string;
};

describe("Studio backend routes", () => {
  it("registers the operations and their MCP tools", () => {
    expect(operation("working.list").tool?.name).toBe("list_working");
    expect(operation("working.archive").tool).toBeUndefined();
    expect(operation("nodes.create").tool?.name).toBe("create_node");
    expect(operation("nodes.retire").tool?.name).toBe("retire_node");
    expect(operation("ingest.folders.graduate").tool).toBeUndefined();
    expect(listTools().map((t) => t.name)).toEqual(
      expect.arrayContaining(["list_working", "create_node", "retire_node", "gap", "list_viewpoints", "get_viewpoint", "save_viewpoint", "delete_viewpoint", "run_viewpoint"]),
    );
  });

  it("AC-040.7, AC-040.14: lists working items by priority with their edges and archives one", async () => {
    const caid = await start(workspace());
    const app = await create(caid, "App", "Booking");
    const a = await call(caid, "POST", "/working", { title: "Prefers short answers", label: "preference" });
    const b = await call(caid, "POST", "/working", { title: "Booking feels slow", relations: [{ relation: "is about", to: app }] });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);

    const listed = await call(caid, "GET", "/working");
    expect(listed.status).toBe(200);
    expect(listed.body.promotion_level).toBe("propose");
    expect(listed.body.items.map((n: { id: string }) => n.id).sort()).toEqual([a.body.node_id, b.body.node_id].sort());
    expect(listed.body.edges).toEqual([expect.objectContaining({ from: b.body.node_id, to: app, to_title: "Booking", relation: "is about" })]);

    expect((await call(caid, "POST", `/working/${b.body.node_id}/archive`, {})).body).toEqual({ id: b.body.node_id, status: "archived" });
    const after = await call(caid, "GET", "/working");
    expect(after.body.items.map((n: { id: string }) => n.id)).toEqual([a.body.node_id]);
    const all = await call(caid, "GET", "/working?include_archived=true");
    expect(all.body.items).toHaveLength(2);

    // A core node is not a working item; an agent cannot archive.
    expect((await call(caid, "POST", `/working/${app}/archive`, {})).status).toBe(409);
    expect((await call(caid, "POST", `/working/${a.body.node_id}/archive`, {}, { "cai-actor": "agent" })).status).toBe(403);
  }, 60_000);

  it("creates and retires a core entity, closing its edges", async () => {
    const caid = await start(workspace());
    const app = await create(caid, "App", "Booking");
    const platform = await create(caid, "Platform", "Cloud");
    expect(app).toMatch(/^APP-[0-9a-f]{8}-[0-9a-f]{4}$/);
    expect((await call(caid, "POST", "/nodes", { type: "Nope", title: "x" })).status).toBe(400);
    const edge = await call(caid, "PUT", `/nodes/${app}/edges`, { edges: [{ type: "RUNS_ON", to: platform, confidence: 1 }] });
    expect(edge.status).toBe(200);

    const retired = await call(caid, "POST", `/nodes/${platform}/retire`, {});
    expect(retired.status).toBe(200);
    expect(retired.body.status).toBe("deprecated");
    expect(retired.body.closed_edges).toHaveLength(1);
    const node = await call(caid, "GET", `/node/${platform}`);
    expect(node.body.node.status).toBe("deprecated");
    // The closed edge is no longer current, so a second retire has nothing to close.
    expect((await call(caid, "POST", `/nodes/${platform}/retire`, { status: "archived" })).body.closed_edges).toEqual([]);
  }, 60_000);

  it("gap: target nodes are to build; target edges carry baseline forward; the rest of a domain in scope may retire", async () => {
    const caid = await start(workspace());
    const kept = await create(caid, "Platform", "Cloud");
    const old = await create(caid, "App", "Legacy booking");
    const team = await create(caid, "Team", "Ops"); // its domain has no target element
    const next = await create(caid, "App", "New booking", "target");
    expect((await call(caid, "PUT", `/nodes/${next}/edges`, { edges: [{ type: "RUNS_ON", to: kept, confidence: 1, state: "target" }] })).status).toBe(200);

    const reply = await call(caid, "POST", "/graph/query", { name: "gap", params: {} });
    expect(reply.status).toBe(200);
    const rows = reply.body.rows as { id: string; gap: string }[];
    expect(rows.map((r) => [r.id, r.gap])).toEqual([
      [next, "to-build"],
      [old, "retirement-candidate"],
      [kept, "unchanged"],
    ]);
    expect(rows.some((r) => r.id === team)).toBe(false);
    const people = await call(caid, "POST", "/graph/query", { name: "gap", params: { domain: "people" } });
    expect(people.body.rows).toEqual([]);
    expect((await call(caid, "POST", "/graph/query", { name: "gap", params: { domain: 3 } })).status).toBe(400);
  }, 60_000);

  it("explorer-graph (FEAT-051) over HTTP: core baseline by default, target on request, bad params refused, no MCP tool", async () => {
    const caid = await start(workspace());
    const platform = await create(caid, "Platform", "Cloud");
    const app = await create(caid, "App", "Booking");
    const next = await create(caid, "App", "New booking", "target");
    expect((await call(caid, "PUT", `/nodes/${app}/edges`, { edges: [{ type: "RUNS_ON", to: platform, confidence: 1 }] })).status).toBe(200);
    expect((await call(caid, "PUT", `/nodes/${next}/edges`, { edges: [{ type: "RUNS_ON", to: platform, confidence: 1, state: "target" }] })).status).toBe(200);

    const nodesOf = (body: { rows: { element: string; id: string }[] }) => body.rows.filter((r) => r.element === "node").map((r) => r.id).sort();
    const edgesOf = (body: { rows: { element: string; from: string; to: string }[] }) => body.rows.filter((r) => r.element === "edge").map((r) => [r.from, r.to]);
    const today = await call(caid, "POST", "/graph/query", { name: "explorer-graph" }); // covers: AC-051.2
    expect(today.status).toBe(200);
    expect(nodesOf(today.body)).toEqual([app, platform].sort());
    expect(edgesOf(today.body)).toEqual([[app, platform]]);
    expect(today.body.truncated).toBeUndefined();
    const withTarget = await call(caid, "POST", "/graph/query", { name: "explorer-graph", params: { include_target: true } });
    expect(nodesOf(withTarget.body)).toEqual([app, next, platform].sort());
    expect(edgesOf(withTarget.body)).toHaveLength(2);
    expect((await call(caid, "POST", "/graph/query", { name: "explorer-graph", params: { as_of: "soon" } })).status).toBe(400);
    expect(listTools().map((t) => t.name)).not.toContain("explorer-graph");
  }, 60_000);

  // Refusal below the coverage target is covered by FEAT-030's own tests (AC-030.3); graduationPreview shares that check.
  it("AC-035.15: graduate previews the settings diff, writes only on dry_run false, and undoes", async () => {
    const dir = workspace();
    const caid = await start(dir);
    expect((await call(caid, "POST", "/ingest/folders/graduate", { folder: "../outside" })).status).toBe(409);
    const preview = await call(caid, "POST", "/ingest/folders/graduate", { folder: "people" });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ dry_run: true, diff: ["+ validation.enforced_folders: people"] });
    expect(readFileSync(join(dir, "workspace.yaml"), "utf8")).not.toContain("enforced_folders");
    expect((await call(caid, "POST", "/ingest/folders/graduate", { folder: "people", dry_run: false })).status).toBe(200);
    expect(readFileSync(join(dir, "workspace.yaml"), "utf8")).toContain("people");
    const undo = await call(caid, "POST", "/ingest/folders/graduate", { folder: "people", undo: true, dry_run: false });
    expect(undo.body.diff).toEqual(["- validation.enforced_folders: people"]);
    expect(readFileSync(join(dir, "workspace.yaml"), "utf8")).not.toContain("- people");
    expect((await call(caid, "POST", "/ingest/folders/graduate", { folder: "people" }, { "cai-actor": "agent" })).status).toBe(403);
  }, 60_000);

  it("FEAT-037: saves, runs and deletes a viewpoint over HTTP; an agent save is checked as viewpoint.change", async () => {
    const caid = await start(workspace());
    const app = await create(caid, "App", "Booking");
    const platform = await create(caid, "Platform", "Cloud");
    await create(caid, "Team", "Ops");
    expect((await call(caid, "PUT", `/nodes/${app}/edges`, { edges: [{ type: "RUNS_ON", to: platform, confidence: 1 }] })).status).toBe(200);

    const viewpoint = { title: "Apps and platforms", question: "What runs where?", scope: { domains: ["systems"], types: ["App"], relations: ["RUNS_ON"], depth: 1 }, layout: "graph" };
    const saved = await call(caid, "PUT", "/viewpoints/apps-platforms", { viewpoint });
    expect(saved.status).toBe(200);
    expect(saved.body.created).toBe(true);
    expect((await call(caid, "GET", "/viewpoints")).body.viewpoints.map((v: { id: string }) => v.id)).toEqual(["apps-platforms"]);
    expect((await call(caid, "PUT", "/viewpoints/bad", { viewpoint: { ...viewpoint, title: "" } })).status).toBe(400);

    const run = await call(caid, "POST", "/viewpoints/apps-platforms/run", {});
    expect(run.status).toBe(200);
    expect(run.body.nodes.map((n: { id: string; in_scope: boolean }) => [n.id, n.in_scope])).toEqual([
      [app, true],
      [platform, false],
    ]);
    expect(run.body.edges).toEqual([expect.objectContaining({ type: "RUNS_ON", from: app, to: platform })]);

    const agent = await call(caid, "PUT", "/viewpoints/agent-one", { viewpoint }, { "cai-actor": "agent" });
    expect(agent.status).toBe(200);
    expect((await call(caid, "GET", "/viewpoints/agent-one")).body.viewpoint.origin).toBe("agent");
    expect((await call(caid, "DELETE", "/viewpoints/apps-platforms")).body).toEqual({ id: "apps-platforms", deleted: true });
    expect((await call(caid, "GET", "/viewpoints/apps-platforms")).status).toBe(404);
  }, 60_000);
});
