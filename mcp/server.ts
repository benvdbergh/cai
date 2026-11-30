// cai-mcp: the MCP server agents use (FEAT-017; 05 · HTTP API and MCP tools). A stateless
// proxy: each tool is an operation of the registry (engine/api/operations.ts), called on caid.
// Protocol: JSON-RPC 2.0 messages, one per line on stdio (the MCP stdio transport).
import {
  type JsonSchema,
  type Operation,
  operation,
  OPERATIONS,
  QUERY_TOOLS,
  replyError,
  type Reply,
  toolInputSchema,
  validate,
  ClientError,
} from "../engine/api/index.ts";

/** Protocol revisions this server speaks, newest first. */
export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
export const SERVER_INFO = { name: "cai-mcp", version: "0.0.0" };

const INSTRUCTIONS =
  "CAI is the user's company knowledge graph. Start with search_context to find nodes, follow IDs with get_node, and read get_model to learn the workspace's domains, types and relations. Cite node IDs in answers. Default results are typed core knowledge in its current state; ask for working memory or target state explicitly.";

export interface McpTool {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: false };
}

export interface ToolBinding {
  tool: McpTool;
  call(args: Record<string, unknown>): { op: Operation; args: Record<string, unknown> };
}

function bindings(): ToolBinding[] {
  const out: ToolBinding[] = [];
  for (const op of OPERATIONS) {
    if (!op.tool) continue;
    out.push({
      tool: {
        name: op.tool.name,
        description: op.tool.description,
        inputSchema: toolInputSchema(op),
        outputSchema: op.response,
        annotations: { readOnlyHint: op.tool.readOnly, destructiveHint: !op.tool.readOnly && op.tool.destructive !== false, openWorldHint: false },
      },
      call: (args) => ({ op, args }),
    });
  }
  const query = operation("graph.query");
  for (const q of QUERY_TOOLS) {
    out.push({
      tool: { name: q.name, description: q.description, inputSchema: q.input, outputSchema: query.response, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
      call: (args) => ({ op: query, args: { name: q.query, params: args } }),
    });
  }
  return out;
}

/** One binding per tool name. A second tool with the same name is a registry error. */
export function toolMap(list: ToolBinding[] = bindings()): Map<string, ToolBinding> {
  const tools = new Map<string, ToolBinding>();
  for (const b of list) {
    if (tools.has(b.tool.name)) throw new Error(`cai-mcp: two tools are named ${b.tool.name}.`);
    tools.set(b.tool.name, b);
  }
  return tools;
}

/** The tools cai-mcp lists: every operation with a tool, then the query-backed tools. */
export function listTools(): McpTool[] {
  return [...toolMap().values()].map((b) => b.tool);
}

export const USAGE = "cai-mcp [--workspace <folder>] [--profile <name>] [--no-start]";

/** The command-line options of cai-mcp. An unknown option or a value option without its value is an error. */
export function parseOptions(argv: string[]): { workspace?: string; profile?: string; start: boolean } | { error: string } {
  const out: { workspace?: string; profile?: string; start: boolean } = { start: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (name === "--no-start" && eq === -1) {
      out.start = false;
      continue;
    }
    if (name !== "--workspace" && name !== "--profile") return { error: `unknown option ${arg.length > 40 ? `${arg.slice(0, 40)}...` : arg}. Usage: ${USAGE}` };
    const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
    if (value === undefined || value === "" || value.startsWith("--")) return { error: `${name} needs a value. Usage: ${USAGE}` };
    if (name === "--workspace") out.workspace = value;
    else out.profile = value;
  }
  return out;
}

/** What the server needs from caid: the shared client's `call` (FEAT-016). */
export interface Caller {
  call(op: Operation, args: Record<string, unknown>): Promise<Reply>;
}

type Id = string | number | null;
interface Message {
  jsonrpc?: unknown;
  id?: Id;
  method?: unknown;
  params?: Record<string, unknown>;
}
export type Response = { jsonrpc: "2.0"; id: Id; result: unknown } | { jsonrpc: "2.0"; id: Id; error: { code: number; message: string; data?: unknown } };

const ok = (id: Id, result: unknown): Response => ({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, message: string): Response => ({ jsonrpc: "2.0", id, error: { code, message } });
const toolError = (code: string, message: string) => ({ content: [{ type: "text", text: `${code}: ${message}` }], isError: true });

export class McpServer {
  private readonly caller: Caller;
  private readonly tools: Map<string, ToolBinding>;

  constructor(caller: Caller) {
    this.caller = caller;
    this.tools = toolMap();
  }

  /** Handle one JSON-RPC message; a notification gets no response. */
  async handle(message: unknown): Promise<Response | undefined> {
    if (typeof message !== "object" || message === null || Array.isArray(message)) return fail(null, -32600, "Invalid request: a JSON-RPC message is an object.");
    const msg = message as Message;
    const isRequest = msg.id !== undefined && msg.id !== null;
    if (typeof msg.method !== "string") return isRequest ? fail(msg.id!, -32600, "Invalid request: no method.") : undefined;
    if (!isRequest) return undefined; // notifications/initialized, notifications/cancelled: nothing to do
    const id = msg.id!;
    const params = msg.params ?? {};
    switch (msg.method) {
      case "initialize": {
        const asked = params.protocolVersion;
        const version = (PROTOCOL_VERSIONS as readonly unknown[]).includes(asked) ? (asked as string) : PROTOCOL_VERSIONS[0];
        return ok(id, { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
      }
      case "ping":
        return ok(id, {});
      case "tools/list":
        return ok(id, { tools: [...this.tools.values()].map((b) => b.tool) });
      case "tools/call":
        return this.callTool(id, params);
      default:
        return fail(id, -32601, `Method not found: ${msg.method}.`);
    }
  }

  private async callTool(id: Id, params: Record<string, unknown>): Promise<Response> {
    const name = params.name;
    const binding = typeof name === "string" ? this.tools.get(name) : undefined;
    if (!binding) return fail(id, -32602, `Unknown tool: ${String(name)}.`);
    const args = params.arguments ?? {};
    if (typeof args !== "object" || args === null || Array.isArray(args)) return ok(id, toolError("bad-param", "The tool arguments must be an object."));
    // Checked here as well as in caid, so an agent gets the same answer without a round trip.
    const issues = validate(binding.tool.inputSchema, args);
    if (issues.length > 0) return ok(id, toolError("bad-param", issues.map((i) => i.message).join(" ")));
    const { op, args: callArgs } = binding.call(args as Record<string, unknown>);
    let reply: Reply;
    try {
      reply = await this.caller.call(op, callArgs);
    } catch (e) {
      if (e instanceof ClientError) return ok(id, toolError(e.code, e.message));
      return ok(id, toolError("internal", (e as Error).message));
    }
    const err = replyError(reply);
    if (err) return ok(id, toolError(err.code, err.message));
    // An empty caid body stays visible as `null`; JSON.stringify(undefined) would drop the text.
    const body = reply.body ?? null;
    return ok(id, { content: [{ type: "text", text: JSON.stringify(body) }], ...(body !== null && typeof body === "object" ? { structuredContent: body } : {}) });
  }
}

/** Serve MCP over a line-delimited stream pair until the input ends. */
export function serveStdio(server: McpServer, input: NodeJS.ReadableStream, output: NodeJS.WritableStream): Promise<void> {
  return new Promise((done) => {
    let buffer = "";
    let pending = Promise.resolve();
    // A failed write is logged, so `pending` still settles and the input end still finishes.
    const write = (r: Response | undefined) => {
      if (!r) return;
      try {
        output.write(`${JSON.stringify(r)}\n`);
      } catch (e) {
        console.error(`cai-mcp: the answer could not be written: ${(e as Error).message}`);
      }
    };
    const line = (text: string) => {
      if (text.trim() === "") return;
      let message: unknown;
      try {
        message = JSON.parse(text);
      } catch {
        write(fail(null, -32700, "Parse error: the line is not JSON."));
        return;
      }
      // Requests run concurrently; each answer is written when it is ready.
      const p = server.handle(message).then(write, (e: Error) => write(fail(null, -32603, e.message)));
      pending = pending.then(() => p).catch(() => undefined);
    };
    input.setEncoding?.("utf8");
    input.on("data", (chunk: string) => {
      buffer += chunk;
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        line(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
      }
    });
    input.on("end", () => {
      line(buffer);
      void pending.then(() => done());
    });
  });
}
