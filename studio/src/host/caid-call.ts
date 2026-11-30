// The extension host calls caid. The webview does not read the session token.
import type { ConnectedCaid } from "./live-workspace.ts";
import type { CaidMethod } from "../caid/protocol.ts";

const CALL_MS = 15_000;

export interface CaidForward {
  down: boolean;
  status: number;
  body: unknown;
}

/** Forward one view call to the connected caid. A refused path counts as down. */
export async function forwardCaidCall(
  session: ConnectedCaid | undefined,
  method: CaidMethod,
  path: string,
  body: unknown,
): Promise<CaidForward> {
  if (!session || !safePath(path)) return { down: true, status: 0, body: {} };
  try {
    const response = await fetch(`${session.baseUrl}${path}`, {
      method,
      headers: {
        accept: "application/json",
        authorization: `Bearer ${session.token}`,
        "cai-api-version": "1",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(CALL_MS),
    });
    const text = await response.text();
    let parsed: unknown = {};
    if (text !== "") {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = {};
      }
    }
    return { down: false, status: response.status, body: parsed };
  } catch {
    return { down: true, status: 0, body: {} };
  }
}

/** A view may not reach `/control/*`. Only the host stops caid (FEAT-048). */
function safePath(path: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  for (const text of [path, decoded]) {
    if (!text.startsWith("/") || text.startsWith("//")) return false;
    if (text.includes("://") || text.includes("\\") || text.includes("..")) return false;
    if (/^\/control(?:[/?#]|$)/i.test(text)) return false;
  }
  return true;
}
