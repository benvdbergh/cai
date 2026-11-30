/** One caid caller for Studio views. The extension host forwards the call when the bridge is installed. */
import { isCaidResult, type CaidMethod, type CaidResultMessage, type OpenNoteMessage, type OpenViewMessage, type ShowProblemsMessage } from "./protocol.ts";

export type { CaidMethod };

/** Preview fallback when no extension host is present. */
export const CAID_ORIGIN = "http://127.0.0.1:7421";

const BRIDGE_MS = 20_000;

export type CaidCall = (method: CaidMethod, path: string, body?: unknown) => Promise<unknown>;

export interface VsCodeApi {
  postMessage(message: unknown): void;
}

export class CaidError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "CaidError";
    this.status = status;
  }
}

/** A network failure means caid is down. An HTTP error means caid answered. */
export function isCaidDown(error: unknown): boolean {
  return error instanceof TypeError;
}

export function errorText(error: unknown): string {
  return error instanceof Error && error.message !== "" ? error.message : "The call failed.";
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
  for (const waiter of pending.values()) waiter.reject(new TypeError("caid is down"));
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
      reject(new TypeError("caid is down"));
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
    } catch (error) {
      pending.delete(id);
      clearTimeout(timer);
      reject(error instanceof TypeError ? error : new TypeError("caid is down"));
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
  if (message.down) throw new TypeError("caid is down");
  if (message.status < 200 || message.status >= 300) {
    throw new CaidError(message.status, messageFromBody(message.body) ?? `caid answered ${message.status}.`);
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
  const response = await fetch(`${origin}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: unknown = {};
  if (text !== "") {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      throw new CaidError(response.status, `caid answered ${response.status} with a body that is not JSON.`);
    }
  }
  if (!response.ok) throw new CaidError(response.status, messageFromBody(parsed) ?? `caid answered ${response.status}.`);
  return parsed;
}

function messageFromBody(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const error = (body as { error?: { message?: unknown } }).error;
  return typeof error?.message === "string" ? error.message : undefined;
}
