// Inbox classification (FEAT-029; 01 · Everyday sorting, 01 · Items, batches and undo).
// A text file in a watched folder is one item. Items are derived. This module does not move files.
import { randomBytes } from "node:crypto";
import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { normalizeFolder } from "../../../connectors/vault/config.ts";
import { isTextFile } from "../parse.ts";
import { EngineError } from "../../errors.ts";

/** `folders.inbox` / `ingest.watch_folders` when the caller sets neither (01 · Settings). */
export const DEFAULT_WATCH_FOLDERS = ["TO BE SORTED"];

export class InboxError extends EngineError<"bad-param"> {
  constructor(message: string) {
    super("bad-param", message, "bad-param");
    this.name = "InboxError";
  }
}

/** One proposal from the injected classify function. */
export interface Classification {
  domain: string;
  type: string;
  folder: string;
  entity: string;
  confidence: number;
  evidence: string[];
}

/** The file the classify function sees. `path` is relative to the vault root. */
export interface InboxFile {
  path: string;
  text: string;
}

export type ClassifyFile = (file: InboxFile) => Classification | Promise<Classification>;

/** One inbox item. Fields other than `path` come from the classifier result. */
export interface InboxItem {
  path: string;
  domain: string;
  type: string;
  folder: string;
  entity: string;
  confidence: number;
  evidence: string[];
}

export interface InboxRequest {
  /** Absolute path of the vault root. */
  vaultRoot: string;
  /** Watched folders relative to the vault root. When omitted, `workspace` is read, else the default. */
  watchFolders?: readonly string[];
  /** A parsed `workspace.yaml`. Used only when `watchFolders` is omitted. */
  workspace?: unknown;
  classify: ClassifyFile;
}

function record(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function cleanFolder(raw: string, setting: string): string {
  const folder = normalizeFolder(raw);
  if (folder === "" || folder.split("/").includes("..")) {
    throw new InboxError(`${setting} must name a folder inside the vault, not ${JSON.stringify(raw)}.`);
  }
  return folder;
}

function folderList(raw: unknown, setting: string): string[] {
  if (typeof raw === "string") return [cleanFolder(raw, setting)];
  if (!Array.isArray(raw) || raw.some((f) => typeof f !== "string")) {
    throw new InboxError(`${setting} must be a folder path or a list of folder paths.`);
  }
  return (raw as string[]).map((f) => cleanFolder(f, setting));
}

/** Read `folders.inbox`, else `ingest.watch_folders`. A missing key uses the default list. */
export function watchFoldersFrom(workspace: unknown): string[] {
  const cfg = record(workspace);
  const inbox = record(cfg.folders).inbox;
  if (inbox !== undefined) return folderList(inbox, "folders.inbox");
  const watched = record(cfg.ingest).watch_folders;
  if (watched !== undefined) return folderList(watched, "ingest.watch_folders");
  return [...DEFAULT_WATCH_FOLDERS];
}

/** The folder argument wins. Else read a parsed workspace document. Else use the default. */
export function resolveWatchFolders(input: Pick<InboxRequest, "watchFolders" | "workspace">): string[] {
  if (input.watchFolders !== undefined) return folderList([...input.watchFolders], "watchFolders");
  if (input.workspace !== undefined) return watchFoldersFrom(input.workspace);
  return [...DEFAULT_WATCH_FOLDERS];
}

/** Refuse a watched folder when it, or a folder along its path, is a symbolic link or a junction (FEAT-029 behaviour 9). */
async function checkRealFolder(vaultRoot: string, folder: string): Promise<void> {
  let abs = vaultRoot;
  for (const part of folder.split("/")) {
    abs = join(abs, part);
    let info;
    try {
      info = await lstat(abs);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return;
      throw e;
    }
    if (info.isSymbolicLink()) throw new InboxError(`The watched folder ${folder} is a link or a junction, or is inside one. Use a real folder in the vault.`);
  }
}

async function textFiles(vaultRoot: string, folder: string): Promise<string[]> {
  const abs = join(vaultRoot, ...folder.split("/"));
  let entries;
  try {
    entries = await readdir(abs, { withFileTypes: true });
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return [];
    throw e;
  }
  const out: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const rel = `${folder}/${entry.name}`;
    if (entry.isDirectory()) out.push(...(await textFiles(vaultRoot, rel)));
    else if (entry.isFile() && isTextFile(entry.name)) out.push(rel);
  }
  return out;
}

function itemFrom(path: string, result: Classification): InboxItem {
  const evidence = Array.isArray(result.evidence) ? result.evidence.filter((e): e is string => typeof e === "string") : [];
  return {
    path,
    domain: result.domain,
    type: result.type,
    folder: result.folder,
    entity: result.entity,
    confidence: result.confidence,
    evidence,
  };
}

/** List inbox items. Read each watched text file. Do not move a file. */
export async function listInbox(request: InboxRequest): Promise<InboxItem[]> {
  const folders = resolveWatchFolders(request);
  for (const folder of folders) await checkRealFolder(request.vaultRoot, folder);
  const paths = [...new Set((await Promise.all(folders.map((folder) => textFiles(request.vaultRoot, folder)))).flat())].sort();
  const items: InboxItem[] = [];
  for (const path of paths) {
    const text = await readFile(join(request.vaultRoot, ...path.split("/")), "utf8");
    items.push(itemFrom(path, await request.classify({ path, text })));
  }
  items.sort((a, b) => b.confidence - a.confidence || a.path.localeCompare(b.path));
  return items;
}

export interface PasteRequest extends InboxRequest {
  text: string;
  now?: () => Date;
}

function pasteName(now: Date): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return `paste-${stamp}-${randomBytes(4).toString("hex")}.md`;
}

/** Write pasted text as a new markdown file in the first watched folder, then list the inbox. */
export async function pasteInbox(request: PasteRequest): Promise<InboxItem[]> {
  if (request.text.trim() === "") throw new InboxError("Pasted text is empty.");
  const folder = resolveWatchFolders(request)[0];
  if (folder === undefined) throw new InboxError("No watched folder is set.");
  await checkRealFolder(request.vaultRoot, folder);
  const path = `${folder}/${pasteName(request.now?.() ?? new Date())}`;
  const abs = join(request.vaultRoot, ...path.split("/"));
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, request.text, "utf8");
  return listInbox(request);
}
