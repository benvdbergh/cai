// caid handlers for inbox classification (FEAT-029): `ingest.items.list` (`GET /ingest/items`)
// and `ingest.items.paste` (`POST /ingest/items`). The service map does not include them yet.
import { ApiError } from "../api/index.ts";
import { type ClassifyFile, InboxError, listInbox, pasteInbox } from "../ingest/inbox/index.ts";
import type { Handler, RequestContext } from "./service.ts";

export interface InboxRouteContext {
  /** Absolute path of the vault root. */
  vaultRoot: string;
  /** Watched folders. When omitted, `workspace` is read, else `["TO BE SORTED"]`. */
  watchFolders?: readonly string[];
  /** A parsed `workspace.yaml`. Used only when `watchFolders` is omitted. */
  workspace?: unknown;
  classify: ClassifyFile;
  now?: () => Date;
}

function source(c: InboxRouteContext) {
  return { vaultRoot: c.vaultRoot, watchFolders: c.watchFolders, workspace: c.workspace, classify: c.classify };
}

async function run<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof InboxError) throw new ApiError("bad-param", e.message);
    throw e;
  }
}

/** Handlers keyed by FEAT-029 operation id. Spread them into the caid handler map to serve the routes. */
export function inboxHandlers(c: InboxRouteContext): Record<string, Handler> {
  return {
    "ingest.items.list": () => run(async () => ({ items: await listInbox(source(c)) })),
    "ingest.items.paste": (ctx: RequestContext) =>
      run(async () => {
        const text = ctx.body.text;
        if (typeof text !== "string") throw new ApiError("bad-param", "text must be a string.");
        return { items: await pasteInbox({ ...source(c), text, now: c.now }) };
      }),
  };
}
