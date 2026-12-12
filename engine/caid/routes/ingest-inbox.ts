// caid handlers for inbox classification (FEAT-029): `ingest.items.list` (`GET /ingest/items`)
// and `ingest.items.paste` (`POST /ingest/items`).
import { isAbsolute, relative, resolve } from "node:path";
import { ApiError } from "../../api/index.ts";
import { VaultError } from "../../../connectors/vault/index.ts";
import { classifyNote, readClassifySettings, type ClassifySettings } from "../../ingest/classify/index.ts";
import { type ClassifyFile, InboxError, listInbox, pasteInbox } from "../../ingest/inbox/index.ts";
import { parseNote } from "../../ingest/parse.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import { vaultPrefix } from "../../ingest/plan/default-classify.ts";
import type { Handler, RequestContext } from "../dispatch.ts";

export interface InboxRouteContext {
  /** Absolute path of the vault root. Omit it to resolve the root on each call. */
  vaultRoot?: string;
  /** Reads `connectors.vault.root` when `vaultRoot` is omitted. */
  resolveVaultRoot?: () => string;
  /** Watched folders. When omitted, `workspace` is read, else `["TO BE SORTED"]`. */
  watchFolders?: readonly string[];
  /** A parsed `workspace.yaml`. Used only when `watchFolders` is omitted. */
  workspace?: unknown;
  /** Workspace folder. The classifier prefixes the vault path with it. */
  workspaceDir?: string;
  /** Loaded model. Required when `classify` is omitted. */
  model?: ModelLoadResult;
  /** Test double. The production route calls `classifyNote` when this is omitted. */
  classify?: ClassifyFile;
  now?: () => Date;
}

function vaultRootOf(c: InboxRouteContext): string {
  if (c.vaultRoot !== undefined && c.vaultRoot !== "") return c.vaultRoot;
  if (c.resolveVaultRoot) return c.resolveVaultRoot();
  throw new InboxError("The vault root is not set.");
}

function notePath(workspaceDir: string | undefined, vaultRoot: string, filePath: string): string {
  if (!workspaceDir) return filePath;
  const rel = relative(resolve(workspaceDir), resolve(vaultRoot)).replaceAll("\\", "/");
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return filePath;
  const prefix = rel.replace(/\/$/, "");
  return filePath === "" ? prefix : `${prefix}/${filePath}`;
}

function productionClassify(c: InboxRouteContext): ClassifyFile {
  if (!c.model) throw new Error("Inbox classification needs a model.");
  const model = c.model;
  let settings: Partial<ClassifySettings> | undefined;
  if (c.workspace !== undefined) settings = readClassifySettings(c.workspace);
  return (file) => {
    const parsed = parseNote(file.path, file.text);
    const text = parsed.sections.map((section) => section.text).filter((part) => part !== "").join("\n");
    const result = classifyNote(
      { path: notePath(c.workspaceDir, vaultRootOf(c), file.path), text, frontMatter: parsed.front_matter ?? {} },
      model,
      settings,
    );
    const domain = model.domains.find((item) => item.id === result.domain);
    return {
      domain: result.domain ?? "",
      type: result.type ?? "",
      folder: domain ? (vaultPrefix(domain.root) ?? "") : "",
      entity: result.targetId ?? "",
      confidence: result.confidence,
      evidence: result.evidence,
    };
  };
}

function source(c: InboxRouteContext, classify: ClassifyFile) {
  return { vaultRoot: vaultRootOf(c), watchFolders: c.watchFolders, workspace: c.workspace, classify };
}

async function run<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof InboxError) throw new ApiError("bad-param", e.message);
    if (e instanceof VaultError) throw new ApiError("vault-unreadable", e.message);
    throw e;
  }
}

/** Handlers keyed by FEAT-029 operation id. Spread them into the caid handler map to serve the routes. */
export function inboxHandlers(c: InboxRouteContext): Record<string, Handler> {
  const classify = c.classify ?? productionClassify(c);
  return {
    "ingest.items.list": () => run(async () => ({ items: await listInbox(source(c, classify)) })),
    "ingest.items.paste": (ctx: RequestContext) =>
      run(async () => {
        const text = ctx.body.text;
        if (typeof text !== "string") throw new ApiError("bad-param", "text must be a string.");
        return { items: await pasteInbox({ ...source(c, classify), text, now: c.now }) };
      }),
  };
}
