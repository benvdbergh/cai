// Inventory every in-scope note (FEAT-023; 01 · Cold start, step 1).
// Excluded folders and dot folders are skipped (FEAT-007). The scan does not write.
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isSkipped, readVaultConfig, type VaultConfig } from "../../../connectors/vault/index.ts";
import { REQUIRED_KEYS } from "../ingest.ts";
import { isTextFile, parseNote, stringList } from "../parse.ts";
import { LEGACY_KEYS, type ScanNote, type ScanReport } from "./types.ts";
import { posixRelative, trimFolder } from "../../paths.ts";

export interface ScanOptions {
  /** Vault folder. The folder includes its subfolders. Omit it for the whole vault. */
  folder?: string;
  /** Vault paths of single notes. When given, only these notes are scanned. */
  paths?: string[];
}

function folderOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

function fileTitle(path: string): string {
  const name = path.split("/").pop() ?? path;
  const bare = name.replace(/\.[^.]+$/, "");
  return bare || name;
}

function blank(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function missingKeys(fm: Record<string, unknown> | null): string[] {
  return REQUIRED_KEYS.filter((key) => fm === null || blank(fm[key]));
}

function legacyAliases(fm: Record<string, unknown> | null): string[] {
  if (!fm) return [];
  return LEGACY_KEYS.filter((key) => Object.prototype.hasOwnProperty.call(fm, key));
}

function templateTags(fm: Record<string, unknown> | null): string[] {
  if (!fm) return [];
  const tags = stringList(fm.tags);
  if (typeof fm.template === "string" && fm.template.trim() !== "") tags.push(fm.template.trim());
  for (const key of Object.keys(fm)) {
    if (key.startsWith("template/") || key.startsWith("template.")) tags.push(key);
  }
  return tags;
}

function entityId(fm: Record<string, unknown> | null): string | null {
  if (!fm || typeof fm.entity_id !== "string") return null;
  const id = fm.entity_id.trim();
  return id === "" ? null : id;
}

function selected(path: string, folder: string | undefined): boolean {
  if (!folder) return true;
  return path === folder || path.startsWith(`${folder}/`);
}

async function walk(dir: string, vaultRoot: string, excluded: readonly string[], out: string[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const abs = join(dir, entry.name);
    const rel = posixRelative(vaultRoot, abs);
    if (isSkipped(rel, excluded)) continue;
    if (entry.isDirectory()) {
      await walk(abs, vaultRoot, excluded, out);
      continue;
    }
    if (entry.isFile()) out.push(rel);
  }
}

function emptyNote(path: string, error: string): ScanNote {
  return {
    path,
    folder: folderOf(path),
    parseable: false,
    has_front_matter: false,
    missing_keys: [...REQUIRED_KEYS],
    legacy_aliases: [],
    entity_id: null,
    template_tags: [],
    title: fileTitle(path),
    front_matter: null,
    front_matter_error: error,
  };
}

async function readNote(vault: VaultConfig, path: string): Promise<ScanNote> {
  const abs = join(vault.root, ...path.split("/"));
  let content: string;
  try {
    content = await readFile(abs, "utf8");
  } catch (e) {
    return emptyNote(path, `The file cannot be read: ${(e as Error).message}`);
  }
  const parsed = parseNote(path, content);
  const fm = parsed.front_matter;
  const note: ScanNote = {
    path,
    folder: folderOf(path),
    parseable: parsed.front_matter_error === undefined,
    has_front_matter: fm !== null,
    missing_keys: missingKeys(fm),
    legacy_aliases: legacyAliases(fm),
    entity_id: entityId(fm),
    template_tags: templateTags(fm),
    title: parsed.title,
    front_matter: fm,
  };
  if (parsed.summary) note.summary = parsed.summary;
  if (parsed.front_matter_error) note.front_matter_error = parsed.front_matter_error;
  return note;
}

/** List every in-scope note. The scan does not write files and does not move the vault cursor. */
export async function scanVault(workspaceDir: string, options: ScanOptions = {}): Promise<ScanReport> {
  const folder = options.folder === undefined ? undefined : trimFolder(options.folder);
  if (folder?.split("/").includes("..")) throw new Error("folder must stay inside the vault.");
  const only = options.paths === undefined ? undefined : new Set(options.paths.map((p) => trimFolder(p)));
  if (only && [...only].some((p) => p.split("/").includes(".."))) throw new Error("paths must stay inside the vault.");
  const vault = readVaultConfig(resolve(workspaceDir));
  const paths: string[] = [];
  await walk(vault.root, vault.root, vault.excluded, paths);
  paths.sort();
  const notes: ScanNote[] = [];
  const needs_text: string[] = [];
  for (const path of paths) {
    if (!selected(path, folder) || (only && !only.has(path))) continue;
    if (!isTextFile(path)) {
      needs_text.push(path);
      continue;
    }
    notes.push(await readNote(vault, path));
  }
  return { notes, needs_text };
}
