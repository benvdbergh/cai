// Model and workspace diagnostics for the Problems panel (FEAT-046).
// Do not start caid from a status refresh. Do not read notes in the vault.
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import * as vscode from "vscode";
import { LineCounter, parse, parseDocument } from "yaml";
import { loadModel, type Finding } from "../../../engine/model/load.ts";
import { toPosix } from "../../../engine/paths.ts";
import { activeEditorPath } from "./active-file.ts";
import { DEFAULT_CAID_PORT, locateWorkspace, matchForeign, selectWorkspaceRoot, type LiveServe } from "./lifecycle-core.ts";
import { listProcessCommands, workspaceFromServeCommand } from "./process-commands.ts";

export { locateWorkspace };

const PROBE_MS = 2_000;
const POLL_MS = 5000;
const FOREIGN_POLL_MS = 30_000;

export type CaidState = "running" | "foreign" | "unreachable" | "no_workspace";

export interface HostDiagnostic {
  file: string;
  /** 1-based line in the file. */
  line: number;
  severity: "error" | "warning";
  message: string;
  rule: string;
}

export interface HostReport {
  text: string;
  tooltip: string;
  caidState: CaidState;
  diagnostics: HostDiagnostic[];
  workspace?: string;
  foreignWorkspace?: string;
}

interface SessionFile {
  pid: number;
  port: number;
  token: string;
}

interface WorkspaceRead {
  name?: string;
  hosted: boolean;
  port: number | undefined;
  problems: HostDiagnostic[];
}

interface ModelCache {
  root: string;
  workspace: WorkspaceRead;
  findings: HostDiagnostic[];
}

interface InspectOptions {
  /** When false, reuse cached model findings and skip process scans unless stale. */
  validateModel?: boolean;
  /** When false, skip scanning for a served workspace when no open folder has workspace.yaml. */
  scanServed?: boolean;
  /** Cached model validation from a prior full run for the same workspace root. */
  modelCache?: ModelCache;
  /** Previous foreign workspace result to reuse between FOREIGN_POLL_MS intervals. */
  cachedForeign?: { path: string; name: string };
  /** True when foreign workspace scan is allowed on this run. */
  allowForeignScan?: boolean;
}

type ReportListener = (report: HostReport) => void;

interface HostSlot {
  listeners: Set<ReportListener>;
  started: boolean;
  diagnostics: boolean;
  refresh?: () => void;
  latest?: HostReport;
  modelCache?: ModelCache;
  lastForeignScanAt: number;
  lastForeign?: { path: string; name: string };
}

const slots = new WeakMap<vscode.ExtensionContext, HostSlot>();

/** Read reachability and local problems for one open folder. */
export async function inspectWorkspace(start: string | undefined): Promise<HostReport> {
  const root = locateWorkspace(start);
  if (!root) return emptyReport();
  return inspectKnown(root);
}

/** Prefer the workspace that contains the active file. A running caid counts when no open folder has workspace.yaml. */
export async function inspectOpenFolders(
  starts: readonly string[],
  activeFile?: string,
  options: InspectOptions = {},
): Promise<HostReport> {
  const root = selectWorkspaceRoot(starts, activeFile);
  if (root) return inspectKnown(root, options);
  if (options.scanServed === false) return emptyReport();
  const served = await findServedWorkspace();
  if (served) return inspectKnown(served, options);
  return emptyReport();
}

async function inspectKnown(root: string, options: InspectOptions = {}): Promise<HostReport> {
  try {
    return await inspectRoot(root, options);
  } catch {
    return {
      text: `CAI: ${statusName(basename(root))} · caid unreachable`,
      tooltip: "The status check failed.",
      caidState: "unreachable",
      diagnostics: [],
      workspace: root,
    };
  }
}

/** The other workspace that holds this port, or undefined. */
export async function foreignWorkspace(ourRoot: string, port: number): Promise<{ path: string; name: string } | undefined> {
  const commands = await listProcessCommands();
  const serves: LiveServe[] = [];
  const seen = new Set<string>();
  for (const command of commands) {
    const start = workspaceFromServeCommand(command);
    if (!start) continue;
    const root = locateWorkspace(start);
    if (!root || seen.has(root.toLowerCase())) continue;
    seen.add(root.toLowerCase());
    const session = readSession(root);
    if (!session) continue;
    serves.push({ workspace: root, port: session.port, name: workspaceLabel(root) });
  }
  const match = matchForeign(ourRoot, port, serves);
  return match ? { path: match.workspace, name: match.name } : undefined;
}

/** Run one status refresh when the host is already listening. */
export function refreshHost(context: vscode.ExtensionContext): void {
  slot(context).refresh?.();
}

/** The last status report, or undefined before the first refresh. */
export function latestHostReport(context: vscode.ExtensionContext): HostReport | undefined {
  return slot(context).latest;
}

/** The workspace of a live caid, or undefined when no serve command has a live session. */
async function findServedWorkspace(): Promise<string | undefined> {
  const commands = await listProcessCommands();
  const seen = new Set<string>();
  for (const command of commands) {
    const start = workspaceFromServeCommand(command);
    if (!start) continue;
    const root = locateWorkspace(start);
    if (!root || seen.has(root)) continue;
    seen.add(root);
    if (readSession(root)) return root;
  }
  return undefined;
}

/** Register Problems panel diagnostics. Safe to call more than once. */
export function registerDiagnostics(context: vscode.ExtensionContext): void {
  const current = slot(context);
  if (current.diagnostics) return;
  current.diagnostics = true;
  const collection = vscode.languages.createDiagnosticCollection("CAI");
  context.subscriptions.push(collection);
  bindHost(context, (report) => applyDiagnostics(collection, report));
}

/** Add one listener. The first listener starts the refresh. */
export function bindHost(context: vscode.ExtensionContext, listener: ReportListener): void {
  const current = slot(context);
  current.listeners.add(listener);
  if (current.started) return;
  current.started = true;
  let ticket = 0;
  const refresh = (full = true): void => {
    const mine = ++ticket;
    const now = Date.now();
    const allowForeignScan = full || now - current.lastForeignScanAt >= FOREIGN_POLL_MS;
    const starts = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
    const options: InspectOptions = {
      validateModel: full,
      scanServed: full,
      modelCache: current.modelCache,
      cachedForeign: current.lastForeign,
      allowForeignScan,
    };
    void inspectOpenFolders(starts, activeEditorPath(), options).then(
      (report) => {
        if (mine !== ticket) return;
        current.latest = report;
        if (options.modelCache) current.modelCache = options.modelCache;
        if (allowForeignScan) {
          current.lastForeignScanAt = Date.now();
          current.lastForeign = options.cachedForeign;
        }
        for (const listen of [...current.listeners]) {
          try {
            listen(report);
          } catch {
            // A listener error must not escape after caid answers.
          }
        }
      },
      () => {
        // A probe error must not escape into the side panel.
      },
    );
  };
  context.subscriptions.push({ dispose: () => current.listeners.clear() });
  context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => refresh(true)));
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (watchedPath(document.uri.fsPath)) refresh(true);
    }),
  );
  const timer = setInterval(() => refresh(false), POLL_MS);
  if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
  current.refresh = () => refresh(true);
  // Defer the initial model validation and probe so activate() returns without blocking.
  const initial = setTimeout(() => refresh(true), 0);
  if (typeof initial === "object" && initial !== null && "unref" in initial) initial.unref();
  context.subscriptions.push({ dispose: () => clearTimeout(initial) });
}

function slot(context: vscode.ExtensionContext): HostSlot {
  let current = slots.get(context);
  if (!current) {
    current = { listeners: new Set(), started: false, diagnostics: false, lastForeignScanAt: 0 };
    slots.set(context, current);
  }
  return current;
}

function watchedPath(fsPath: string): boolean {
  const path = toPosix(fsPath);
  return path.endsWith("/workspace.yaml") || /\/model\/[^/]+\.yaml$/.test(path);
}

function applyDiagnostics(collection: vscode.DiagnosticCollection, report: HostReport): void {
  collection.clear();
  const groups = new Map<string, vscode.Diagnostic[]>();
  for (const entry of report.diagnostics) {
    const list = groups.get(entry.file) ?? [];
    list.push(toVscode(entry));
    groups.set(entry.file, list);
  }
  for (const [file, list] of groups) collection.set(vscode.Uri.file(file), list);
}

function toVscode(entry: HostDiagnostic): vscode.Diagnostic {
  const line = Math.max(0, entry.line - 1);
  const range = new vscode.Range(new vscode.Position(line, 0), new vscode.Position(line, 1));
  const severity = entry.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning;
  const diagnostic = new vscode.Diagnostic(range, entry.message, severity);
  diagnostic.code = entry.rule;
  diagnostic.source = "CAI";
  return diagnostic;
}

function emptyReport(): HostReport {
  return {
    text: "CAI: no workspace",
    tooltip: "Open a folder with a workspace.yaml file.",
    caidState: "no_workspace",
    diagnostics: [],
  };
}

async function inspectRoot(root: string, options: InspectOptions = {}): Promise<HostReport> {
  const reuseModel = options.validateModel === false && options.modelCache?.root === root;
  const workspace = reuseModel ? options.modelCache!.workspace : readWorkspaceFile(root, join(root, "workspace.yaml"));
  const findings = reuseModel
    ? options.modelCache!.findings
    : loadModel(root).findings.map((finding) => toDiagnostic(root, finding));
  if (!reuseModel) {
    options.modelCache = { root, workspace, findings };
  }
  const reachable = await caidReachable(root);
  const port = workspace.port;
  let foreign: { path: string; name: string } | undefined;
  if (!reachable && port !== undefined) {
    if (options.allowForeignScan !== false) {
      foreign = await foreignWorkspace(root, port);
      options.cachedForeign = foreign;
    } else {
      foreign = options.cachedForeign;
    }
  } else {
    options.cachedForeign = undefined;
  }
  const caidState: CaidState = reachable ? "running" : foreign ? "foreign" : "unreachable";
  const state = reachable ? "caid running" : foreign ? `caid serves ${foreign.name}` : "caid unreachable";
  const hostedText = workspace.hosted ? " · hosted provider" : "";
  const name = statusName(workspace.name ?? basename(root));
  return {
    text: `CAI: ${name} · ${state}${hostedText}`,
    tooltip: tooltip(reachable, workspace.hosted, findings.some((item) => item.severity === "error"), foreign, port),
    caidState,
    diagnostics: [...workspace.problems, ...findings],
    workspace: root,
    foreignWorkspace: foreign?.path,
  };
}

function tooltip(
  reachable: boolean,
  hosted: boolean,
  modelErrors: boolean,
  foreign: { name: string } | undefined,
  port: number | undefined,
): string {
  const head = foreign
    ? `caid on port ${port} serves ${foreign.name}. Select Use this folder to stop that caid and start this workspace.`
    : reachable
      ? "caid is running."
      : "caid is unreachable.";
  const provider = hosted ? " This workspace uses a hosted provider." : "";
  const model = modelErrors ? " The model has errors." : "";
  return head + provider + model;
}

function workspaceLabel(root: string): string {
  try {
    const doc = parse(readFileSync(join(root, "workspace.yaml"), "utf8")) as { name?: unknown };
    if (typeof doc?.name === "string" && doc.name.trim() !== "") return statusName(doc.name);
  } catch {
    // Use the folder name when workspace.yaml has no name.
  }
  return statusName(basename(root));
}

function toDiagnostic(root: string, finding: Finding): HostDiagnostic {
  return {
    file: join(root, "model", finding.file),
    line: finding.line ?? 1,
    severity: finding.severity,
    message: `${finding.message} Rule: ${finding.rule}.`,
    rule: finding.rule,
  };
}

function statusName(name: string): string {
  const clean = name.replace(/[\r\n\t]/g, " ").replace(/\s+/g, " ").trim();
  if (clean === "") return "workspace";
  return clean.length > 60 ? `${clean.slice(0, 57)}...` : clean;
}

function readWorkspaceFile(root: string, file: string): WorkspaceRead {
  const lineCounter = new LineCounter();
  const parsed = parseDocument(readFileSync(file, "utf8"), { lineCounter, prettyErrors: false });
  if (parsed.errors.length > 0) {
    return {
      name: basename(root),
      hosted: false,
      port: undefined,
      problems: parsed.errors.slice(0, 20).map((err) => ({
        file,
        line: linePos(lineCounter, err.pos[0]),
        severity: "error" as const,
        message: "workspace.yaml cannot be parsed.",
        rule: "workspace.yaml-syntax",
      })),
    };
  }
  const doc: unknown = parsed.toJS();
  if (typeof doc !== "object" || doc === null || Array.isArray(doc)) {
    return {
      name: basename(root),
      hosted: false,
      port: undefined,
      problems: [
        {
          file,
          line: 1,
          severity: "error",
          message: "workspace.yaml must contain a mapping.",
          rule: "workspace.not-a-mapping",
        },
      ],
    };
  }
  const cfg = doc as Record<string, unknown>;
  const problems: HostDiagnostic[] = [];
  const hostedEmbedding = providerProblem(cfg.embedding, "embedding.provider", file, problems);
  const hostedAgent = providerProblem(cfg.agent, "agent.provider", file, problems);
  const port = portProblem(cfg.ports, file, problems);
  const name = typeof cfg.name === "string" && cfg.name.trim() !== "" ? cfg.name : basename(root);
  return { name, hosted: hostedEmbedding || hostedAgent, port, problems };
}

function providerProblem(
  section: unknown,
  key: "embedding.provider" | "agent.provider",
  file: string,
  problems: HostDiagnostic[],
): boolean {
  if (typeof section !== "object" || section === null || Array.isArray(section)) return false;
  const record = section as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, "provider")) return false;
  const value = record.provider;
  if (value === "local" || value === "none") return false;
  const hosted = typeof value === "string";
  const message =
    hosted && key === "agent.provider"
      ? "agent.provider names a hosted model provider."
      : key === "embedding.provider"
        ? "embedding.provider must be local or none."
        : "agent.provider must be none or local.";
  problems.push({
    file,
    line: 1,
    severity: key === "embedding.provider" ? "error" : "warning",
    message,
    rule: key,
  });
  return hosted;
}

function portProblem(section: unknown, file: string, problems: HostDiagnostic[]): number | undefined {
  if (typeof section !== "object" || section === null || Array.isArray(section)) return DEFAULT_CAID_PORT;
  const record = section as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, "caid")) return DEFAULT_CAID_PORT;
  const port = record.caid;
  if (typeof port === "number" && Number.isInteger(port) && port >= 1 && port <= 65535) return port;
  problems.push({
    file,
    line: 1,
    severity: "error",
    message: "ports.caid must be a whole number from 1 to 65535.",
    rule: "ports.caid",
  });
  return undefined;
}

function linePos(counter: LineCounter, index: number | undefined): number {
  if (index === undefined) return 1;
  try {
    return counter.linePos(index).line;
  } catch {
    return 1;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** The running session, or undefined when the file is missing or the process has ended. */
export function readSession(workspace: string): SessionFile | undefined {
  try {
    const raw = JSON.parse(readFileSync(join(workspace, ".state", "caid.json"), "utf8")) as Partial<SessionFile>;
    if (typeof raw.pid !== "number" || typeof raw.port !== "number" || typeof raw.token !== "string") return undefined;
    if (raw.token.trim() === "" || /\s/.test(raw.token)) return undefined;
    if (!Number.isInteger(raw.port) || raw.port < 1 || raw.port > 65535) return undefined;
    return alive(raw.pid) ? { pid: raw.pid, port: raw.port, token: raw.token } : undefined;
  } catch {
    return undefined;
  }
}

async function caidReachable(workspace: string): Promise<boolean> {
  const session = readSession(workspace);
  if (!session) return false;
  try {
    const response = await fetch(`http://127.0.0.1:${session.port}/workspace`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${session.token}`,
        "cai-api-version": "1",
      },
      signal: AbortSignal.timeout(PROBE_MS),
    });
    await response.body?.cancel();
    return response.status === 200;
  } catch {
    return false;
  }
}
