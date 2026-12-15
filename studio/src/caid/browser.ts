/** One caid caller for Studio views. The extension host forwards the call when the bridge is installed. */
import { isCaidResult, type CaidMethod, type CaidResultMessage, type OpenNoteMessage, type OpenViewMessage, type ShowProblemsMessage } from "./protocol.ts";

export type { CaidMethod };

/** Preview fallback when no extension host is present. */
export const CAID_ORIGIN = "http://127.0.0.1:7421";

const BRIDGE_MS = 20_000;

export type CaidCall = (method: CaidMethod, path: string, body?: unknown) => Promise<unknown>;

export interface VsCodeApi {
  postMessage(message: unknown): void;
  /** The webview's saved state, kept while its page is unloaded. */
  getState?(): unknown;
  setState?(state: unknown): void;
}

export class CaidError extends Error {
  readonly status: number;
  /** The error body caid answered with, when there was one: `{error: {code, message, details?}}`. */
  readonly body?: unknown;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = "CaidError";
    this.status = status;
    if (body !== undefined) this.body = body;
  }
}

export class CaidTimeoutError extends Error {
  readonly elapsedMs?: number;

  constructor(message = "caid did not respond in time.", elapsedMs?: number) {
    super(message);
    this.name = "CaidTimeoutError";
    this.elapsedMs = elapsedMs;
  }
}

export class CaidUnreachableError extends Error {
  constructor(message = "caid is down") {
    super(message);
    this.name = "CaidUnreachableError";
  }
}

/** Only a verified unreachable error means caid is down. Timeouts, HTTP errors, and JS TypeErrors do not. */
export function isCaidDown(error: unknown): boolean {
  return error instanceof CaidUnreachableError;
}

export function errorText(error: unknown): string {
  return error instanceof Error && error.message !== "" ? error.message : "The call failed.";
}

function isTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const name = (error as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

interface Waiter {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

let api: VsCodeApi | undefined;
let listening = false;
let nextId = 1;
const pending = new Map<number, Waiter>();

/** Bind the webview to the extension host. Call this once, before a view loads. */
export function installCaidBridge(next: VsCodeApi): void {
  api = next;
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("message", onBridgeMessage);
}

/** Drop the bridge. Tests call this between cases. */
export function resetCaidBridge(): void {
  api = undefined;
  for (const waiter of pending.values()) waiter.reject(new CaidUnreachableError("caid is down"));
  pending.clear();
}

function postOpen(message: OpenNoteMessage | OpenViewMessage | ShowProblemsMessage): boolean {
  if (!api) return false;
  try {
    api.postMessage(message);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ask the extension host to open a file. The path is vault-relative, starts with `vault/`, or starts with `model/`.
 * The host refuses a file outside the vault root and the model root. False when no host is bound, as in the preview.
 */
export function openVaultNote(path: string): boolean {
  return postOpen({ type: "cai-open-note", path });
}

/** Ask the extension host to open the note that describes a node. */
export function openNodeNote(node: string): boolean {
  return postOpen({ type: "cai-open-note", node });
}

/** Ask the extension host to open another Studio view. The filter is a domain id or a viewpoint id. */
export function openStudioView(view: string, filter?: string): boolean {
  return postOpen(filter ? { type: "cai-open-view", view, filter } : { type: "cai-open-view", view });
}

/** Ask the extension host to focus the Problems panel for one Health check. */
export function showProblems(check: string): boolean {
  return postOpen({ type: "cai-show-problems", check });
}

export async function browserCall(method: CaidMethod, path: string, body?: unknown): Promise<unknown> {
  if (api) return bridgeCall(method, path, body);
  return directCall(method, path, body);
}

function bridgeCall(method: CaidMethod, path: string, body?: unknown): Promise<unknown> {
  const id = nextId++;
  const current = api;
  if (!current) return directCall(method, path, body);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(
        new CaidTimeoutError(
          `caid did not respond to ${method} ${path} within ${Math.round(BRIDGE_MS / 1000)}s.`,
          BRIDGE_MS,
        ),
      );
    }, BRIDGE_MS);
    pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    try {
      current.postMessage({ type: "cai-call", id, method, path, body });
    } catch {
      pending.delete(id);
      clearTimeout(timer);
      reject(new CaidUnreachableError("The extension host bridge is unavailable."));
    }
  });
}

function onBridgeMessage(event: MessageEvent): void {
  if (!isCaidResult(event.data)) return;
  const waiter = pending.get(event.data.id);
  if (!waiter) return;
  pending.delete(event.data.id);
  try {
    waiter.resolve(settle(event.data));
  } catch (error) {
    waiter.reject(error);
  }
}

function settle(message: CaidResultMessage): unknown {
  if (message.kind === "timeout") {
    throw new CaidTimeoutError(message.message ?? "caid did not respond in time.", message.elapsedMs);
  }
  if (message.kind === "unreachable" || message.kind === "no_session") {
    throw new CaidUnreachableError(message.message ?? "caid is down");
  }
  if (message.kind === "blocked_path" || message.kind === "host_error") {
    throw new CaidError(
      message.status,
      message.message ?? "The extension host could not complete the request.",
    );
  }
  if (message.kind === "http_error") {
    throw new CaidError(
      message.status,
      message.message ?? messageFromBody(message.body) ?? `caid answered ${message.status}.`,
      message.body,
    );
  }
  if (message.kind === "ok") {
    if (message.status >= 200 && message.status < 300) return message.body;
    throw new CaidError(message.status, messageFromBody(message.body) ?? `caid answered ${message.status}.`, message.body);
  }
  if (message.down) throw new CaidUnreachableError(message.message ?? "caid is down");
  if (message.status < 200 || message.status >= 300) {
    throw new CaidError(message.status, messageFromBody(message.body) ?? `caid answered ${message.status}.`, message.body);
  }
  return message.body;
}

interface DirectHost {
  __CAI_CAID__?: string;
  __CAI_TOKEN__?: string;
}

async function directCall(method: CaidMethod, path: string, body?: unknown): Promise<unknown> {
  const host = globalThis as DirectHost;
  const origin = host.__CAI_CAID__ && host.__CAI_CAID__ !== "" ? host.__CAI_CAID__ : CAID_ORIGIN;
  const headers: Record<string, string> = {
    accept: "application/json",
    "cai-api-version": "1",
  };
  if (host.__CAI_TOKEN__) headers.authorization = `Bearer ${host.__CAI_TOKEN__}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(`${origin}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new CaidTimeoutError(`caid did not respond to ${method} ${path} in time.`);
    }
    throw new CaidUnreachableError(error instanceof Error && error.message !== "" ? error.message : "caid is down");
  }
  const text = await response.text();
  let parsed: unknown = {};
  if (text !== "") {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      throw new CaidError(response.status, `caid answered ${response.status} with a body that is not JSON.`);
    }
  }
  if (!response.ok) throw new CaidError(response.status, messageFromBody(parsed) ?? `caid answered ${response.status}.`, parsed);
  return parsed;
}

function messageFromBody(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const error = (body as { error?: { message?: unknown } }).error;
  return typeof error?.message === "string" ? error.message : undefined;
}
