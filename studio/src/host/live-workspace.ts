// The workspace the Studio shows when caid answers. This module does not start caid.
import { basename } from "node:path";
import { readSession } from "./diagnostics.ts";
import { locateWorkspace, selectWorkspaceRoot } from "./lifecycle-core.ts";
import { listProcessCommands, workspaceFromServeCommand } from "./process-commands.ts";

const PROBE_MS = 2_000;
const SESSION_CACHE_TTL_MS = 2_000;

export interface LiveWorkspace {
  name: string;
  path: string;
}

/** The caid the Studio calls. One reader supplies the path, the base URL, and the token. */
export interface ConnectedCaid {
  name: string;
  path: string;
  baseUrl: string;
  token: string;
}

type ProbeOutcome = "ok" | "timeout" | "unreachable";

interface SessionProbe {
  live: ConnectedCaid | undefined;
  timedOut: boolean;
}

const sessionCache = new Map<string, { value: ConnectedCaid | undefined; expiresAt: number }>();
const inFlightProbes = new Map<string, Promise<ConnectedCaid | undefined>>();
const clearListeners = new Set<() => void>();

/** Register a callback that runs whenever the live workspace cache is cleared. */
export function onLiveWorkspaceCacheClear(listener: () => void): () => void {
  clearListeners.add(listener);
  return () => {
    clearListeners.delete(listener);
  };
}

/** Clear cached session probes. Call after starting/stopping caid or in tests. */
export function clearLiveWorkspaceCache(): void {
  sessionCache.clear();
  inFlightProbes.clear();
  for (const listener of clearListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors during cache reset.
    }
  }
}

/** The workspace that contains the active file, or the first matching root. */
export function locateOpenWorkspace(starts: readonly string[], activeFile?: string): string | undefined {
  return selectWorkspaceRoot(starts, activeFile);
}

/** The open folder, or a running cai serve workspace, when GET /workspace returns 200. */
export async function connectedWorkspace(starts: readonly string[], activeFile?: string): Promise<LiveWorkspace | undefined> {
  const live = await connectedCaid(starts, activeFile);
  if (!live) return undefined;
  return { name: live.name, path: live.path };
}

/** Use the open folder when its session answers. Use a running cai serve when that session does not answer. */
export async function connectedCaid(starts: readonly string[], activeFile?: string): Promise<ConnectedCaid | undefined> {
  const key = `${starts.join("\0")}|${activeFile ?? ""}`;
  const hit = sessionCache.get(key);
  if (hit && Date.now() < hit.expiresAt) return hit.value;
  const existing = inFlightProbes.get(key);
  if (existing) return existing;

  const probe = probeConnectedCaid(starts, activeFile)
    .then((result) => {
      // Do not negative-cache transient probe timeouts as dead.
      if (result.live !== undefined || !result.timedOut) {
        sessionCache.set(key, { value: result.live, expiresAt: Date.now() + SESSION_CACHE_TTL_MS });
      }
      return result.live;
    })
    .finally(() => {
      if (inFlightProbes.get(key) === probe) inFlightProbes.delete(key);
    });
  inFlightProbes.set(key, probe);
  return probe;
}

async function probeConnectedCaid(starts: readonly string[], activeFile?: string): Promise<SessionProbe> {
  const open = locateOpenWorkspace(starts, activeFile);
  const seen = new Set<string>();
  let timedOut = false;
  if (open) {
    seen.add(open);
    const probe = await sessionThatAnswers(open);
    if (probe.live) return probe;
    if (probe.timedOut) timedOut = true;
  }
  const commands = await listProcessCommands();
  const candidates: string[] = [];
  for (const command of commands) {
    const start = workspaceFromServeCommand(command);
    if (!start) continue;
    const root = locateWorkspace(start);
    if (!root || seen.has(root)) continue;
    seen.add(root);
    candidates.push(root);
  }
  if (candidates.length === 0) return { live: undefined, timedOut };
  const results = await Promise.all(candidates.map(sessionThatAnswers));
  const found = results.find((entry) => entry.live !== undefined);
  if (found) return found;
  return { live: undefined, timedOut: timedOut || results.some((entry) => entry.timedOut) };
}

async function sessionThatAnswers(root: string): Promise<SessionProbe> {
  const session = readSession(root);
  if (!session) return { live: undefined, timedOut: false };
  const baseUrl = `http://127.0.0.1:${session.port}`;
  const outcome = await caidAnswers(baseUrl, session.token);
  if (outcome === "ok") {
    return { live: { name: basename(root), path: root, baseUrl, token: session.token }, timedOut: false };
  }
  return { live: undefined, timedOut: outcome === "timeout" };
}

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const name = (error as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

async function caidAnswers(baseUrl: string, token: string): Promise<ProbeOutcome> {
  try {
    const response = await fetch(`${baseUrl}/workspace`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${token}`,
        "cai-api-version": "1",
      },
      signal: AbortSignal.timeout(PROBE_MS),
    });
    await response.body?.cancel();
    return response.status === 200 ? "ok" : "unreachable";
  } catch (error) {
    return isTimeoutError(error) ? "timeout" : "unreachable";
  }
}
