// caid, the engine service (FEAT-005; 04 · Responsibilities of caid, 05 · HTTP API and MCP tools).
// One process per workspace: loads workspace.yaml and the model, holds the store as the only
// writer, and serves the HTTP API on 127.0.0.1 behind a per-session token.
import { execFileSync } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { type Action, AutonomyGate, decide, readAutonomySettings, type AutonomySettings } from "../autonomy/index.ts";
import { backupSettingsFrom, type BackupSettings, CHECK_MS, DAY_MS, migrationBackupDir, startDailyBackups, takeBackup } from "../backup/index.ts";
import { readVaultConfig, vaultPaths } from "../../connectors/vault/index.ts";
import { type Embedder, type EmbeddingSettings, localEmbedder, readEmbeddingSettings } from "../embed/index.ts";
import { ingestVault, type IngestReport } from "../ingest/index.ts";
import { type ConfidenceMinimums, convertLegacyQueue, type GraphSettings, migrateConfidence, movedSettings, readGraphSettings } from "../graph/index.ts";
import { CHECK_IDS, type HealthSettings, readHealthSettings, runHealthChecks } from "../health/index.ts";
import { loadModel, type ModelLoadResult } from "../model/load.ts";
import { EXPLORER_QUERY, explorerGraph, gap, parseExplorerRequest, parseGapRequest, impact, impactRows, parseImpactRequest, prepareQueries, type QueryCatalog, relationVocabulary } from "../query/index.ts";
import { ACTOR_HEADER, API_VERSION, ApiError, type JsonSchema, matchPath, nodeView, type Operation, OPERATIONS, PROFILE_HEADER, toApiError, validate, VERSION_HEADER } from "../api/index.ts";
import { recomputePriorities, type RankingSettings, search, searchSettingsFrom, startUsageRecorder } from "../search/index.ts";
import { type MigrationReport, openStore, type OpenOptions, type Store } from "../store/index.ts";
import { graphHandlers } from "./routes/graph.ts";
import { folderHandlers, ingestItemHandlers, ingestPlanHandlers } from "./routes/ingest.ts";
import { ingestBatchHandlers } from "./routes/ingest-batch.ts";
import { extractHandlers } from "./routes/ingest-extract.ts";
import { inboxHandlers } from "./routes/ingest-inbox.ts";
import { modelProposalHandlers } from "./routes/model.ts";
import { reviewHandlers } from "./routes/review.ts";
import { viewpointHandlers } from "./routes/viewpoints.ts";
import { workingHandlers } from "./routes/working.ts";
import { notificationHandlers } from "./notifications.ts";
import { gateOperation, type Handler, type RequestContext, type Route } from "./dispatch.ts";
import { type ConfigDoc, LiveWorkspaceConfig, readWorkspaceDoc, section, workspaceFile } from "../config/index.ts";
import { EngineError } from "../errors.ts";

export type { Handler, RequestContext } from "./dispatch.ts";

export const DEFAULT_PORT = 7421;
export const MAX_BODY_BYTES = 1024 * 1024;
const HOST = "127.0.0.1";

export type CaidStep = "workspace" | "model" | "store" | "queries" | "listen";

/** caid refused to start; `step` names the start-up step that failed (FEAT-005 behaviour 2). */
export class CaidStartError extends EngineError<"start-failed"> {
  readonly step: CaidStep;
  constructor(step: CaidStep, message: string) {
    super("start-failed", message);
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
  /** false turns off the daily priority recompute for this run (03 · Priority). */
  dailyPriority?: boolean;
  /** false skips the catch-up ingestion of vault changes at start (FEAT-013). */
  ingestOnStart?: boolean;
  /**
   * The embedding provider (FEAT-019). By default caid uses the one `embedding.provider` names;
   * false turns embedding off for this run, as `embedding.provider: none` does.
   */
  embedder?: Embedder | false;
  /** Runs after POST /control/stop finishes stop(). The CLI uses it to exit. */
  onAfterStop?: () => void;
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
  /** The ingestion run that is going on or queued last: the catch-up at start, or the latest `POST /ingest/run` (FEAT-013). */
  ingesting(): Promise<IngestReport | undefined>;
  stop(): Promise<void>;
}

export interface WorkspaceConfig {
  name: string;
  port: number;
  autonomy: AutonomySettings;
  search: ReturnType<typeof searchSettingsFrom>;
  graph: GraphSettings;
  embedding: EmbeddingSettings;
  /** `health.*` (FEAT-050). */
  health: HealthSettings;
  /** `backup.*` (FEAT-009). */
  backup: BackupSettings;
}

/** Read and check `workspace.yaml` as caid's first start-up step does; `cai check` runs it too. */
export function readWorkspace(dir: string): WorkspaceConfig {
  return workspaceConfigFrom(dir, readWorkspaceFile(dir));
}

function readWorkspaceFile(dir: string): ConfigDoc {
  const file = workspaceFile(dir);
  if (!existsSync(file)) throw new CaidStartError("workspace", `${file} does not exist; caid starts only on a workspace folder.`);
  try {
    return readWorkspaceDoc(dir, { required: true });
  } catch (e) {
    throw new CaidStartError("workspace", (e as Error).message);
  }
}

/** The settings caid reads, from a parsed workspace.yaml. A bad value throws CaidStartError at step `workspace`. */
export function workspaceConfigFrom(dir: string, cfg: ConfigDoc): WorkspaceConfig {
  const port = section(cfg.ports).caid ?? DEFAULT_PORT;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new CaidStartError("workspace", `workspace.yaml: ports.caid must be a port number from 1 to 65535, not ${JSON.stringify(port)}.`);
  }
  const name = typeof cfg.name === "string" && cfg.name.trim() !== "" ? cfg.name : basename(resolve(dir));
  // Each module reads its own section; any refusal is a start-up refusal here.
  const read = <T>(fn: () => T): T => {
    try {
      return fn();
    } catch (e) {
      throw new CaidStartError("workspace", (e as Error).message);
    }
  };
  return {
    name,
    port,
    autonomy: read(() => readAutonomySettings(cfg)),
    search: read(() => searchSettingsFrom(cfg)),
    graph: read(() => readGraphSettings(cfg)),
    embedding: read(() => readEmbeddingSettings(cfg)),
    health: read(() => readHealthSettings(cfg, CHECK_IDS)),
    backup: read(() => backupSettingsFrom(dir, cfg)),
  };
}

/**
 * Settings caid applies only at start: the port it listens on, the embedding provider and vector
 * size the database was built with, and the backup schedule. The rest apply on the next request.
 */
export const RESTART_SETTINGS = ["ports.caid", "embedding.*", "backup.*"] as const;

function restartOnlyChanged(a: WorkspaceConfig, b: WorkspaceConfig): boolean {
  return a.port !== b.port || JSON.stringify(a.embedding) !== JSON.stringify(b.embedding) || JSON.stringify(a.backup) !== JSON.stringify(b.backup);
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
    "cache-control": "no-store",
    [VERSION_HEADER]: String(API_VERSION),
  });
  res.end(text);
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let failed = false;
    req.on("data", (chunk: Buffer) => {
      if (failed) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        failed = true;
        reject(new ApiError("too-large", `The request body is over ${MAX_BODY_BYTES} bytes.`));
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
        reject(new ApiError("bad-request", "The request body is not valid JSON."));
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

function workspaceInfo(name: string, dir: string, startedAt: string, model: ModelLoadResult, minimums: ConfidenceMinimums) {
  return {
    name,
    path: dir,
    started_at: startedAt,
    api_version: API_VERSION,
    model: {
      domains: model.domains.length,
      types: model.types.length,
      relations: model.relations.length,
      warnings: model.findings.filter((f) => f.severity === "warning").length,
    },
    // FEAT-070: each view's default minimum confidence, so the Studio can filter and colour by it.
    minimum_confidence: minimums,
  };
}

/** Turn the query string into typed values by the operation's schemas: true/false and numbers. */
function queryValues(op: Operation, search: URLSearchParams): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, raw] of search) {
    const schema = op.query?.[key];
    const types = schema?.type === undefined ? [] : Array.isArray(schema.type) ? schema.type : [schema.type];
    if (types.includes("boolean") && (raw === "true" || raw === "false")) out[key] = raw === "true";
    else if ((types.includes("integer") || types.includes("number")) && raw.trim() !== "" && !Number.isNaN(Number(raw))) out[key] = Number(raw);
    else out[key] = raw;
  }
  return out;
}

function check(schema: JsonSchema, value: unknown, what: string): void {
  const issues = validate(schema, value);
  if (issues.length > 0) throw new ApiError("bad-param", issues.length === 1 ? issues[0]!.message : `The ${what} has ${issues.length} problems: ${issues.map((i) => i.message).join(" ")}`, issues);
}

/** Check a request against its operation (FEAT-016 behaviour 3) and build the handler's context. */
async function contextFor(op: Operation, req: IncomingMessage, url: URL, params: Record<string, string>): Promise<RequestContext> {
  check({ type: "object", properties: op.pathParams ?? {}, additionalProperties: false }, params, "path");
  const query = queryValues(op, url.searchParams);
  check({ type: "object", properties: op.query ?? {}, additionalProperties: false }, query, "query string");
  let body: Record<string, unknown> = {};
  if (op.body) {
    const raw = await readBody(req);
    if (raw !== undefined && (typeof raw !== "object" || raw === null || Array.isArray(raw))) {
      throw new ApiError("bad-request", `The body of ${op.method} ${op.path} must be a JSON object.`);
    }
    body = (raw ?? {}) as Record<string, unknown>;
    check(op.body, body, "body");
  }
  const actor = req.headers[ACTOR_HEADER] === "agent" ? "agent" : "user";
  const profile = req.headers[PROFILE_HEADER];
  return { params, query, body, actor, ...(actor === "agent" && typeof profile === "string" && profile !== "" ? { profile } : {}) };
}

export interface DailyPriority {
  /** The check that is running, if any. */
  readonly running: Promise<void> | undefined;
  /** Stop checking and wait for a recompute in progress. */
  stop(): Promise<void>;
}

interface PriorityState {
  recomputed_at: string;
}

/**
 * While caid runs: recompute stored priority now if the last daily recompute is a day old or there
 * is none, then check again every `checkMs` (03 · Priority, 06 · Scheduled maintenance). It has its own
 * schedule, kept in `stateFile`, so it runs whether or not daily backups are on or succeed.
 * A failure goes to `onError` and is retried on the next check.
 */
export function startDailyPriority(
  store: Store,
  stateFile: string,
  ranking: RankingSettings | (() => RankingSettings),
  options: { checkMs?: number; now?: () => Date; onError?: (error: unknown) => void } = {},
): DailyPriority {
  const now = options.now ?? (() => new Date());
  const onError = options.onError ?? ((e: unknown) => console.error(`caid: the daily priority recompute failed: ${(e as Error).message}`));
  let running: Promise<void> | undefined;
  let stopped = false;
  const last = (): number | undefined => {
    try {
      const t = Date.parse((JSON.parse(readFileSync(stateFile, "utf8")) as PriorityState).recomputed_at);
      return Number.isFinite(t) ? t : undefined;
    } catch {
      return undefined;
    }
  };
  const check = () => {
    if (stopped || running) return;
    running = (async () => {
      const at = now();
      const previous = last();
      if (previous !== undefined && at.getTime() - previous < DAY_MS) return;
      await recomputePriorities(store, { ranking: typeof ranking === "function" ? ranking() : ranking, now: at });
      mkdirSync(dirname(stateFile), { recursive: true });
      writeFileSync(stateFile, `${JSON.stringify({ recomputed_at: at.toISOString() } satisfies PriorityState)}\n`);
    })()
      .catch(onError)
      .finally(() => {
        running = undefined;
      });
  };
  const timer = setInterval(check, options.checkMs ?? CHECK_MS);
  timer.unref();
  check();
  return {
    get running() {
      return running;
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      await running;
    },
  };
}

function commandError(e: unknown): string {
  const err = e as { stderr?: unknown; message?: string };
  const stderr = typeof err.stderr === "string" ? err.stderr : Buffer.isBuffer(err.stderr) ? err.stderr.toString("utf8") : "";
  return (stderr || err.message || String(e)).trim();
}

/** icacls listing → account names. The first line may start with the file path. */
function aceIdentities(file: string, listing: string): string[] {
  const wanted = file.replaceAll("/", "\\").toLowerCase();
  const identities: string[] = [];
  for (const raw of listing.split(/\r?\n/)) {
    let line = raw.trim();
    if (line.toLowerCase().startsWith(wanted)) line = line.slice(file.length).trim();
    const mark = line.lastIndexOf(":(");
    if (mark <= 0 || !line.endsWith(")")) continue;
    const identity = line.slice(0, mark).trim();
    if (identity) identities.push(identity);
  }
  return identities;
}

/** FEAT-005 behaviour 9. POSIX keeps mode 0o600. Windows chmod ignores the DACL, so set one with icacls. */
function protectSessionFile(file: string): void {
  if (process.platform !== "win32") {
    chmodSync(file, 0o600); // the mode on create is masked by the umask
    return;
  }
  const run = (args: string[]) => execFileSync("icacls", args, { windowsHide: true, stdio: "pipe" });
  try {
    const csv = execFileSync("whoami", ["/user", "/fo", "csv", "/nh"], { encoding: "utf8", windowsHide: true }).replace(/^\uFEFF/, "");
    const sid = /"(S-\d+(?:-\d+)+)"/.exec(csv)?.[1];
    if (!sid) throw new Error(`whoami did not report the current user's SID: ${csv.trim()}`);
    // /inheritance:r drops inherited ACEs only. An elevated token's default DACL also
    // puts explicit SYSTEM and Administrators entries on the file, so remove whatever remains.
    run([file, "/inheritance:r"]);
    const existing = aceIdentities(file, execFileSync("icacls", [file], { encoding: "utf8", windowsHide: true }));
    if (existing.length > 0) run([file, "/remove", ...existing]);
    run([file, "/grant:r", `*${sid}:(R,W,D)`]);
    const left = aceIdentities(file, execFileSync("icacls", [file], { encoding: "utf8", windowsHide: true }));
    if (left.length !== 1) throw new Error(`icacls left ${left.length} entries on the session file: ${left.join(", ")}`);
  } catch (e) {
    throw new Error(commandError(e));
  }
}

/** Write the session file. The file is created empty and restricted before the token goes in. */
export function writeSessionFile(file: string, session: SessionFile, protect: (file: string) => void = protectSessionFile): void {
  rmSync(file, { force: true });
  writeFileSync(file, "", { mode: 0o600, flag: "wx" });
  try {
    protect(file);
  } catch (e) {
    throw new Error(`it cannot be restricted to the current user: ${(e as Error).message}`);
  }
  writeFileSync(file, JSON.stringify(session, null, 2));
}

/** `POST /graph/query` answers at most this many rows (FEAT-016 behaviour 8). */
export const QUERY_ROW_CAP = 500;

export function capRows(rows: Record<string, unknown>[]): { rows: Record<string, unknown>[]; truncated?: true } {
  return rows.length > QUERY_ROW_CAP ? { rows: rows.slice(0, QUERY_ROW_CAP), truncated: true } : { rows };
}

/** Start caid on `workspaceDir` (FEAT-005). Resolves once it listens and the session file is written. */
export async function startCaid(workspaceDir: string, options: CaidOptions = {}): Promise<Caid> {
  const dir = resolve(workspaceDir);
  // B-9: caid holds one copy of workspace.yaml. It is read again when the file changes, by the
  // Studio's settings, a hand edit or caid's own graduation write, and applied on the next request.
  // `applySettings` is set once the handlers exist; a change before that cannot happen.
  let applySettings: (next: WorkspaceConfig) => void = () => undefined;
  let live: LiveWorkspaceConfig<WorkspaceConfig>;
  try {
    live = new LiveWorkspaceConfig(dir, (doc) => workspaceConfigFrom(dir, doc), {
      onChange: (next) => applySettings(next),
      onError: (e) => console.error(`caid: workspace.yaml was not applied; the previous settings stay. ${e.message}`),
    });
  } catch (e) {
    if (e instanceof CaidStartError) throw e;
    readWorkspaceFile(dir); // throws the start-up error for a missing or unparsable file
    throw e;
  }
  let config = live.settings;
  const backups: BackupSettings = config.backup;

  let model = loadModel(dir);
  if (!model.valid) {
    const first = model.findings.find((f) => f.severity === "error");
    throw new CaidStartError("model", `The model is invalid: ${first ? `${first.file}: ${first.message}` : "see the model findings."}`);
  }

  let store: Store;
  try {
    // 04 · Schema follows the model: model files changed while caid was stopped migrate the database, after a backup.
    store = await openStore(dir, model, {
      dimensions: config.embedding.dimensions,
      migrate: {
        backupDir: () => migrationBackupDir(backups),
        onMigrated: (r) => console.error(`caid: migrated the graph database to the current model; the backup before it is ${r.backup}.`),
      },
      ...options.store,
    });
  } catch (e) {
    throw new CaidStartError("store", (e as Error).message);
  }

  // FEAT-060: edges that waited in the review queue before proposals existed become proposals, once.
  const proposalsMark = join(dir, ".state", "proposals-v1");
  if (!existsSync(proposalsMark)) {
    try {
      const converted = await convertLegacyQueue(store, config.graph.classifier.sureScore);
      mkdirSync(dirname(proposalsMark), { recursive: true });
      writeFileSync(proposalsMark, `${JSON.stringify({ converted_at: new Date().toISOString(), edges: converted.length })}\n`);
    } catch (e) {
      await store.close();
      throw new CaidStartError("store", (e as Error).message);
    }
  }

  // FEAT-070: confidence is strength or relevance only. Values that only said "it exists" are cleared, once.
  const confidenceMark = join(dir, ".state", "confidence-v1");
  if (!existsSync(confidenceMark)) {
    try {
      let since: unknown;
      try {
        since = (JSON.parse(readFileSync(proposalsMark, "utf8")) as { converted_at?: unknown }).converted_at;
      } catch {
        since = undefined;
      }
      const migrated = await migrateConfidence(store, typeof since === "string" ? { proposalsSince: since } : {});
      mkdirSync(dirname(confidenceMark), { recursive: true });
      writeFileSync(confidenceMark, `${JSON.stringify({ migrated_at: new Date().toISOString(), ...migrated })}\n`);
    } catch (e) {
      await store.close();
      throw new CaidStartError("store", (e as Error).message);
    }
  }
  for (const moved of movedSettings(live.doc)) console.error(`caid: ${moved.message}`);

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

  // FEAT-019: the provider is called lazily, so caid starts whether or not the runtime is up.
  // Vectors must fit the database, so a store option that overrides the size (tests) wins.
  const dimensions = options.store?.dimensions ?? config.embedding.dimensions;
  const embedder = options.embedder === false ? undefined : (options.embedder ?? localEmbedder({ ...config.embedding, dimensions }));
  const embedTexts = embedder ? (texts: string[]) => embedder.embed(texts) : undefined;
  // `remember` compares stored text with stored text; a search query takes the model's query prefix.
  const embedText = embedder ? async (text: string) => (await embedder.embed([text]))[0]! : undefined;
  const embedQuery = embedder ? async (text: string) => (await embedder.embed([text], "query"))[0]! : undefined;
  // B-3: a search counts its hits as uses in memory; they are written in one batch every few seconds and on stop.
  const usage = startUsageRecorder(store, { ranking: () => config.search.ranking });

  // FEAT-013: one ingestion run at a time; a request queued behind a run starts its own check after it.
  let ingestQueue: Promise<IngestReport | undefined> = Promise.resolve(undefined);
  let lastIngest: { report?: IngestReport; error?: string; finished_at: string } | undefined;
  // FEAT-075: `batch` names who started an agent's batch run; its new links wait in review as one batch.
  const ingest = (full: boolean, paths?: string[], batch?: { created_by: string | null }): Promise<IngestReport> => {
    const run = ingestQueue.then(async () => {
      try {
        const report = await ingestVault(store, model, dir, {
          graph: config.graph,
          ranking: config.search.ranking,
          ...(full ? { check: { full: true } } : paths ? { check: { paths } } : {}),
          ...(embedTexts ? { embed: embedTexts } : {}),
          ...(batch ? { batch } : {}),
        });
        lastIngest = { report, finished_at: new Date().toISOString() };
        return report;
      } catch (e) {
        lastIngest = { error: (e as Error).message, finished_at: new Date().toISOString() };
        throw e;
      }
    });
    ingestQueue = run.catch(() => undefined);
    return run;
  };
  // FEAT-075: the notes a run re-reads by path, checked before the gate and the queue, so a refused path runs nothing.
  const ingestPaths = (body: Record<string, unknown>): string[] | undefined => {
    if (body.paths === undefined) return undefined;
    if (body.full === true) throw new ApiError("bad-param", "Give full or paths, not both: full re-reads every file.");
    return vaultPaths(dir, body.paths as string[]);
  };
  // FEAT-075 (product owner, Dec 17, 2026): an agent's run files a review batch. It writes as a person's run
  // does only with `direct` and ingest.run at notify or auto. Blocked refuses. A user's run is direct (D18).
  // The handler checks the level itself: at propose the run goes on as a batch, where the dispatcher would hold it.
  const runIngest = async (ctx: RequestContext) => {
    const paths = ingestPaths(ctx.body);
    const full = ctx.body.full === true;
    const where = paths ? (paths.length === 1 ? paths[0]! : `${paths.length} notes`) : full ? "every vault file" : "the vault changes";
    const action: Action = { class: "ingest.run", actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}), ...(paths ? { targets: paths } : {}), summary: `re-read ${where}` };
    let decision = decide(autonomy.settings, action);
    const direct = ctx.body.direct === true;
    const batch = ctx.actor === "agent" && decision.outcome !== "refuse" && !(direct && decision.outcome === "execute");
    if (batch) {
      const why = direct ? `ingest.run at ${decision.level} does not allow a direct run` : "The agent did not ask for a direct run";
      decision = { ...decision, outcome: "queue", notify: false, reason: `${decision.reason} ${why}, so its note link changes wait in review as one batch.` };
    }
    autonomy.record(action, decision);
    if (decision.outcome === "refuse") throw new ApiError("blocked", decision.reason);
    const report = await ingest(full, paths, batch ? { created_by: ctx.actor } : undefined);
    return {
      ingest: report,
      mode: batch ? "batch" : "direct",
      ...(ctx.actor === "agent" ? { decision: { class: decision.class, level: decision.level, reason: decision.reason } } : {}),
    };
  };

  const autonomy = new AutonomyGate(config.autonomy, join(dir, ".state", "logs", "actions.jsonl"));
  // 04 · Schema follows the model: after an applied model change, migrate the live database and
  // rebuild the handlers on the new model. It waits for a running ingest, and ingest waits for it.
  const migrate = async (): Promise<MigrationReport | undefined> => {
    const next = loadModel(dir);
    if (!next.valid) {
      const first = next.findings.find((f) => f.severity === "error");
      throw new Error(`The model is invalid: ${first ? `${first.file}: ${first.message}` : "see the model findings."}`);
    }
    const nextCatalog = prepareQueries(next);
    const run = ingestQueue.then(() => store.migrate(next, { backupDir: migrationBackupDir(backups) }));
    ingestQueue = run.then(
      () => undefined,
      () => undefined,
    );
    const report = await run;
    model = next;
    catalog = nextCatalog;
    routes = buildRoutes();
    return report;
  };

  // One handler per operation in the registry (engine/api/operations.ts), keyed by its id (FEAT-016).
  // Each component's handlers are in engine/caid/routes/; the rest are below.
  const makeHandlers = (): Record<string, Route> => ({
    ...graphHandlers({ store, model, settings: config.graph, autonomy, workspaceDir: dir }),
    ...workingHandlers({ store, model, settings: config.graph, autonomy, ...(embedText ? { embedText } : {}) }),
    ...ingestItemHandlers({ store }),
    ...folderHandlers({ store, workspaceDir: dir, settingsWritten: () => live.reload() }),
    ...viewpointHandlers({ store, model, workspaceDir: dir }),
    ...modelProposalHandlers({
      workspaceDir: dir,
      autonomy,
      store,
      migrate,
      nodesOfType: async (type) => {
        const nodes = await store.graph.findNodes({ kind: "entity", type }, { props: false });
        return nodes.map((n) => n.id);
      },
    }),
    ...ingestPlanHandlers({ workspace: dir, model, store, autonomy }),
    ...ingestBatchHandlers({ workspaceDir: dir }),
    ...reviewHandlers({ store, model, settings: config.graph, autonomy, workspaceDir: dir, migrate, workspace: live.doc }),
    ...inboxHandlers({
      workspaceDir: dir,
      workspace: live.doc,
      model,
      resolveVaultRoot: () => readVaultConfig(dir).root,
    }),
    ...extractHandlers({ store, model, settings: config.graph, autonomy, workspaceDir: dir, workspace: live.doc, ...(embedText ? { embedText } : {}) }),
    ...notificationHandlers({
      workspaceDir: dir,
      actionLogPath: autonomy.logPath,
      lastIngest: () => lastIngest,
      lookup: {
        nodes: async (ids) => (await store.graph.getNodes(ids)).map((n) => ({ id: n.id, title: n.title })),
        edge: (id) => store.graph.getEdge(id),
      },
    }),
    "workspace.get": async () => workspaceInfo(config.name, dir, startedAt, model, config.graph.minimums),
    "model.get": async () => ({
      domains: model.domains,
      types: model.types,
      relations: model.relations,
      unmapped: model.unmapped,
      vocabulary: relationVocabulary(model).terms,
      findings: model.findings,
    }),
    // FEAT-050: run the health checks; the day's snapshot feeds the trend. Never gated: reading stays open.
    "health.get": async ({ query }) =>
      runHealthChecks({
        store,
        model,
        workspaceDir: dir,
        workspace: live.doc,
        graph: config.graph,
        settings: config.health,
        ...(typeof query.domain === "string" ? { domain: query.domain } : {}),
      }),
    "graph.backup": async () => {
      await usage.flush();
      return { backup: await takeBackup(store, backups, "manual") };
    },
    // FEAT-013: run the vault change check and ingest what changed; `full: true` re-reads every file.
    // FEAT-075: `paths` re-reads only those notes; an agent's call is gated as ingest.run.
    "ingest.run": runIngest,
    "ingest.last": async () => ({ ingest: lastIngest ?? null }),
    // FEAT-008; FEAT-019 adds the query vector, and full text alone while the provider is unavailable.
    search: async ({ body }) => search(store, body as never, { ...config.search, usage, ...(embedQuery ? { embed: embedQuery } : {}) }),
    // FEAT-074: current links unless include_history; a relation filter and paging per list.
    "node.get": async ({ params, query }) =>
      nodeView(store, params.id!, {
        include_working: query.include_working === true,
        include_target: query.include_target === true,
        include_history: query.include_history === true,
        ...(typeof query.relation === "string" ? { relation: query.relation } : {}),
        ...(typeof query.limit === "number" ? { limit: query.limit } : {}),
        ...(typeof query.offset === "number" ? { offset: query.offset } : {}),
        flagBelow: config.search.flagBelow,
      }),
    "graph.query": async ({ body }) => {
      // FEAT-011: impact walks the catalog's hop templates; one row per reached node, with its term.
      if (body.name === "impact") return capRows(impactRows(await impact(catalog, store.graph, parseImpactRequest(body.params ?? {}, config.graph.minimums.impact))));
      // FEAT-011: the baseline-versus-target gap (03 · Baseline and target).
      if (body.name === "gap") return capRows((await gap(store, parseGapRequest((body.params ?? {}) as Record<string, unknown>))) as unknown as Record<string, unknown>[]);
      // FEAT-051: the Graph explorer's read, with its own bound instead of the row cap.
      if (body.name === EXPLORER_QUERY) {
        return (await explorerGraph(store, parseExplorerRequest((body.params ?? {}) as Record<string, unknown>))) as unknown as { rows: Record<string, unknown>[]; truncated?: true };
      }
      return capRows(await catalog.run(store.graph, body.name as string, (body.params ?? {}) as Record<string, unknown>));
    },
  });
  let requestStop: (() => Promise<void>) | undefined;
  const buildRoutes = () => {
    const handlers = makeHandlers();
    return OPERATIONS.map((op) => {
      const fn = handlers[op.id];
      if (!fn) throw new Error(`caid has no handler for operation ${op.id}.`);
      return { op, fn: gateOperation(op, fn, autonomy) };
    });
  };
  let routes = buildRoutes();
  applySettings = (next) => {
    if (restartOnlyChanged(config, next)) {
      console.error(`caid: workspace.yaml changed settings that apply after a restart (${RESTART_SETTINGS.join(", ")}); the rest apply now.`);
    }
    config = { ...next, port: config.port, embedding: config.embedding, backup: config.backup };
    autonomy.update(config.autonomy);
    routes = buildRoutes();
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (!localRequest(req, port)) throw new ApiError("forbidden", "caid accepts local requests only.");
      if (!tokenMatches(req.headers.authorization, token)) throw new ApiError("unauthorized", "A valid session token is required.");
      const asked = req.headers[VERSION_HEADER];
      if (asked !== undefined && asked !== String(API_VERSION)) {
        throw new ApiError("unsupported-version", `caid serves API version ${API_VERSION}, not ${JSON.stringify(asked)}.`);
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      // B-9: a changed workspace.yaml applies from this request on (one stat when nothing changed).
      live.refresh();
      // Studio stop (FEAT-048). Not an MCP tool. Loopback and the session token are already checked.
      if (req.method === "POST" && url.pathname === "/control/stop") {
        send(res, 200, { stopping: true });
        setTimeout(() => {
          void requestStop?.()
            .catch((e: unknown) => console.error(`caid: stop did not complete: ${(e as Error).message}`))
            .finally(() => options.onAfterStop?.());
        }, 30);
        return;
      }
      const matches = routes.flatMap((r) => {
        const params = matchPath(r.op.path, url.pathname);
        return params ? [{ ...r, params }] : [];
      });
      if (matches.length === 0) throw new ApiError("not-found", `There is no endpoint ${url.pathname}.`);
      const route = matches.find((m) => m.op.method === req.method);
      if (!route) {
        res.setHeader("allow", matches.map((m) => m.op.method).join(", "));
        throw new ApiError("method-not-allowed", `${url.pathname} does not accept ${req.method}.`);
      }
      send(res, 200, await route.fn(await contextFor(route.op, req, url, route.params)));
    } catch (e) {
      // B-8: every engine error carries the API code it answers with; the rest are caid's own failures.
      const api = toApiError(e);
      if (api) return send(res, api.status, api.body());
      // The answer stays generic; the cause goes to caid's own stderr so it can be diagnosed.
      console.error(`caid: ${req.method} ${req.url ?? ""} failed: ${(e as Error)?.stack ?? String(e)}`);
      send(res, 500, new ApiError("internal", "caid could not complete the request.").body());
    }
  };

  // stop() waits for these before it closes the store, so a handler keeps its later writes.
  const inFlight = new Set<Promise<void>>();
  let closing = false;
  const server: Server = createServer((req, res) => {
    if (closing) {
      res.setHeader("connection", "close");
      return send(res, 503, new ApiError("unavailable", "caid is stopping.").body());
    }
    const p = handle(req, res).finally(() => inFlight.delete(p));
    inFlight.add(p);
  });
  try {
    await new Promise<void>((ok, fail) => {
      server.once("error", fail);
      server.listen(port, HOST, () => {
        server.off("error", fail);
        ok();
      });
    });
  } catch (e) {
    await usage.stop();
    await store.close();
    throw new CaidStartError("listen", `caid cannot listen on ${HOST}:${port}: ${(e as Error).message}`);
  }
  port = (server.address() as AddressInfo).port;

  const abandonListen = async (message: string): Promise<never> => {
    rmSync(sessionFile, { force: true });
    await new Promise<void>((ok) => server.close(() => ok()));
    await usage.stop();
    await store.close();
    throw new CaidStartError("listen", message);
  };
  const session: SessionFile = { pid: process.pid, port, token, started_at: startedAt };
  try {
    writeSessionFile(sessionFile, session);
  } catch (e) {
    await abandonListen(`caid cannot write ${sessionFile}: ${(e as Error).message}`);
  }

  const daily = backups.daily && options.dailyBackups !== false ? startDailyBackups(store, backups) : undefined;
  const dailyPriority = options.dailyPriority !== false ? startDailyPriority(store, join(dir, ".state", "cache", "priority-recompute.json"), () => config.search.ranking) : undefined;
  // 04 · Change detection: when caid was stopped nothing ran, so a start catches up from the diff.
  // It runs behind the listening service; a failure is kept for GET /ingest/run.
  if (options.ingestOnStart !== false) ingest(false).catch(() => undefined);

  let stopping: Promise<void> | undefined;
  const stop = (): Promise<void> => {
    stopping ??= (async () => {
      try {
        closing = true;
        const closed = new Promise<void>((ok) => server.close(() => ok()));
        server.closeIdleConnections();
        await Promise.allSettled([...inFlight]);
        server.closeAllConnections();
        await closed;
        await ingestQueue;
        await daily?.stop();
        await dailyPriority?.stop();
        await usage.stop();
        await store.close();
      } finally {
        rmSync(sessionFile, { force: true });
      }
    })();
    return stopping;
  };
  requestStop = stop;
  return {
    port,
    sessionFile,
    autonomy,
    ingesting: () => ingestQueue,
    stop,
  };
}
