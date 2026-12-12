// The caid client that cai-mcp and the CLI share (FEAT-016 behaviour 6, FEAT-017, FEAT-018):
// find the workspace, find caid through its session file, start it on demand, and call an
// operation by its registry entry.
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { dirname, join, resolve } from "node:path";
import { engineAsset } from "../assets.ts";
import type { ClientErrorCode, ErrorBody, ErrorCode } from "./errors.ts";
import { ACTOR_HEADER, API_VERSION, fillPath, type Operation, PROFILE_HEADER, VERSION_HEADER } from "./operations.ts";
import { EngineError } from "../errors.ts";

/** The CLI entry point that `cai serve` runs; the client starts caid with it. */
export function cliMain(): string {
  return engineAsset("cli/main.ts");
}
export const START_TIMEOUT_MS = 60_000;

/** A failure on the client side: caid is not reachable, would not start, or speaks another version. */
export class ClientError extends EngineError<ClientErrorCode> {
  constructor(code: ClientErrorCode, message: string) {
    super(code, message);
    this.name = "ClientError";
  }
}

/** The workspace to work on: the given folder, else `CAI_WORKSPACE`, else the nearest folder up from `cwd` with a workspace.yaml. */
export function findWorkspace(given?: string, cwd = process.cwd()): string | undefined {
  if (given) return resolve(cwd, given);
  if (process.env.CAI_WORKSPACE) return resolve(cwd, process.env.CAI_WORKSPACE);
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    if (existsSync(join(dir, "workspace.yaml"))) return dir;
    if (dirname(dir) === dir) return undefined;
  }
}

export interface Session {
  pid: number;
  port: number;
  token: string;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** The session file, including one whose process has ended; undefined when it is missing or malformed. */
export function readSessionRecord(workspace: string): Session | undefined {
  try {
    const s = JSON.parse(readFileSync(join(workspace, ".state", "caid.json"), "utf8")) as Partial<Session>;
    if (typeof s.pid !== "number" || typeof s.port !== "number" || typeof s.token !== "string") return undefined;
    // process.kill(0, 0) succeeds on Windows, so pid 0 would count as a live caid.
    if (!Number.isInteger(s.pid) || s.pid <= 0) return undefined;
    if (s.token.trim() === "" || /\s/.test(s.token)) return undefined;
    if (!Number.isInteger(s.port) || s.port < 1 || s.port > 65535) return undefined;
    return { pid: s.pid, port: s.port, token: s.token };
  } catch {
    return undefined;
  }
}

/** The running caid's session file, or undefined when none is there or its process has ended. */
export function readSession(workspace: string): Session | undefined {
  const s = readSessionRecord(workspace);
  return s && alive(s.pid) ? s : undefined;
}

/** The live process that holds the workspace's database lock (`.state/db.lock`), if any. */
export function lockHolder(workspace: string): number | undefined {
  try {
    const { pid } = JSON.parse(readFileSync(join(workspace, ".state", "db.lock"), "utf8")) as { pid?: unknown };
    return typeof pid === "number" && alive(pid) ? pid : undefined;
  } catch {
    return undefined;
  }
}

export interface Reply {
  status: number;
  body: unknown;
}

export interface ClientOptions {
  workspace: string;
  /** `agent` for cai-mcp: caid checks the call against the autonomy levels. */
  actor?: "agent";
  profile?: string;
  /** Start caid when none runs (cai-mcp, FEAT-017). Default false. */
  startOnDemand?: boolean;
  startTimeoutMs?: number;
}

/** The process that runs `serve`. The Studio and cai-mcp share this shape. */
export interface ServeLaunch {
  command: string;
  args: string[];
}

/** Start caid as a detached process and wait for its session file. Output goes to .state/logs/caid.log. */
export async function startDetachedCaid(workspace: string, launch: ServeLaunch, timeoutMs = START_TIMEOUT_MS): Promise<Session> {
  const root = resolve(workspace);
  const logDir = join(root, ".state", "logs");
  mkdirSync(logDir, { recursive: true });
  const logFile = join(logDir, "caid.log");
  const fd = openSync(logFile, "a");
  let exited: number | null | undefined;
  try {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(launch.command, launch.args, { detached: true, stdio: ["ignore", fd, fd], windowsHide: true, env });
    child.once("exit", (code) => (exited = code));
    child.unref();
  } finally {
    closeSync(fd);
  }
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const s = readSession(root);
    if (s) return s;
    // Another process holds the database: most likely a caid that another agent session started at the
    // same time, so its session file is still coming. Keep waiting for it rather than failing (04 · Single writer).
    const holder = lockHolder(root);
    if (exited !== undefined && holder === undefined) {
      const last = readFileSync(logFile, "utf8").trim().split(/\r?\n/).pop() ?? "";
      throw new ClientError("caid-start-failed", `caid did not start on ${root}: ${last || `exit code ${exited}`} (log: ${logFile}).`);
    }
    if (Date.now() > deadline) {
      const held = exited !== undefined && holder !== undefined ? `; process ${holder} holds the database but wrote no session file` : "";
      throw new ClientError("caid-start-failed", `caid did not start on ${root} within ${timeoutMs / 1000} s${held} (log: ${logFile}).`);
    }
    await new Promise((ok) => setTimeout(ok, 200));
  }
}

export class CaidClient {
  readonly workspace: string;
  private readonly options: ClientOptions;
  private starting?: Promise<Session>;

  constructor(options: ClientOptions) {
    this.options = options;
    this.workspace = resolve(options.workspace);
  }

  /** The running caid, started first when `startOnDemand` is set. */
  async session(): Promise<Session> {
    const running = readSession(this.workspace);
    if (running) return running;
    if (!this.options.startOnDemand) throw new ClientError("caid-unavailable", `caid is not running on ${this.workspace}. Start it with \`cai serve\`.`);
    this.starting ??= this.start().finally(() => (this.starting = undefined));
    return this.starting;
  }

  /** Start caid as a detached process and wait for its session file. */
  private async start(): Promise<Session> {
    return startDetachedCaid(
      this.workspace,
      { command: process.execPath, args: [cliMain(), "serve", "--workspace", this.workspace] },
      this.options.startTimeoutMs ?? START_TIMEOUT_MS,
    );
  }

  /** Call one operation. `args` holds its path parameters, query parameters and body properties together, as a tool call does. */
  async call(op: Operation, args: Record<string, unknown> = {}): Promise<Reply> {
    const session = await this.session();
    const pathArgs: Record<string, unknown> = {};
    const query = new URLSearchParams();
    const body: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(args)) {
      if (value === undefined) continue;
      if (op.pathParams?.[key]) pathArgs[key] = value;
      else if (op.query?.[key]) query.set(key, String(value));
      else body[key] = value;
    }
    const qs = query.toString();
    const path = fillPath(op.path, pathArgs) + (qs ? `?${qs}` : "");
    const payload = op.body ? JSON.stringify(body) : undefined;
    const headers: Record<string, string> = {
      authorization: `Bearer ${session.token}`,
      [VERSION_HEADER]: String(API_VERSION),
      ...(payload !== undefined ? { "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) } : {}),
      ...(this.options.actor ? { [ACTOR_HEADER]: this.options.actor } : {}),
      ...(this.options.actor && this.options.profile ? { [PROFILE_HEADER]: this.options.profile } : {}),
    };
    const reply = await new Promise<{ status: number; version?: string; text: string }>((ok, fail) => {
      const req = request({ host: "127.0.0.1", port: session.port, method: op.method, path, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => ok({ status: res.statusCode ?? 0, version: res.headers[VERSION_HEADER] as string | undefined, text: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", fail);
      });
      req.on("error", (e) => fail(new ClientError("caid-unavailable", `caid on port ${session.port} did not answer: ${e.message}`)));
      if (payload !== undefined) req.write(payload);
      req.end();
    });
    if (reply.version !== String(API_VERSION)) {
      throw new ClientError("version-mismatch", `caid answered with API version ${reply.version ?? "none"}; this client speaks version ${API_VERSION}. Restart caid from the same platform checkout.`);
    }
    let parsed: unknown;
    try {
      parsed = reply.text ? JSON.parse(reply.text) : undefined;
    } catch {
      throw new ClientError("caid-unavailable", `caid answered ${reply.status} with a body that is not JSON.`);
    }
    return { status: reply.status, body: parsed };
  }
}

/** The error of a non-200 reply, in the error body's shape. */
export function replyError(reply: Reply): { code: ErrorCode | ClientErrorCode; message: string } | undefined {
  if (reply.status === 200) return undefined;
  const err = (reply.body as Partial<ErrorBody> | undefined)?.error;
  return err && typeof err.code === "string" ? { code: err.code, message: err.message } : { code: "internal", message: `caid answered ${reply.status}.` };
}
