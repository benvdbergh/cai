// Studio caid lifecycle decisions (FEAT-048). This module does not import VS Code.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse } from "yaml";
import { isUnder } from "../../../engine/paths.ts";

export const PARENT_LIMIT = 8;
export const DEFAULT_CAID_PORT = 7421;
export const SERVICE_COMMAND = "cai.serviceActions";
export const PROBLEMS_COMMAND = "workbench.action.problems.focus";
export const CONTROL_STOP_PATH = "/control/stop";
export const STOP_GRACE_MS = 5_000;
export const STOP_KILL_WAIT_MS = 2_000;

export type ServiceAction = "start" | "stop" | "restart" | "problems" | "use";
export type StopResult = "absent" | "stopped" | "killed" | "alive";

export interface SessionRecord {
  pid: number;
  port: number;
  token: string;
  file: string;
}

export interface LiveServe {
  workspace: string;
  port: number;
  name: string;
}

export interface AutoStartInput {
  trusted: boolean;
  autoStart: boolean;
  workspace?: string;
  livePid: boolean;
  foreign: boolean;
}

export interface ActionHooks {
  trusted: boolean;
  workspace?: string;
  foreignWorkspace?: string;
  livePid: boolean;
  stop: (workspace: string) => Promise<boolean>;
  start: (workspace: string) => Promise<void>;
  problems: () => Promise<void>;
  warn: (message: string) => void;
}

export interface StopHooks {
  platform?: NodeJS.Platform;
  alive?: (pid: number) => boolean;
  kill?: (pid: number, signal: NodeJS.Signals) => void;
  requestStop?: (record: SessionRecord) => Promise<void>;
  readRecord?: (workspace: string) => SessionRecord | undefined;
  sessionExists?: (file: string) => boolean;
  removeSession?: (file: string) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  graceMs?: number;
  killWaitMs?: number;
}

const LOCATE_CACHE_TTL_MS = 10_000;
const locateCache = new Map<string, { value: string | undefined; expiresAt: number }>();

/** Clear cached filesystem and PATH lookups. Intended for tests. */
export function clearLifecycleCaches(): void {
  locateCache.clear();
  pathCache.clear();
}

/** The workspace folder, or undefined when workspace.yaml is not in range. */
export function locateWorkspace(start: string | undefined): string | undefined {
  if (!start) return undefined;
  const resolved = resolve(start);
  const now = Date.now();
  const hit = locateCache.get(resolved);
  if (hit && now < hit.expiresAt) return hit.value;
  let dir = resolved;
  let found: string | undefined;
  for (let i = 0; i <= PARENT_LIMIT; i++) {
    if (existsSync(join(dir, "workspace.yaml"))) {
      found = dir;
      break;
    }
    const parent = resolve(dir, "..");
    if (parent === dir) break;
    dir = parent;
  }
  locateCache.set(resolved, { value: found, expiresAt: now + LOCATE_CACHE_TTL_MS });
  return found;
}

/** True when both paths name the same folder. */
export function samePath(left: string, right: string): boolean {
  const a = resolve(left);
  const b = resolve(right);
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/** True when file is the root or a path inside the root (the engine's rule, engine/paths.ts). */
export const isInside = isUnder;

/**
 * Pick one workspace root.
 * Prefer the root that contains the active editor.
 * Do not change the folder list.
 */
export function selectWorkspaceRoot(folders: readonly string[], activeFile?: string): string | undefined {
  const roots: string[] = [];
  for (const folder of folders) {
    const root = locateWorkspace(folder);
    if (!root) continue;
    if (roots.some((item) => samePath(item, root))) continue;
    roots.push(root);
  }
  if (roots.length === 0) return undefined;
  if (activeFile) {
    const match = roots.find((root) => isInside(root, activeFile));
    if (match) return match;
  }
  return roots[0];
}

/** The caid port from workspace.yaml, or undefined when the value is invalid. */
export function readCaidPort(workspace: string): number | undefined {
  try {
    const doc = parse(readFileSync(join(workspace, "workspace.yaml"), "utf8")) as { ports?: { caid?: unknown } };
    const ports = doc?.ports;
    if (typeof ports !== "object" || ports === null || Array.isArray(ports)) return DEFAULT_CAID_PORT;
    if (!Object.prototype.hasOwnProperty.call(ports, "caid")) return DEFAULT_CAID_PORT;
    const port = ports.caid;
    if (typeof port === "number" && Number.isInteger(port) && port >= 1 && port <= 65535) return port;
    return undefined;
  } catch {
    return undefined;
  }
}

/** A live serve on the same port for a different workspace. */
export function matchForeign(ourRoot: string, port: number, serves: readonly LiveServe[]): LiveServe | undefined {
  return serves.find((item) => item.port === port && !samePath(item.workspace, ourRoot));
}

/** Spawn when the window may start caid and this workspace has no live session. */
export function autoStartDecision(input: AutoStartInput): "spawn" | "skip" {
  if (!input.trusted || !input.autoStart || !input.workspace || input.livePid || input.foreign) return "skip";
  return "spawn";
}

/** Missing and true both start caid. False keeps a manual start. */
export function autoStartEnabled(value: unknown): boolean {
  return value !== false;
}

export function serviceActionItems(foreign: boolean): ServiceAction[] {
  const items: ServiceAction[] = ["start", "stop", "restart", "problems"];
  if (foreign) items.push("use");
  return items;
}

export function serviceActionLabel(action: ServiceAction): string {
  switch (action) {
    case "start":
      return "Start";
    case "stop":
      return "Stop";
    case "restart":
      return "Restart";
    case "problems":
      return "Problems";
    case "use":
      return "Use this folder";
  }
}

/** Run one status action. Stop returns false when the pid is still alive. */
export async function handleServiceAction(action: ServiceAction, hooks: ActionHooks): Promise<void> {
  if (action === "problems") {
    await hooks.problems();
    return;
  }
  if ((action === "start" || action === "restart" || action === "use") && !hooks.trusted) {
    hooks.warn("Trust this window before caid starts.");
    return;
  }
  if (action === "start") {
    if (!hooks.workspace || hooks.livePid || hooks.foreignWorkspace) return;
    await hooks.start(hooks.workspace);
    return;
  }
  if (action === "stop") {
    if (!hooks.workspace || !hooks.livePid) return;
    await hooks.stop(hooks.workspace);
    return;
  }
  if (action === "restart") {
    if (!hooks.workspace || (hooks.foreignWorkspace && !hooks.livePid)) return;
    if (hooks.livePid) {
      const gone = await hooks.stop(hooks.workspace);
      if (!gone) return;
    }
    await hooks.start(hooks.workspace);
    return;
  }
  if (!hooks.workspace || !hooks.foreignWorkspace) return;
  const gone = await hooks.stop(hooks.foreignWorkspace);
  if (!gone) return;
  await hooks.start(hooks.workspace);
}

/** The checkout script next to the extension folder, or undefined. */
export function checkoutScript(extensionPath: string, kind: "cli" | "mcp"): string | undefined {
  const script = resolve(extensionPath, "..", kind, "main.ts");
  return existsSync(script) ? script : undefined;
}

/** Command that can load a native Node module. The editor executable cannot. */
export function hostRuntime(input: { electron: boolean; execPath: string; nodeOnPath?: string }): string {
  if (!input.electron) return input.execPath;
  return input.nodeOnPath && input.nodeOnPath.length > 0 ? input.nodeOnPath : "node";
}

const pathCache = new Map<string, string | undefined>();

/** The first file on PATH for a command, when the host can see one. A miss is not cached, so a later install is found. */
export function commandOnPath(name: string): string | undefined {
  if (pathCache.has(name)) return pathCache.get(name);
  let found: string | undefined;
  try {
    const finder = process.platform === "win32" ? "where.exe" : "which";
    const out = execFileSync(finder, [name], { encoding: "utf8", windowsHide: true });
    found = out.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0);
  } catch {
    found = undefined;
  }
  if (found) pathCache.set(name, found);
  return found;
}

/** The first `node` binary on PATH, when the host can see one. */
export function nodeOnPath(): string | undefined {
  return commandOnPath("node");
}

/** The npm package that installs `cai` and `cai-mcp` (D52). */
export const ENGINE_PACKAGE = "@benvdbergh/cai";

/**
 * The installed engine package's script for `cai` or `cai-mcp`, found through the command on PATH.
 * The Studio runs it with node: Windows cannot spawn npm's `.cmd` shims without a shell.
 */
export function installedScript(kind: "cli" | "mcp", find: (name: string) => string | undefined = commandOnPath): string | undefined {
  const bin = find(kind === "cli" ? "cai" : "cai-mcp");
  if (!bin) return undefined;
  const file = kind === "cli" ? "cli.js" : "mcp.js";
  // Windows: the shims sit in the npm prefix, next to node_modules. Elsewhere the command links to the script.
  const candidates = [join(dirname(bin), "node_modules", ...ENGINE_PACKAGE.split("/"), "dist", file)];
  try {
    const real = realpathSync(bin);
    if (real.endsWith(".js")) candidates.unshift(real);
  } catch {
    // A broken link: fall back to the prefix layout.
  }
  return candidates.find((candidate) => existsSync(candidate));
}

function defaultRuntime(): string {
  const electron = process.versions.electron !== undefined;
  return hostRuntime({ electron, execPath: process.execPath, nodeOnPath: electron ? nodeOnPath() : undefined });
}

/** The serve command for this extension folder and workspace. */
export function serveLaunch(
  extensionPath: string,
  workspace: string,
  command = defaultRuntime(),
  installed: (kind: "cli" | "mcp") => string | undefined = installedScript,
): { command: string; args: string[] } {
  const script = checkoutScript(extensionPath, "cli") ?? installed("cli");
  if (script) return { command, args: [script, "serve", "--workspace", workspace] };
  return { command: "cai", args: ["serve", "--workspace", workspace] };
}

/** The MCP registration for this extension folder and workspace. */
export function mcpLaunch(
  extensionPath: string,
  workspace: string | undefined,
  command = defaultRuntime(),
  installed: (kind: "cli" | "mcp") => string | undefined = installedScript,
): { command: string; args: string[] } {
  const args = workspace ? ["--workspace", workspace] : [];
  const script = checkoutScript(extensionPath, "mcp") ?? installed("mcp");
  if (script) return { command, args: [script, ...args] };
  return { command: "cai-mcp", args };
}

/** The session file, including a record whose pid is already dead. */
export function readSessionRecord(workspace: string): SessionRecord | undefined {
  const file = join(workspace, ".state", "caid.json");
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<SessionRecord>;
    if (typeof raw.pid !== "number" || typeof raw.port !== "number" || typeof raw.token !== "string") return undefined;
    if (!Number.isInteger(raw.pid) || raw.pid <= 0) return undefined;
    if (raw.token.trim() === "" || /\s/.test(raw.token)) return undefined;
    if (!Number.isInteger(raw.port) || raw.port < 1 || raw.port > 65535) return undefined;
    return { pid: raw.pid, port: raw.port, token: raw.token, file };
  } catch {
    return undefined;
  }
}

/** Stop caid. Remove the session file only after the pid is gone. */
export async function stopManagedCaid(workspace: string, hooks: StopHooks = {}): Promise<StopResult> {
  const record = (hooks.readRecord ?? readSessionRecord)(workspace);
  if (!record) return "absent";
  const alive = hooks.alive ?? processAlive;
  const kill = hooks.kill ?? defaultKill;
  const exists = hooks.sessionExists ?? existsSync;
  const remove = hooks.removeSession ?? ((file: string) => rmSync(file, { force: true }));
  const graceMs = hooks.graceMs ?? STOP_GRACE_MS;
  const killWaitMs = hooks.killWaitMs ?? STOP_KILL_WAIT_MS;
  const dropIfDead = (): boolean => {
    if (alive(record.pid)) return false;
    if (exists(record.file)) remove(record.file);
    return true;
  };
  if (dropIfDead()) return "stopped";
  const clock = hooks.now ?? Date.now;
  const started = clock();
  await gracefulStop(record, hooks.platform ?? process.platform, kill, hooks.requestStop ?? defaultRequestStop);
  const remain = Math.max(0, graceMs - (clock() - started));
  if (await waitUntilDead(record.pid, remain, alive, hooks)) {
    dropIfDead();
    return "stopped";
  }
  try {
    kill(record.pid, "SIGKILL");
  } catch {
    // The process may already be gone.
  }
  if (await waitUntilDead(record.pid, killWaitMs, alive, hooks)) {
    dropIfDead();
    return "killed";
  }
  return "alive";
}

async function gracefulStop(
  record: SessionRecord,
  platform: NodeJS.Platform,
  kill: (pid: number, signal: NodeJS.Signals) => void,
  requestStop: (record: SessionRecord) => Promise<void>,
): Promise<void> {
  if (platform === "win32") {
    try {
      await requestStop(record);
    } catch {
      // The server may close the socket while caid.stop() runs.
    }
    return;
  }
  try {
    kill(record.pid, "SIGTERM");
  } catch {
    // The process may already be gone.
  }
}

async function waitUntilDead(pid: number, budgetMs: number, alive: (pid: number) => boolean, hooks: StopHooks): Promise<boolean> {
  if (!alive(pid)) return true;
  if (budgetMs <= 0) return false;
  const now = hooks.now ?? Date.now;
  const sleep = hooks.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const start = now();
  while (alive(pid)) {
    if (now() - start >= budgetMs) return false;
    await sleep(20);
  }
  return true;
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function defaultKill(pid: number, signal: NodeJS.Signals): void {
  process.kill(pid, signal);
}

async function defaultRequestStop(record: SessionRecord): Promise<void> {
  await fetch(`http://127.0.0.1:${record.port}${CONTROL_STOP_PATH}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${record.token}`,
      "cai-api-version": "1",
    },
    signal: AbortSignal.timeout(STOP_GRACE_MS),
  });
}
