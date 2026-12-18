// FEAT-017: cai-mcp. The first block drives the server with a stand-in caller; the second runs
// cai-mcp as a child process against a stand-in caid; the third starts a real caid on demand.
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CaidClient, ClientError, type Operation, OPERATIONS, QUERY_TOOLS, type Reply, validate } from "../engine/api/index.ts";
import { PassThrough } from "node:stream";
import { listTools, McpServer, parseOptions, PROTOCOL_VERSIONS, serveStdio, toolMap } from "./server.ts";

const MAIN = join(process.cwd(), "mcp", "main.ts");

function fakeCaller(answer: (op: Operation, args: Record<string, unknown>) => Reply | Error) {
  const calls: { op: string; args: Record<string, unknown> }[] = [];
  return {
    calls,
    async call(op: Operation, args: Record<string, unknown>) {
      calls.push({ op: op.id, args });
      const a = answer(op, args);
      if (a instanceof Error) throw a;
      return a;
    },
  };
}

const rpc = (id: number, method: string, params?: Record<string, unknown>) => ({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });

describe("FEAT-017 MCP server", () => {
  it("AC-017.1: initialize negotiates the protocol version and announces tools", async () => {
    const server = new McpServer(fakeCaller(() => ({ status: 200, body: {} })));
    const init = (await server.handle(rpc(1, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } }))) as any;
    expect(init.result.protocolVersion).toBe("2025-03-26");
    expect(init.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(init.result.serverInfo.name).toBe("cai-mcp");
    const newer = (await server.handle(rpc(2, "initialize", { protocolVersion: "2099-01-01" }))) as any;
    expect(newer.result.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
    expect(await server.handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeUndefined();
    expect(((await server.handle(rpc(3, "ping"))) as any).result).toEqual({});
    expect(((await server.handle(rpc(4, "resources/list"))) as any).error.code).toBe(-32601);
  });

  it("AC-017.2: tools/list lists one tool per registry operation that has one, with its schemas and read-only hint", async () => {
    const server = new McpServer(fakeCaller(() => ({ status: 200, body: {} })));
    const tools = ((await server.handle(rpc(1, "tools/list"))) as any).result.tools;
    expect(tools.map((t: { name: string }) => t.name).sort()).toEqual([...OPERATIONS.flatMap((o) => (o.tool ? [o.tool.name] : [])), ...QUERY_TOOLS.map((q) => q.name)].sort());
    expect(tools.map((t: { name: string }) => t.name)).toEqual(expect.arrayContaining(["search_context", "get_node", "get_model"]));
    for (const t of listTools()) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.outputSchema.type).toBe("object");
      const writes = new Set(OPERATIONS.flatMap((o) => (o.tool && !o.tool.readOnly ? [o.tool.name] : [])));
      expect([t.name, t.annotations.readOnlyHint]).toEqual([t.name, !writes.has(t.name)]);
    }
    const search = tools.find((t: { name: string }) => t.name === "search_context");
    expect(search.inputSchema.required).toEqual(["text"]);
    expect(Object.keys(tools.find((t: { name: string }) => t.name === "get_node").inputSchema.properties).sort()).toEqual(["id", "include_history", "include_target", "include_working", "limit", "offset", "relation"]);
  });

  it("AC-017.3: tools/call proxies to the operation and returns caid's answer as text and structured content", async () => {
    const caller = fakeCaller(() => ({ status: 200, body: { nodes: [], chunks: [] } }));
    const server = new McpServer(caller);
    const res = ((await server.handle(rpc(1, "tools/call", { name: "search_context", arguments: { text: "ferry", domain: "fleet" } }))) as any).result;
    expect(caller.calls).toEqual([{ op: "search", args: { text: "ferry", domain: "fleet" } }]);
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent).toEqual({ nodes: [], chunks: [] });
    expect(JSON.parse(res.content[0].text)).toEqual({ nodes: [], chunks: [] });
  });

  it("AC-017.4: bad arguments, caid errors and an unreachable caid are tool errors with the error code; an unknown tool is a protocol error", async () => {
    const caller = fakeCaller((op) =>
      op.id === "node.get" ? { status: 404, body: { error: { code: "not-found", message: "There is no node X." } } } : new ClientError("caid-unavailable", "caid is not running."),
    );
    const server = new McpServer(caller);
    const call = async (name: string, args: unknown) => ((await server.handle(rpc(1, "tools/call", { name, arguments: args }))) as any);
    const bad = (await call("search_context", { limit: 1000 })).result;
    expect([bad.isError, bad.content[0].text]).toEqual([true, expect.stringMatching(/^bad-param: .*"text" is required/)]);
    expect(caller.calls).toEqual([]);
    const missing = (await call("get_node", { id: "X" })).result;
    expect([missing.isError, missing.content[0].text]).toEqual([true, "not-found: There is no node X."]);
    const down = (await call("get_model", {})).result;
    expect([down.isError, down.content[0].text]).toEqual([true, "caid-unavailable: caid is not running."]);
    expect((await call("no_such_tool", {})).error.code).toBe(-32602);
  });

  it("FEAT-017 behaviour 3: destructiveHint comes from the registry; an additive tool is not destructive", () => {
    const hints = new Map(listTools().map((t) => [t.name, t.annotations]));
    expect(hints.get("propose_model_change")).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(hints.get("remember")).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(hints.get("revert_ingest_batch")).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(hints.get("search_context")).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("two tools with the same name are refused at registration", () => {
    const [first] = [...toolMap().values()];
    expect(() => toolMap([first!, first!])).toThrow(/two tools are named/);
  });

  it("an empty caid body stays visible in the tool result", async () => {
    const server = new McpServer(fakeCaller(() => ({ status: 200, body: undefined })));
    const res = ((await server.handle(rpc(1, "tools/call", { name: "get_model", arguments: {} }))) as any).result;
    expect([res.isError, res.content]).toEqual([undefined, [{ type: "text", text: "null" }]]);
  });

  it("a throw from the output stream does not stop serveStdio from finishing", async () => {
    const input = new PassThrough();
    const output = { write: () => { throw new Error("EPIPE"); } } as unknown as NodeJS.WritableStream;
    const done = serveStdio(new McpServer(fakeCaller(() => ({ status: 200, body: {} }))), input, output);
    input.write(`${JSON.stringify(rpc(1, "ping"))}\n`);
    input.end();
    await expect(done).resolves.toBeUndefined();
  });

  it("FEAT-017 scope: an unknown option, such as a misspelled --no-start, is refused", () => {
    expect(parseOptions(["--workspace=/data/w=x", "--no-start"])).toEqual({ workspace: "/data/w=x", start: false });
    expect(parseOptions(["--no-strat"])).toMatchObject({ error: expect.stringMatching(/^unknown option --no-strat/) });
    expect(parseOptions(["-h"])).toMatchObject({ error: expect.stringMatching(/^unknown option -h/) });
  });
});

// ---- cai-mcp as a process, against a stand-in caid -----------------------------------------------

const temps: string[] = [];
const servers: Server[] = [];
const children: ChildProcessWithoutNullStreams[] = [];
afterEach(async () => {
  for (const c of children.splice(0)) c.kill();
  for (const s of servers.splice(0)) await new Promise((ok) => s.close(ok));
  for (const dir of temps.splice(0)) {
    // A caid started on demand stops when its session file's process is told to.
    try {
      const { pid } = JSON.parse(readFileSync(join(dir, ".state", "caid.json"), "utf8")) as { pid: number };
      if (pid !== process.pid) process.kill(pid, "SIGTERM");
      await new Promise((ok) => setTimeout(ok, 500));
    } catch {
      // no caid
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A stand-in caid: answers like caid, and records what it was sent. */
async function standIn(dir: string): Promise<{ seen: { method: string; url: string; headers: Record<string, unknown>; body: string }[] }> {
  const seen: { method: string; url: string; headers: Record<string, unknown>; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      res.writeHead(200, { "content-type": "application/json", "cai-api-version": "1" });
      res.end(JSON.stringify({ nodes: [], chunks: [] }));
    });
  });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  mkdirSync(join(dir, ".state"), { recursive: true });
  writeFileSync(join(dir, ".state", "caid.json"), JSON.stringify({ pid: process.pid, port: (server.address() as AddressInfo).port, token: "t0ken", started_at: "now" }));
  return { seen };
}

/** Run cai-mcp and exchange line-delimited JSON-RPC messages with it. */
function mcp(dir: string, extra: string[] = []) {
  const child = spawn(process.execPath, [MAIN, "--workspace", dir, ...extra], { stdio: ["pipe", "pipe", "pipe"] });
  children.push(child);
  let buffer = "";
  const waiting = new Map<number, (m: any) => void>();
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const msg = JSON.parse(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
      waiting.get(msg.id)?.(msg);
    }
  });
  let next = 1;
  return {
    send(method: string, params?: Record<string, unknown>): Promise<any> {
      const id = next++;
      return new Promise((ok) => {
        waiting.set(id, ok);
        child.stdin.write(`${JSON.stringify(rpc(id, method, params))}\n`);
      });
    },
  };
}

function tempWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "cai-mcp-"));
  temps.push(dir);
  return dir;
}

describe("FEAT-017 cai-mcp over stdio", () => {
  it("AC-017.5: cai-mcp speaks line-delimited JSON-RPC and calls caid with the token, the API version and the agent actor", async () => {
    const dir = tempWorkspace();
    const caid = await standIn(dir);
    const client = mcp(dir, ["--profile", "research"]);
    expect((await client.send("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } })).result.serverInfo.name).toBe("cai-mcp");
    const res = (await client.send("tools/call", { name: "search_context", arguments: { text: "ferry" } })).result;
    expect(res.structuredContent).toEqual({ nodes: [], chunks: [] });
    expect(caid.seen).toHaveLength(1);
    const [req] = caid.seen;
    expect([req!.method, req!.url, JSON.parse(req!.body)]).toEqual(["POST", "/search", { text: "ferry" }]);
    expect(req!.headers).toMatchObject({ authorization: "Bearer t0ken", "cai-api-version": "1", "cai-actor": "agent", "cai-agent-profile": "research" });
  }, 20_000);

  it("AC-017.9: --workspace or --profile without a value exits 2 and says so", async () => {
    for (const argv of [["--workspace"], ["--workspace", "--no-start"], ["--workspace", tempWorkspace(), "--profile"]]) {
      const r = spawnSync(process.execPath, [MAIN, ...argv], { encoding: "utf8", input: "" });
      expect([r.status, r.stderr]).toEqual([2, expect.stringMatching(/needs a value/)]);
    }
    const dir = tempWorkspace();
    const typo = spawnSync(process.execPath, [MAIN, "--workspace", dir, "--no-strat"], { encoding: "utf8", input: "" });
    expect([typo.status, typo.stderr]).toEqual([2, expect.stringMatching(/unknown option --no-strat/)]);
    expect(existsSync(join(dir, ".state", "caid.json"))).toBe(false);
  });

  it("AC-017.6: with --no-start and no caid running, a tool call is a caid-unavailable tool error", async () => {
    const dir = tempWorkspace();
    writeFileSync(join(dir, "workspace.yaml"), "name: x\n");
    const client = mcp(dir, ["--no-start"]);
    const res = (await client.send("tools/call", { name: "get_model", arguments: {} })).result;
    expect([res.isError, res.content[0].text]).toEqual([true, expect.stringMatching(/^caid-unavailable: /)]);
  }, 20_000);
});

describe("FEAT-017 cai-mcp starts caid on demand", () => {
  it("AC-017.7: the first tool call starts caid when none runs, and answers from it", async () => {
    const dir = tempWorkspace();
    mkdirSync(join(dir, "model"));
    writeFileSync(join(dir, "workspace.yaml"), "name: on-demand\nports:\n  caid: 7499\nbackup:\n  daily: false\n");
    writeFileSync(join(dir, "model", "domains.yaml"), "- id: systems\n  root: vault/systems\n");
    writeFileSync(join(dir, "model", "types.yaml"), "- name: App\n  prefix: AP\n  domain: systems\n");
    writeFileSync(join(dir, "model", "relations.yaml"), "[]\n");
    const client = mcp(dir);
    const res = (await client.send("tools/call", { name: "get_model", arguments: {} })).result;
    expect([res.isError, res.content[0].text.slice(0, 300)]).toEqual([undefined, expect.any(String)]);
    expect(res.structuredContent.types.map((t: { name: string }) => t.name)).toEqual(["App"]);
    const tool = listTools().find((t) => t.name === "get_model")!;
    expect(validate(tool.outputSchema, res.structuredContent)).toEqual([]);
  }, 90_000);
  it("AC-017.8: when another process holds the database while caid starts, the call waits for its session file", async () => {
    const dir = tempWorkspace();
    mkdirSync(join(dir, "model"));
    writeFileSync(join(dir, "workspace.yaml"), "name: race\nbackup:\n  daily: false\n");
    writeFileSync(join(dir, "model", "domains.yaml"), "- id: systems\n  root: vault/systems\n");
    writeFileSync(join(dir, "model", "types.yaml"), "- name: App\n  prefix: AP\n  domain: systems\n");
    writeFileSync(join(dir, "model", "relations.yaml"), "[]\n");
    // A caid that another agent session started: it holds the lock, and writes its session file later.
    mkdirSync(join(dir, ".state"), { recursive: true });
    writeFileSync(join(dir, ".state", "db.lock"), JSON.stringify({ pid: process.pid, since: "now" }));
    const client = new CaidClient({ workspace: dir, actor: "agent", startOnDemand: true, startTimeoutMs: 30_000 });
    const session = client.session();
    // Our own `cai serve` exits on the lock first; the other caid's session file appears after it.
    await new Promise((ok) => setTimeout(ok, 4000));
    expect(readFileSync(join(dir, ".state", "logs", "caid.log"), "utf8")).toMatch(/already has this workspace's database open/);
    await standIn(dir);
    await expect(session).resolves.toMatchObject({ pid: process.pid, token: "t0ken" });
  }, 40_000);

  it("AC-017.8: with no process holding the database, a caid that exits is caid-start-failed at once", async () => {
    const dir = tempWorkspace();
    writeFileSync(join(dir, "workspace.yaml"), "name: broken\nports:\n  caid: nope\n");
    const client = new CaidClient({ workspace: dir, startOnDemand: true, startTimeoutMs: 30_000 });
    await expect(client.session()).rejects.toMatchObject({ code: "caid-start-failed", message: expect.stringMatching(/ports\.caid/) });
  }, 40_000);
});

// The tools of single features, as cai-mcp lists them from the registry.
describe("feature tools in the cai-mcp list", () => {
  const tool = (name: string) => listTools().find((t) => t.name === name);
  const call = (name: string, args: Record<string, unknown>) => toolMap().get(name)!.call(args);

  it("AC-022.7: the only model tool is propose_model_change, and apply has no tool", () => {
    // covers: AC-022.7
    const modelTools = listTools().filter((t) => ["model.propose", "model.apply"].includes(call(t.name, {}).op.id));
    expect(modelTools.map((t) => t.name)).toEqual(["propose_model_change"]);
    expect(tool("propose_model_change")?.annotations.readOnlyHint).toBe(false);
    expect(OPERATIONS.find((op) => op.id === "model.apply")?.tool).toBeUndefined();
    expect(OPERATIONS.find((op) => op.id === "model.propose")?.actionClass).toBe("proposals.queue");
    expect(OPERATIONS.find((op) => op.id === "model.apply")?.actionClass).toBe("model.change");
    const { op, args } = call("propose_model_change", { remove_types: [] });
    expect(op.id).toBe("model.propose");
    expect(args).toEqual({ remove_types: [] });
  });

  it("AC-023.11: the ingest tools are ingest_plan and ingest_apply", () => {
    // covers: AC-023.11
    const plan = tool("ingest_plan")!;
    const apply = tool("ingest_apply")!;
    expect(plan.annotations.readOnlyHint).toBe(true);
    expect(plan.inputSchema.properties?.dry_run).toBeUndefined();
    expect(apply.annotations.readOnlyHint).toBe(false);
    expect(apply.inputSchema.properties?.dry_run).toMatchObject({ type: "boolean", default: true });
    expect(call("ingest_apply", {}).op.path).toBe("/ingest/apply");
    expect(call("ingest_plan", {}).op.path).toBe("/ingest/plan");
    expect(listTools().some((t) => t.name === "ingest_scan")).toBe(false);
  });

  it("AC-026.6: revert_ingest_batch maps to POST /ingest/batches/{id}/revert", () => {
    // covers: AC-026.6
    const revert = tool("revert_ingest_batch")!;
    expect(revert.annotations.readOnlyHint).toBe(false);
    expect(revert.annotations.destructiveHint).toBe(true);
    const { op } = call("revert_ingest_batch", { id: "batch-harbor" });
    expect(op.method).toBe("POST");
    expect(op.path).toBe("/ingest/batches/{id}/revert");
    expect(op.id).toBe("ingest.revert");
    expect(validate(revert.inputSchema, { id: "batch-harbor" })).toEqual([]);
    expect(validate(revert.inputSchema, {})).not.toEqual([]);
  });

  it("AC-073.1, AC-073.17: propose_change_set maps to POST /proposals/set and is not read-only", () => {
    // covers: AC-073.1, AC-073.17
    const set = tool("propose_change_set")!;
    expect(set.annotations.readOnlyHint).toBe(false);
    expect(set.description).toContain("default way for an agent to change the core");
    const { op } = call("propose_change_set", { title: "t", rationale: "r", edges: [] });
    expect([op.id, op.method, op.path, op.actionClass]).toEqual(["proposals.set", "POST", "/proposals/set", "proposals.queue"]);
    expect(validate(set.inputSchema, { title: "t", rationale: "r", nodes: [{ ref: "a", type: "App", title: "Ledger" }], edges: [{ from: "PR-1", type: "RUNS_ON", to: "ref:a" }] })).toEqual([]);
    expect(validate(set.inputSchema, { title: "t", rationale: "r", edges: Array.from({ length: 101 }, () => ({ from: "PR-1", type: "RUNS_ON", to: "AP-1" })) })).toEqual([
      expect.objectContaining({ path: "/edges", rule: "maxItems" }),
    ]);
  });

  it("AC-075.7: run_ingest and the traversal tools are listed, and only run_ingest writes", () => {
    // covers: AC-075.7
    const ingest = tool("run_ingest")!;
    expect(ingest.annotations.readOnlyHint).toBe(false);
    expect(call("run_ingest", { paths: ["org/harbour-ops.md"] }).op.path).toBe("/ingest/run");
    expect(validate(ingest.inputSchema, { paths: ["org/harbour-ops.md"], direct: true })).toEqual([]);
    expect(validate(ingest.inputSchema, { paths: [] })).not.toEqual([]);
    const traversal = [
      ["neighborhood", "neighborhood", { node_id: "TM-1" }],
      ["related", "related", { node_id: "TM-1", term: "assignment" }],
      ["domain_tree", "domain-tree", { domain: "org" }],
    ] as const;
    for (const [name, query, args] of traversal) {
      const t = tool(name)!;
      expect(t.annotations.readOnlyHint).toBe(true);
      expect(validate(t.inputSchema, args)).toEqual([]);
      expect(call(name, args)).toMatchObject({ op: { id: "graph.query" }, args: { name: query, params: args } });
    }
    expect(validate(tool("related")!.inputSchema, { node_id: "TM-1", term: "hosting" })).not.toEqual([]);
    expect(validate(tool("domain_tree")!.inputSchema, {})).not.toEqual([]);
  });
});
