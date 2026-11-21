// caid, the engine service (FEAT-005; 04 · Responsibilities of caid, 05 · HTTP API and MCP tools).
// One process per workspace: loads workspace.yaml and the model, holds the store as the only
// writer, and serves the HTTP API on 127.0.0.1 behind a per-session token.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, join, resolve } from "node:path";
import { parse } from "yaml";
import { AutonomyConfigError, AutonomyGate, readAutonomySettings, type AutonomySettings } from "../autonomy/index.ts";
import { type BackupSettings, readBackupSettings, startDailyBackups, takeBackup } from "../backup/index.ts";
import { EdgeError, type GraphSettings, readGraphSettings } from "../graph/index.ts";
import { loadModel, type ModelLoadResult } from "../model/load.ts";
import { impact, parseImpactRequest, prepareQueries, QueryError, type QueryCatalog, relationVocabulary } from "../query/index.ts";
import { search, SearchError, searchSettingsFrom } from "../search/index.ts";
import { openStore, type OpenOptions, type Store } from "../store/index.ts";
import { WorkingError } from "../working/index.ts";
import { graphWriteRoutes } from "./graph-routes.ts";

export const DEFAULT_PORT = 7421;
export const MAX_BODY_BYTES = 1024 * 1024;
const HOST = "127.0.0.1";

export type CaidStep = "workspace" | "model" | "store" | "queries" | "listen";

/** caid refused to start; `step` names the start-up step that failed (FEAT-005 behaviour 2). */
export class CaidStartError extends Error {
  readonly step: CaidStep;
  constructor(step: CaidStep, message: string) {
    super(message);
    this.name = "CaidStartError";
    this.step = step;
  }
}

export interface CaidOptions {
  /** Overrides `ports.caid`; 0 picks a free port. */
  port?: number;
  store?: OpenOptions;
  /** false turns off the daily graph backup for this run, whatever `backup.daily` says (FEAT-009). */
  dailyBackups?: boolean;
}

/** Contents of `.state/caid.json`, the session file clients read to find caid and its token. */
export interface SessionFile {
  pid: number;
  port: number;
  token: string;
  started_at: string;
}

export interface Caid {
  readonly port: number;
  readonly sessionFile: string;
  /** The autonomy gate that agent-facing endpoints call before they act (FEAT-006). */
  readonly autonomy: AutonomyGate;
  stop(): Promise<void>;
}

interface WorkspaceConfig {
  name: string;
  port: number;
  autonomy: AutonomySettings;
  search: ReturnType<typeof searchSettingsFrom>;
  graph: GraphSettings;
}

function readWorkspace(dir: string): WorkspaceConfig {
  const file = join(dir, "workspace.yaml");
  if (!existsSync(file)) throw new CaidStartError("workspace", `${file} does not exist; caid starts only on a workspace folder.`);
  let doc: unknown;
  try {
    doc = parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new CaidStartError("workspace", `workspace.yaml cannot be parsed: ${(e as Error).message}`);
  }
  const cfg = (typeof doc === "object" && doc !== null ? doc : {}) as Record<string, unknown>;
  const ports = (typeof cfg.ports === "object" && cfg.ports !== null ? cfg.ports : {}) as Record<string, unknown>;
  const port = ports.caid ?? DEFAULT_PORT;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new CaidStartError("workspace", `workspace.yaml: ports.caid must be a port number from 1 to 65535, not ${JSON.stringify(port)}.`);
  }
  const name = typeof cfg.name === "string" && cfg.name.trim() !== "" ? cfg.name : basename(dir);
  let autonomy: AutonomySettings;
  try {
    autonomy = readAutonomySettings(cfg);
  } catch (e) {
    if (e instanceof AutonomyConfigError) throw new CaidStartError("workspace", e.message);
    throw e;
  }
  let searchSettings;
  try {
    searchSettings = searchSettingsFrom(cfg);
  } catch (e) {
    throw new CaidStartError("workspace", (e as Error).message);
  }
  let graph: GraphSettings;
  try {
    graph = readGraphSettings(cfg);
  } catch (e) {
    throw new CaidStartError("workspace", (e as Error).message);
  }
  return { name, port, autonomy, search: searchSettings, graph };
}

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const QUERY_STATUS: Record<string, string> = {
  "unknown-query": "unknown-query",
  "bad-param": "bad-param",
  "no-hierarchy": "no-hierarchy",
  "too-many-branches": "bad-request",
};

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(text), "cache-control": "no-store" });
  res.end(text);
}

export function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let failed = false;
    req.on("data", (chunk: Buffer) => {
      if (failed) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        failed = true;
        reject(new HttpError(413, "too-large", `The request body is over ${MAX_BODY_BYTES} bytes.`));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (failed) return;
      const text = Buffer.concat(chunks).toString("utf8");
      if (text.trim() === "") return resolveBody(undefined);
      try {
        resolveBody(JSON.parse(text));
      } catch {
        reject(new HttpError(400, "bad-request", "The request body is not valid JSON."));
      }
    });
    req.on("error", reject);
  });
}

/** FEAT-005 behaviour 4: loopback hosts and origins only. */
function localRequest(req: IncomingMessage, port: number): boolean {
  const host = req.headers.host;
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  if (origin.startsWith("vscode-webview://")) return true;
  try {
    const u = new URL(origin);
    return u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
  } catch {
    return false;
  }
}

function tokenMatches(header: string | undefined, token: string): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice("Bearer ".length));
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function workspaceInfo(name: string, dir: string, startedAt: string, model: ModelLoadResult) {
  return {
    name,
    path: dir,
    started_at: startedAt,
    model: {
      domains: model.domains.length,
      types: model.types.length,
      relations: model.relations.length,
      warnings: model.findings.filter((f) => f.severity === "warning").length,
    },
  };
}

export type Route = (req: IncomingMessage, params: string[]) => Promise<unknown>;

/** Start caid on `workspaceDir` (FEAT-005). Resolves once it listens and the session file is written. */
export async function startCaid(workspaceDir: string, options: CaidOptions = {}): Promise<Caid> {
  const dir = resolve(workspaceDir);
  const config = readWorkspace(dir);
  let backups: BackupSettings;
  try {
    backups = readBackupSettings(dir);
  } catch (e) {
    throw new CaidStartError("workspace", (e as Error).message);
  }

  const model = loadModel(dir);
  if (!model.valid) {
    const first = model.findings.find((f) => f.severity === "error");
    throw new CaidStartError("model", `The model is invalid: ${first ? `${first.file}: ${first.message}` : "see the model findings."}`);
  }

  let store: Store;
  try {
    store = await openStore(dir, model, options.store);
  } catch (e) {
    throw new CaidStartError("store", (e as Error).message);
  }

  let catalog: QueryCatalog;
  try {
    catalog = prepareQueries(model);
  } catch (e) {
    await store.close();
    throw new CaidStartError("queries", (e as Error).message);
  }

  const token = randomBytes(32).toString("hex");
  const startedAt = new Date().toISOString();
  const sessionFile = join(dir, ".state", "caid.json");
  let port = options.port ?? config.port;

  const autonomy = new AutonomyGate(config.autonomy, join(dir, ".state", "logs", "actions.jsonl"));
  const routes: Record<string, Record<string, Route>> = {
    "/workspace": { GET: async () => workspaceInfo(config.name, dir, startedAt, model) },
    "/model": {
      GET: async () => ({
        domains: model.domains,
        types: model.types,
        relations: model.relations,
        unmapped: model.unmapped,
        vocabulary: relationVocabulary(model).terms,
        findings: model.findings,
      }),
    },
    "/graph/backup": { POST: async () => ({ backup: await takeBackup(store, backups, "manual") }) },
    "/search": {
      // FEAT-008: full-text only until an embedding provider exists.
      POST: async (req) => search(store, (await readBody(req)) as never, config.search),
    },
    "/graph/query": {
      POST: async (req) => {
        const body = await readBody(req);
        if (typeof body !== "object" || body === null || Array.isArray(body)) {
          throw new HttpError(400, "bad-request", 'The body must be a JSON object: {"name": "<query>", "params": {...}}.');
        }
        const { name, params } = body as { name?: unknown; params?: unknown };
        if (typeof name !== "string") throw new HttpError(400, "bad-request", 'The body needs "name", the named query to run.');
        if (params !== undefined && (typeof params !== "object" || params === null || Array.isArray(params))) {
          throw new HttpError(400, "bad-request", '"params" must be a JSON object.');
        }
        // FEAT-011: impact walks the catalog's hop templates and answers grouped by term.
        if (name === "impact") return impact(catalog, store.graph, parseImpactRequest(params ?? {}, config.graph.trusted));
        return { rows: await catalog.run(store.graph, name, (params ?? {}) as Record<string, unknown>) };
      },
    },
  };
  const patterns = graphWriteRoutes({ store, model, settings: config.graph, autonomy });

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (!localRequest(req, port)) throw new HttpError(403, "forbidden", "caid accepts local requests only.");
      if (!tokenMatches(req.headers.authorization, token)) throw new HttpError(401, "unauthorized", "A valid session token is required.");
      const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      let route = routes[path];
      let params: string[] = [];
      if (!route) {
        const hit = patterns.find((p) => p.pattern.test(path));
        if (hit) {
          route = hit.methods;
          params = path.match(hit.pattern)!.slice(1).map(decodeURIComponent);
        }
      }
      if (!route) throw new HttpError(404, "not-found", `There is no endpoint ${path}.`);
      const fn = route[req.method ?? ""];
      if (!fn) {
        res.setHeader("allow", Object.keys(route).join(", "));
        throw new HttpError(405, "method-not-allowed", `${path} does not accept ${req.method}.`);
      }
      send(res, 200, await fn(req, params));
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: { code: e.code, message: e.message } });
      if (e instanceof SearchError) return send(res, 400, { error: { code: e.code, message: e.message } });
      if (e instanceof EdgeError || e instanceof WorkingError) {
        const status = e.code === "not-found" ? 404 : e.code === "bad-proposal" || e.code === "bad-request" ? 400 : 409;
        return send(res, status, { error: { code: e.code, message: e.message } });
      }
      if (e instanceof QueryError) {
        const code = QUERY_STATUS[e.code];
        if (code) return send(res, 400, { error: { code, message: e.message } });
      }
      send(res, 500, { error: { code: "internal", message: "caid could not complete the request." } });
    }
  };

  const server: Server = createServer((req, res) => void handle(req, res));
  try {
    await new Promise<void>((ok, fail) => {
      server.once("error", fail);
      server.listen(port, HOST, () => {
        server.off("error", fail);
        ok();
      });
    });
  } catch (e) {
    await store.close();
    throw new CaidStartError("listen", `caid cannot listen on ${HOST}:${port}: ${(e as Error).message}`);
  }
  port = (server.address() as AddressInfo).port;

  const session: SessionFile = { pid: process.pid, port, token, started_at: startedAt };
  try {
    writeFileSync(sessionFile, JSON.stringify(session, null, 2), { mode: 0o600 });
  } catch (e) {
    await new Promise<void>((ok) => server.close(() => ok()));
    await store.close();
    throw new CaidStartError("listen", `caid cannot write ${sessionFile}: ${(e as Error).message}`);
  }
  try {
    chmodSync(sessionFile, 0o600); // the mode on create is masked by the umask
  } catch {
    // Windows keeps the file in the user's own folder; POSIX modes do not apply there.
  }

  const daily = backups.daily && options.dailyBackups !== false ? startDailyBackups(store, backups) : undefined;

  let stopping: Promise<void> | undefined;
  return {
    port,
    sessionFile,
    autonomy,
    stop() {
      stopping ??= (async () => {
        await new Promise<void>((ok) => {
          server.close(() => ok());
          server.closeAllConnections();
        });
        await daily?.stop();
        await store.close();
        rmSync(sessionFile, { force: true });
      })();
      return stopping;
    },
  };
}
