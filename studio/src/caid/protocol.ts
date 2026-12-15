/** Messages between a Studio webview and the extension host. The webview does not read the session token. */

export type CaidMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface CaidCallMessage {
  type: "cai-call";
  id: number;
  method: CaidMethod;
  path: string;
  body?: unknown;
}

export type CaidResultKind =
  | "ok"
  | "http_error"
  | "timeout"
  | "unreachable"
  | "no_session"
  | "blocked_path"
  | "host_error";

const RESULT_KINDS = new Set<string>([
  "ok",
  "http_error",
  "timeout",
  "unreachable",
  "no_session",
  "blocked_path",
  "host_error",
]);

export interface CaidResultMessage {
  type: "cai-result";
  id: number;
  kind?: CaidResultKind;
  down: boolean;
  status: number;
  body: unknown;
  message?: string;
  elapsedMs?: number;
}

/**
 * The webview asks the host to open a note in an editor: a vault path, or the note of a node id.
 * A vault path is vault-relative or starts with `vault/`.
 */
export type OpenNoteMessage = { type: "cai-open-note"; path: string } | { type: "cai-open-note"; node: string };

/**
 * The webview asks the host to open another Studio view.
 * The optional filter is a domain id for Domains and Completeness, and a viewpoint id for Viewpoints.
 */
export interface OpenViewMessage {
  type: "cai-open-view";
  view: string;
  filter?: string;
}

/** The webview asks the host to focus the Problems panel for one Health check. */
export interface ShowProblemsMessage {
  type: "cai-show-problems";
  check: string;
}

function filled(value: unknown): boolean {
  return typeof value === "string" && value !== "";
}

export function isOpenNote(value: unknown): value is OpenNoteMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as { type?: unknown; path?: unknown; node?: unknown };
  return message.type === "cai-open-note" && filled(message.path) !== filled(message.node);
}

export function isOpenView(value: unknown): value is OpenViewMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<OpenViewMessage>;
  return message.type === "cai-open-view" && filled(message.view) && (message.filter === undefined || filled(message.filter));
}

export function isShowProblems(value: unknown): value is ShowProblemsMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<ShowProblemsMessage>;
  return message.type === "cai-show-problems" && filled(message.check);
}

export function isCaidCall(value: unknown): value is CaidCallMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<CaidCallMessage>;
  if (message.type !== "cai-call" || typeof message.id !== "number") return false;
  if (message.method !== "GET" && message.method !== "POST" && message.method !== "PUT" && message.method !== "PATCH" && message.method !== "DELETE") return false;
  return typeof message.path === "string";
}

export function isCaidResult(value: unknown): value is CaidResultMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<CaidResultMessage>;
  if (message.type !== "cai-result" || typeof message.id !== "number" || typeof message.down !== "boolean") {
    return false;
  }
  return message.kind === undefined || (typeof message.kind === "string" && RESULT_KINDS.has(message.kind));
}
