// The workspace the Studio shows when caid answers. This module does not start caid.
import { basename } from "node:path";
import type { LiveWorkspace } from "../views/workspace/fixture.ts";
import { readSession } from "./diagnostics.ts";
import { locateWorkspace, selectWorkspaceRoot } from "./lifecycle-core.ts";
import { listProcessCommands, workspaceFromServeCommand } from "./process-commands.ts";

const PROBE_MS = 1500;

export type { LiveWorkspace };

/** The caid the Studio calls. One reader supplies the path, the base URL, and the token. */
export interface ConnectedCaid {
  name: string;
  path: string;
  baseUrl: string;
  token: string;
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
  const open = locateOpenWorkspace(starts, activeFile);
  const seen = new Set<string>();
  if (open) {
    seen.add(open);
    const live = await sessionThatAnswers(open);
    if (live) return live;
  }
  const commands = await listProcessCommands();
  for (const command of commands) {
    const start = workspaceFromServeCommand(command);
    if (!start) continue;
    const root = locateWorkspace(start);
    if (!root || seen.has(root)) continue;
    seen.add(root);
    const live = await sessionThatAnswers(root);
    if (live) return live;
  }
  return undefined;
}

async function sessionThatAnswers(root: string): Promise<ConnectedCaid | undefined> {
  const session = readSession(root);
  if (!session) return undefined;
  const baseUrl = `http://127.0.0.1:${session.port}`;
  if (!(await caidAnswers(baseUrl, session.token))) return undefined;
  return { name: basename(root), path: root, baseUrl, token: session.token };
}

async function caidAnswers(baseUrl: string, token: string): Promise<boolean> {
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
    return response.status === 200;
  } catch {
    return false;
  }
}
