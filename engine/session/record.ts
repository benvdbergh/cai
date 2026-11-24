// Session recorder (FEAT-028). One JSON line per hook event under .state/sessions/.
// The line stores workspace-relative paths and graph call names. It stores no note text.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** One hook event. `paths` are workspace-relative. `graph_calls` are tool names. */
export interface SessionEvent {
  at: string;
  paths: string[];
  graph_calls: string[];
}

const MAX_PATH = 1024;
const GRAPH_CALL_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const CONTROL = /[\u0000-\u001F\u007F]/;

/** A refused path, graph call, or empty event. The message is the code, never the value. */
export class SessionRecordError extends Error {
  readonly code: "path" | "graph-call" | "empty";
  constructor(code: "path" | "graph-call" | "empty") {
    super(code);
    this.name = "SessionRecordError";
    this.code = code;
  }
}

/** Absolute path of the append-only touch log for `workspace`. */
export function sessionLogPath(workspace: string): string {
  return join(resolve(workspace), ".state", "sessions", "touches.jsonl");
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

/** Workspace-relative path with `/` separators, or a refusal when the value is not a path. */
function normalizeTouchPath(workspace: string, input: string): string {
  const trimmed = input.trim();
  if (trimmed === "" || trimmed.length > MAX_PATH || CONTROL.test(trimmed)) throw new SessionRecordError("path");
  const root = resolve(workspace);
  const rel = relative(root, resolve(root, trimmed));
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) throw new SessionRecordError("path");
  const posix = rel.split(sep).join("/");
  if (posix.split("/").includes("..")) throw new SessionRecordError("path");
  return posix;
}

function normalizeGraphCall(input: string): string {
  const name = input.trim();
  if (!GRAPH_CALL_NAME.test(name)) throw new SessionRecordError("graph-call");
  return name;
}

/** Append one event. Do not pass note text. This function does not read note files. */
export function recordSessionEvent(workspace: string, rawPaths: readonly string[], rawCalls: readonly string[]): SessionEvent {
  const paths = unique(rawPaths.map((p) => normalizeTouchPath(workspace, p)));
  const graphCalls = unique(rawCalls.map((c) => normalizeGraphCall(c)));
  if (paths.length === 0 && graphCalls.length === 0) throw new SessionRecordError("empty");
  const event: SessionEvent = { at: new Date().toISOString(), paths, graph_calls: graphCalls };
  const file = sessionLogPath(workspace);
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(event)}\n`, "utf8");
  return event;
}

function safeStoredPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (value === "" || value.length > MAX_PATH || CONTROL.test(value)) return undefined;
  if (value.startsWith("/") || value.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(value)) return undefined;
  if (value.split("/").includes("..")) return undefined;
  return value;
}

function pathsFrom(value: unknown): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return [];
  const paths = (value as { paths?: unknown }).paths;
  if (!Array.isArray(paths)) return [];
  const out: string[] = [];
  for (const item of paths) {
    const path = safeStoredPath(item);
    if (path !== undefined) out.push(path);
  }
  return out;
}

/**
 * Paths touched in this workspace, newest first. Each path appears once.
 * Reads the touch log only. A later ingest worker calls this.
 */
export function listSessionTouches(workspace: string): string[] {
  const file = sessionLogPath(workspace);
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  const seen = new Set<string>();
  const paths: string[] = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]?.trim() ?? "";
    if (line === "") continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    for (const path of pathsFrom(parsed)) {
      if (seen.has(path)) continue;
      seen.add(path);
      paths.push(path);
    }
  }
  return paths;
}
