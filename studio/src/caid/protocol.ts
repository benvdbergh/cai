/** Messages between a Studio webview and the extension host. The webview does not read the session token. */

export type CaidMethod = "GET" | "POST" | "PUT";

export interface CaidCallMessage {
  type: "cai-call";
  id: number;
  method: CaidMethod;
  path: string;
  body?: unknown;
}

export interface CaidResultMessage {
  type: "cai-result";
  id: number;
  down: boolean;
  status: number;
  body: unknown;
}

export function isCaidCall(value: unknown): value is CaidCallMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<CaidCallMessage>;
  if (message.type !== "cai-call" || typeof message.id !== "number") return false;
  if (message.method !== "GET" && message.method !== "POST" && message.method !== "PUT") return false;
  return typeof message.path === "string";
}

export function isCaidResult(value: unknown): value is CaidResultMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Partial<CaidResultMessage>;
  return message.type === "cai-result" && typeof message.id === "number" && typeof message.down === "boolean";
}
