// Per-folder enforcement (FEAT-030). See 01 · Ingest and 03 · Validation tiers.
// Coverage is the share of in-scope notes that are linked or ignored.
// A graduated folder reports an error for a new unlinked note.
// A warning does not block.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parse, stringify } from "yaml";
import { isSkipped, normalizeFolder, readVaultConfig } from "../../../connectors/vault/config.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { REQUIRED_KEYS } from "../ingest.ts";
import { parseNote } from "../parse.ts";

/** Default of `ingest.coverage_target` (01 · Settings). */
export const DEFAULT_COVERAGE_TARGET = 0.95;

/** Workspace file that stores graduated folders. Git ignores `.state/`. */
export const ENFORCED_FOLDERS_FILE = ".state/enforced-folders.json";

const FILE_VERSION = 1;

export class FolderEnforcementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FolderEnforcementError";
  }
}

export interface FolderCoverage {
  /** Vault-relative folder. An empty string is the vault root. */
  folder: string;
  /** In-scope notes. Hub notes are not in this count. */
  in_scope: number;
  /** In-scope notes with a current DESCRIBES edge to an entity. */
  linked: number;
  /** In-scope notes with `props.ignored` set to true. */
  ignored: number;
  /** In-scope notes that are not linked and not ignored. */
  unresolved: number;
  /** Resolved share. A folder with no in-scope notes has coverage 1. */
  coverage: number;
  /** True when coverage reaches `ingest.coverage_target`. */
  meets_target: boolean;
}

export interface GraduatedFolder {
  folder: string;
  /** UTC time of the first graduation. A later call does not change it. */
  graduated_at: string;
  /** Coverage at the first graduation. */
  coverage: number;
  /** In-scope note ids at the first graduation. A later call does not change them. */
  note_ids: string[];
}

export interface FolderFinding {
  folder: string;
  path: string;
  note_id: string;
  severity: "error" | "warning";
  code: "note.unlinked";
  message: string;
  /** True only for an error. A warning is never true. */
  blocks: boolean;
}

interface NoteRow {
  id: string;
  path: string;
  folder: string;
  noteKind: string | undefined;
  ignored: boolean;
  archived: boolean;
  skipped: boolean;
  linked: boolean;
}

interface Settings {
  target: number;
  excluded: string[];
}

function record(v: unknown): Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Parent folder of a vault path. An empty string is the vault root. */
export function folderOf(notePath: string): string {
  const norm = notePath.replaceAll("\\", "/");
  const slash = norm.lastIndexOf("/");
  return slash < 0 ? "" : normalizeFolder(norm.slice(0, slash));
}

function assertFolder(folder: string): string {
  if (folder.includes(":") || folder.startsWith("/") || folder.startsWith("\\")) {
    throw new FolderEnforcementError(`Folder ${JSON.stringify(folder)} must be a vault-relative path.`);
  }
  const norm = normalizeFolder(folder);
  if (norm.split("/").includes("..")) {
    throw new FolderEnforcementError(`Folder ${JSON.stringify(folder)} must stay inside the vault.`);
  }
  return norm;
}

/**
 * True when the resolved share reaches the target.
 * Compare the counts, so 19 of 20 meets 0.95.
 * A folder with no in-scope notes reaches every target.
 */
export function meetsCoverageTarget(resolved: number, inScope: number, target: number): boolean {
  if (inScope === 0) return true;
  return resolved + 1e-9 >= inScope * target;
}

function readSettings(workspaceDir: string): Settings {
  const file = join(resolve(workspaceDir), "workspace.yaml");
  if (!existsSync(file)) throw new FolderEnforcementError(`${file} does not exist.`);
  let doc: unknown;
  try {
    doc = parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new FolderEnforcementError(`workspace.yaml cannot be parsed: ${(e as Error).message}`);
  }
  const cfg = record(doc);
  const rawTarget = record(cfg.ingest).coverage_target;
  let target = DEFAULT_COVERAGE_TARGET;
  if (rawTarget !== undefined) {
    if (typeof rawTarget !== "number" || !Number.isFinite(rawTarget) || rawTarget < 0 || rawTarget > 1) {
      throw new FolderEnforcementError(
        `workspace.yaml: ingest.coverage_target must be a number from 0 to 1, not ${JSON.stringify(rawTarget)}.`,
      );
    }
    target = rawTarget;
  }
  const rawExcluded = cfg.excluded_folders ?? [];
  if (!Array.isArray(rawExcluded) || rawExcluded.some((f) => typeof f !== "string")) {
    throw new FolderEnforcementError("workspace.yaml: excluded_folders must be a list of folder paths relative to the vault root.");
  }
  const excluded: string[] = [];
  for (const f of rawExcluded) {
    const folder = normalizeFolder(f);
    if (folder === "" || folder.split("/").includes("..")) {
      throw new FolderEnforcementError(`workspace.yaml: excluded folder ${JSON.stringify(f)} must be a folder inside the vault.`);
    }
    excluded.push(folder);
  }
  return { target, excluded };
}

/** Read `ingest.coverage_target`. A missing key returns 0.95. */
export function readCoverageTarget(workspaceDir: string): number {
  return readSettings(workspaceDir).target;
}

export function enforcedFoldersPath(workspaceDir: string): string {
  return join(resolve(workspaceDir), ".state", "enforced-folders.json");
}

function propsOf(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string" && raw.length > 0) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return record(parsed);
    } catch {
      return {};
    }
  }
  return record(raw);
}

function inScope(note: NoteRow): boolean {
  return !note.archived && !note.skipped && note.noteKind !== "hub";
}

async function loadNotes(store: Store, workspaceDir: string): Promise<NoteRow[]> {
  const excluded = readSettings(workspaceDir).excluded;
  const rows = await store.graph.readQuery("MATCH (n:Node) WHERE n.kind = 'note' RETURN n.id AS id, n.status AS status, n.props AS props");
  const links = await store.graph.readQuery(
    "MATCH (a:Node)-[e:Edge]->(b:Node) WHERE a.kind = 'note' AND b.kind = 'entity' AND e.type = 'DESCRIBES' AND e.valid_to IS NULL RETURN a.id AS id",
  );
  const linked = new Set(links.map((row) => row.id).filter((id): id is string => typeof id === "string"));
  const notes: NoteRow[] = [];
  for (const row of rows) {
    if (typeof row.id !== "string") continue;
    const props = propsOf(row.props);
    if (typeof props.path !== "string" || props.path.length === 0) continue;
    const path = props.path.replaceAll("\\", "/");
    notes.push({
      id: row.id,
      path,
      folder: folderOf(path),
      noteKind: typeof props.note_kind === "string" ? props.note_kind : undefined,
      ignored: props.ignored === true,
      archived: row.status === "archived",
      skipped: isSkipped(path, excluded),
      linked: linked.has(row.id),
    });
  }
  return notes;
}

function coverageOf(folder: string, notes: NoteRow[], target: number): FolderCoverage {
  const scoped = notes.filter((n) => n.noteKind !== "hub");
  const linked = scoped.filter((n) => n.linked).length;
  const ignored = scoped.filter((n) => n.ignored).length;
  const unresolved = scoped.filter((n) => !n.linked && !n.ignored).length;
  const resolved = scoped.length - unresolved;
  return {
    folder,
    in_scope: scoped.length,
    linked,
    ignored,
    unresolved,
    coverage: scoped.length === 0 ? 1 : resolved / scoped.length,
    meets_target: meetsCoverageTarget(resolved, scoped.length, target),
  };
}

/** Coverage of every folder that has a note. A child folder is a separate row. */
export async function coverageByFolder(store: Store, workspaceDir: string): Promise<FolderCoverage[]> {
  const target = readCoverageTarget(workspaceDir);
  const notes = (await loadNotes(store, workspaceDir)).filter((n) => !n.archived && !n.skipped);
  const by = new Map<string, NoteRow[]>();
  for (const note of notes) {
    const list = by.get(note.folder) ?? [];
    list.push(note);
    by.set(note.folder, list);
  }
  return [...by.keys()].sort().map((folder) => coverageOf(folder, by.get(folder) ?? [], target));
}

/** Coverage of one folder. An unknown folder has no in-scope notes and coverage 1. */
export async function folderCoverage(store: Store, workspaceDir: string, folder: string): Promise<FolderCoverage> {
  const norm = assertFolder(folder);
  const target = readCoverageTarget(workspaceDir);
  const notes = (await loadNotes(store, workspaceDir)).filter((n) => n.folder === norm && !n.archived && !n.skipped);
  return coverageOf(norm, notes, target);
}

function parseEnforced(raw: unknown): GraduatedFolder[] {
  const doc = record(raw);
  if (doc.version !== FILE_VERSION || !Array.isArray(doc.folders)) {
    throw new FolderEnforcementError("enforced-folders.json must be version 1 with a folders list.");
  }
  const seen = new Set<string>();
  const folders: GraduatedFolder[] = [];
  for (const item of doc.folders) {
    const row = record(item);
    const noteIds = row.note_ids;
    if (
      typeof row.folder !== "string" ||
      typeof row.graduated_at !== "string" ||
      row.graduated_at.length === 0 ||
      typeof row.coverage !== "number" ||
      !Number.isFinite(row.coverage) ||
      row.coverage < 0 ||
      row.coverage > 1 ||
      !Array.isArray(noteIds) ||
      noteIds.some((id) => typeof id !== "string")
    ) {
      throw new FolderEnforcementError("enforced-folders.json has a folder record that is not usable.");
    }
    const folder = assertFolder(row.folder);
    if (seen.has(folder)) throw new FolderEnforcementError(`enforced-folders.json lists ${JSON.stringify(folder)} twice.`);
    seen.add(folder);
    folders.push({ folder, graduated_at: row.graduated_at, coverage: row.coverage, note_ids: noteIds as string[] });
  }
  return folders;
}

/** Graduated folders. A missing file means no folder is enforced. A bad file throws. */
export function readEnforcedFolders(workspaceDir: string): GraduatedFolder[] {
  const file = enforcedFoldersPath(workspaceDir);
  if (!existsSync(file)) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new FolderEnforcementError(`enforced-folders.json cannot be parsed: ${(e as Error).message}`);
  }
  return parseEnforced(raw);
}

function writeEnforced(workspaceDir: string, folders: GraduatedFolder[]): void {
  const file = enforcedFoldersPath(workspaceDir);
  mkdirSync(dirname(file), { recursive: true });
  const body = {
    version: FILE_VERSION,
    folders: folders
      .map((f) => ({ folder: f.folder, graduated_at: f.graduated_at, coverage: f.coverage, note_ids: [...new Set(f.note_ids)].sort() }))
      .sort((a, b) => (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : 0)),
  };
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
}

function outOfScopeFolder(folder: string, excluded: readonly string[]): boolean {
  if (folder === "") return false;
  return isSkipped(folder, excluded);
}

/**
 * Graduate one folder when its coverage reaches the target.
 * Do not write the file when the folder is below the target.
 * A second call keeps the first record.
 */
export async function graduateFolder(store: Store, workspaceDir: string, folder: string, now: () => string = () => new Date().toISOString()): Promise<GraduatedFolder> {
  const norm = assertFolder(folder);
  const existing = readEnforcedFolders(workspaceDir).find((f) => f.folder === norm);
  if (existing) {
    writeEnforcedFolderSetting(workspaceDir, readEnforcedFolders(workspaceDir).map((folder) => folder.folder));
    return existing;
  }
  const settings = readSettings(workspaceDir);
  if (outOfScopeFolder(norm, settings.excluded)) {
    throw new FolderEnforcementError(`Folder ${JSON.stringify(norm)} is out of scope. It cannot graduate.`);
  }
  const coverage = await folderCoverage(store, workspaceDir, norm);
  if (!coverage.meets_target) {
    throw new FolderEnforcementError(
      `Folder ${JSON.stringify(norm)} coverage is ${coverage.coverage}, below ingest.coverage_target ${settings.target}.`,
    );
  }
  const ids = (await loadNotes(store, workspaceDir)).filter((n) => n.folder === norm && inScope(n)).map((n) => n.id);
  const record: GraduatedFolder = {
    folder: norm,
    graduated_at: now(),
    coverage: coverage.coverage,
    note_ids: [...new Set(ids)].sort(),
  };
  const folders = [...readEnforcedFolders(workspaceDir), record];
  // Both gates change together: a failed workspace.yaml write puts the old JSON back.
  const setting = enforcedSettingText(workspaceDir, folders.map((folder) => folder.folder));
  const jsonFile = enforcedFoldersPath(workspaceDir);
  const previous = existsSync(jsonFile) ? readFileSync(jsonFile, "utf8") : undefined;
  writeEnforced(workspaceDir, folders);
  try {
    writeFileSync(setting.file, setting.text);
  } catch (e) {
    if (previous === undefined) rmSync(jsonFile, { force: true });
    else writeFileSync(jsonFile, previous);
    throw e;
  }
  return record;
}

/** Read `validation.enforced_folders`. A missing key means no folder is enforced. */
export function readEnforcedFolderSetting(workspaceDir: string): string[] {
  const file = join(resolve(workspaceDir), "workspace.yaml");
  if (!existsSync(file)) return [];
  let doc: unknown;
  try {
    doc = parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new FolderEnforcementError(`workspace.yaml cannot be parsed: ${(e as Error).message}`);
  }
  const raw = record(record(doc).validation).enforced_folders;
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.some((item) => typeof item !== "string")) {
    throw new FolderEnforcementError("workspace.yaml: validation.enforced_folders must be a list of folders.");
  }
  return raw.map((item) => normalizeFolder(item));
}

function writeEnforcedFolderSetting(workspaceDir: string, folders: readonly string[]): void {
  const { file, text } = enforcedSettingText(workspaceDir, folders);
  writeFileSync(file, text);
}

/** workspace.yaml with `validation.enforced_folders` set to `folders`. Nothing is written. */
function enforcedSettingText(workspaceDir: string, folders: readonly string[]): { file: string; text: string } {
  const file = join(resolve(workspaceDir), "workspace.yaml");
  if (!existsSync(file)) throw new FolderEnforcementError(`${file} does not exist.`);
  let doc: unknown;
  try {
    doc = parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new FolderEnforcementError(`workspace.yaml cannot be parsed: ${(e as Error).message}`);
  }
  const cfg = record(doc);
  const validation = record(cfg.validation);
  validation.enforced_folders = [...new Set(folders.map((folder) => normalizeFolder(folder)))].sort();
  cfg.validation = validation;
  return { file, text: stringify(cfg) };
}

export interface CommitGateFinding {
  path: string;
  message: string;
  blocks: boolean;
}

function walkNotes(dir: string, root: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) walkNotes(abs, root, out);
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(relative(root, abs).split(sep).join("/"));
  }
}

/**
 * Block Tier 1 errors and new unlinked notes in `validation.enforced_folders`.
 * A folder that is not in that setting is not blocked.
 */
export async function commitGateFindings(workspaceDir: string, model: ModelLoadResult, store?: Store): Promise<CommitGateFinding[]> {
  const enforced = new Set(readEnforcedFolderSetting(workspaceDir));
  if (enforced.size === 0) return [];
  const findings: CommitGateFinding[] = [];
  if (store) {
    for (const finding of await folderFindings(store, workspaceDir)) {
      if (!finding.blocks || !enforced.has(finding.folder)) continue;
      findings.push({ path: finding.path, message: finding.message, blocks: true });
    }
  }
  let vaultRoot: string;
  try {
    vaultRoot = readVaultConfig(workspaceDir).root;
  } catch {
    return findings;
  }
  const files: string[] = [];
  walkNotes(vaultRoot, vaultRoot, files);
  const seen = new Map<string, string>();
  for (const path of files) {
    const folder = folderOf(path);
    if (!enforced.has(folder)) continue;
    const parsed = parseNote(path, readFileSync(join(vaultRoot, ...path.split("/")), "utf8"));
    const fm = parsed.front_matter;
    if (fm?.note_kind === "hub") continue;
    const entityId = typeof fm?.entity_id === "string" ? fm.entity_id.trim() : "";
    if (entityId === "") {
      if (!store) findings.push({ path, message: `New unlinked note ${path} is in an enforced folder.`, blocks: true });
      continue;
    }
    const missing = REQUIRED_KEYS.filter((key) => fm?.[key] === undefined || fm?.[key] === null || fm?.[key] === "");
    if (missing.length > 0) findings.push({ path, message: `Missing required front matter: ${missing.join(", ")}.`, blocks: true });
    if (!model.types.some((type) => entityId.startsWith(`${type.prefix}-`))) {
      findings.push({ path, message: `entity_id ${entityId} has no prefix of a type in the model.`, blocks: true });
    }
    const prior = seen.get(entityId);
    if (prior) findings.push({ path, message: `entity_id ${entityId} is already defined by ${prior}.`, blocks: true });
    else seen.set(entityId, path);
    if (store) {
      const node = await store.graph.getNode(entityId);
      if (!node || node.kind !== "entity") findings.push({ path, message: `entity_id ${entityId} does not name an entity.`, blocks: true });
    }
  }
  return findings;
}

function shownFolder(folder: string): string {
  return folder === "" ? "(vault root)" : folder;
}

/**
 * Findings for unresolved in-scope notes.
 * A graduated folder reports an error for a new unlinked note.
 * A warning does not block. This function does not refuse a graph write.
 */
export async function folderFindings(store: Store, workspaceDir: string): Promise<FolderFinding[]> {
  const enforced = new Map(readEnforcedFolders(workspaceDir).map((f) => [f.folder, f]));
  const notes = await loadNotes(store, workspaceDir);
  const findings: FolderFinding[] = [];
  for (const note of notes) {
    if (!inScope(note) || note.linked || note.ignored) continue;
    const record = enforced.get(note.folder);
    const isNew = record !== undefined && !record.note_ids.includes(note.id);
    const severity: FolderFinding["severity"] = isNew ? "error" : "warning";
    findings.push({
      folder: note.folder,
      path: note.path,
      note_id: note.id,
      severity,
      code: "note.unlinked",
      blocks: severity === "error",
      message: isNew
        ? `New unlinked note ${note.path} is in enforced folder ${shownFolder(note.folder)}.`
        : `Unlinked note ${note.path} is a warning. A warning does not block.`,
    });
  }
  return findings.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** What graduating or un-graduating `folder` would change in `validation.enforced_folders`. Nothing is written. */
export async function graduationPreview(
  store: Store,
  workspaceDir: string,
  folder: string,
  undo = false,
): Promise<{ folder: string; before: string[]; after: string[]; coverage: number | null }> {
  const norm = assertFolder(folder);
  const before = readEnforcedFolderSetting(workspaceDir).sort();
  if (undo) return { folder: norm, before, after: before.filter((f) => f !== norm), coverage: null };
  const settings = readSettings(workspaceDir);
  if (outOfScopeFolder(norm, settings.excluded)) throw new FolderEnforcementError(`Folder ${JSON.stringify(norm)} is out of scope. It cannot graduate.`);
  const coverage = await folderCoverage(store, workspaceDir, norm);
  if (!coverage.meets_target && !before.includes(norm)) {
    throw new FolderEnforcementError(`Folder ${JSON.stringify(norm)} coverage is ${coverage.coverage}, below ingest.coverage_target ${settings.target}.`);
  }
  return { folder: norm, before, after: [...new Set([...before, norm])].sort(), coverage: coverage.coverage };
}

/** Undo a graduation (01 · Show the change before writing it): drop the folder from the setting and the state file. */
export function ungraduateFolder(workspaceDir: string, folder: string): { folder: string; removed: boolean } {
  const norm = assertFolder(folder);
  const records = readEnforcedFolders(workspaceDir);
  const setting = readEnforcedFolderSetting(workspaceDir);
  const removed = records.some((r) => r.folder === norm) || setting.includes(norm);
  if (!removed) return { folder: norm, removed };
  const jsonFile = enforcedFoldersPath(workspaceDir);
  const previous = existsSync(jsonFile) ? readFileSync(jsonFile, "utf8") : undefined;
  writeEnforced(workspaceDir, records.filter((r) => r.folder !== norm));
  try {
    writeEnforcedFolderSetting(workspaceDir, setting.filter((f) => f !== norm));
  } catch (e) {
    if (previous === undefined) rmSync(jsonFile, { force: true });
    else writeFileSync(jsonFile, previous);
    throw e;
  }
  return { folder: norm, removed };
}
