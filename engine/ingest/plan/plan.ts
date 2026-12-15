// Dry-run plan for cold start (FEAT-023; 01 · Cold start, step 2).
// The plan proposes a domain, type, placement, front matter and links. It does not write.
import { join, resolve } from "node:path";
import type { VaultConfig } from "../../../connectors/vault/index.ts";
import { readVaultConfig } from "../../../connectors/vault/index.ts";
import { mintId } from "../../graph/ids.ts";
import type { Domain, EntityType, ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { typeForId } from "../ingest.ts";
import { isVaultOnly, stringList, VAULT_ONLY_TAG } from "../parse.ts";
import { defaultClassify } from "./default-classify.ts";
import { domainRootOnDisk, isUnder, relativeInside, trimFolder, vaultPrefix } from "../../paths.ts";
import { scanVault, type ScanOptions } from "./scan.ts";
import {
  LEGACY_KEYS,
  type ClassifyFn,
  type ClassifyNote,
  type DomainClassification,
  type FolderCounts,
  type FrontMatterChange,
  type LinkProposal,
  type PlanNote,
  type PlanReport,
  type ScanNote,
  type Scored,
} from "./types.ts";

export interface PlanOptions extends ScanOptions {
  /** Domain classifier. The default matches the note path to a domain root. */
  classify?: ClassifyFn;
  /** When set, a note with `props.ignored` is not planned and not listed for review. */
  store?: Store;
}

const KEY_ORDER = ["title", "note_kind", "status", "summary", "entity_id"] as const;

const noneType = (): Scored<string | null> => ({ value: null, confidence: 0, method: "none", evidence: [] });

function blank(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function domainScore(classification: DomainClassification): Scored<string | null> {
  return {
    value: classification.domain,
    confidence: classification.confidence,
    method: classification.method,
    evidence: classification.evidence,
  };
}

function stay(path: string): Scored<string> {
  return { value: path, confidence: 0, method: "path", evidence: [path] };
}

function withDiff(current: Record<string, unknown> | null, wanted: Record<string, unknown>, write: boolean): { front_matter: Record<string, unknown>; diff: FrontMatterChange[] } {
  const front_matter: Record<string, unknown> = { ...(current ?? {}) };
  if (!write) return { front_matter, diff: [] };
  const diff: FrontMatterChange[] = [];
  for (const key of KEY_ORDER) {
    if (!Object.prototype.hasOwnProperty.call(wanted, key)) continue;
    const value = wanted[key];
    if (blank(value)) continue;
    if (blank(front_matter[key])) {
      front_matter[key] = value;
      diff.push({ op: "add", key, to: value });
    }
  }
  for (const key of LEGACY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(front_matter, key)) {
      const from = front_matter[key];
      delete front_matter[key];
      diff.push({ op: "remove", key, from });
    }
  }
  return { front_matter, diff };
}

function isHub(note: ScanNote): boolean {
  const name = note.path.split("/").pop() ?? note.path;
  if (name.startsWith("_")) return true;
  return note.front_matter?.note_kind === "hub";
}

function wantedMatter(kind: "hub" | "note", note: ScanNote, entityId: string | null): Record<string, unknown> {
  const summary = note.summary && note.summary.trim() !== "" ? note.summary : note.title;
  const wanted: Record<string, unknown> = {
    title: note.title,
    note_kind: kind === "hub" ? "hub" : "note",
    status: "active",
    summary,
  };
  if (kind === "note" && entityId) wanted.entity_id = entityId;
  return wanted;
}

function locate(note: ScanNote, vault: VaultConfig): ClassifyNote {
  return {
    path: note.path,
    folder: note.folder,
    title: note.title,
    ...(note.summary ? { summary: note.summary } : {}),
    front_matter: note.front_matter,
    template_tags: note.template_tags,
    entity_id: note.entity_id,
    absolutePath: join(vault.root, ...note.path.split("/")),
    vaultRoot: vault.root,
    workspace: vault.workspace,
  };
}

interface TypeChoice {
  type: EntityType | null;
  method: string;
  confidence: number;
  evidence: string[];
  ambiguous: boolean;
  reason?: string;
}

function chooseType(model: ModelLoadResult, domainId: string, path: string, classification: DomainClassification): TypeChoice {
  const types = model.types.filter((type) => type.domain === domainId);
  if (types.length === 0) {
    return { type: null, method: "none", confidence: classification.confidence, evidence: classification.evidence, ambiguous: true, reason: "The domain has no type." };
  }
  if (types.length === 1) {
    const type = types[0]!;
    return { type, method: "only-type", confidence: classification.confidence, evidence: [`type:${type.name}`], ambiguous: false };
  }
  const domain = model.domains.find((item) => item.id === domainId);
  const root = domain ? vaultPrefix(domain.root) : null;
  const relativePath = root !== null && (path === root || path.startsWith(`${root}/`)) ? path.slice(root.length).replace(/^\//, "") : path;
  const folder = relativePath.includes("/") ? relativePath.slice(0, relativePath.lastIndexOf("/")) : "";
  const matches = types.filter((type) => {
    if (!type.placement) return false;
    const place = trimFolder(type.placement);
    return folder === place || folder.startsWith(`${place}/`) || relativePath.startsWith(`${place}/`);
  });
  if (matches.length === 1) {
    const type = matches[0]!;
    return { type, method: "placement", confidence: classification.confidence, evidence: [`placement:${type.placement}`], ambiguous: false };
  }
  return { type: null, method: "none", confidence: classification.confidence, evidence: types.map((type) => type.name), ambiguous: true, reason: "The domain has more than one type." };
}

function placementFor(domain: Domain | undefined, type: EntityType | null, note: ScanNote, confidence: number, vault: VaultConfig): Scored<string> {
  if (!domain) return { value: note.path, confidence, method: "path", evidence: [note.path] };
  const root = domainRootOnDisk(domain.root, vault.root, vault.workspace);
  const name = note.path.split("/").pop() ?? note.path;
  if (!type?.placement) {
    // A type without a placement hint files a note from outside its domain root at that root (01 · Where extracted content goes).
    if (isUnder(root, join(vault.root, ...note.path.split("/")))) return { value: note.path, confidence, method: "path", evidence: [note.path] };
    const atRoot = relativeInside(vault.root, join(root, name));
    if (atRoot === undefined) return { value: note.path, confidence, method: "path", evidence: [note.path] };
    return { value: atRoot, confidence, method: "domain-root", evidence: [`root:${domain.root}`] };
  }
  const place = trimFolder(type.placement);
  const folder = join(root, ...place.split("/").filter((part) => part !== ""));
  // A note already in the placement folder or a subfolder of it keeps its path.
  if (isUnder(folder, join(vault.root, ...note.path.split("/")))) return { value: note.path, confidence, method: "path", evidence: [note.path] };
  const target = join(folder, name);
  const rel = relativeInside(vault.root, target);
  if (rel === undefined) return { value: note.path, confidence, method: "path", evidence: [note.path] };
  return { value: rel, confidence, method: "placement", evidence: [`placement:${type.placement}`] };
}

function linksFor(note: ScanNote, model: ModelLoadResult, domainId: string | null, entityId: string | null, type: EntityType | null, confidence: number, existing: boolean): LinkProposal[] {
  if (!entityId || !type || !domainId) return [];
  const links: LinkProposal[] = [
    {
      role: "primary",
      to: entityId,
      relation: "DESCRIBES",
      cross_domain: type.domain !== domainId,
      confidence: existing ? 1 : confidence,
      evidence: [note.path],
      method: existing ? "entity_id" : "plan",
    },
  ];
  for (const id of stringList(note.front_matter?.related_entity_ids)) {
    if (id === entityId) continue;
    const related = typeForId(model, id);
    links.push({
      role: "supporting",
      to: id,
      relation: "DESCRIBES",
      cross_domain: related !== undefined && related.domain !== domainId,
      confidence: related ? 1 : 0,
      evidence: ["related_entity_ids"],
      method: "related_entity_ids",
    });
  }
  return links;
}

function finish(
  note: ScanNote,
  status: PlanNote["status"],
  ambiguous: boolean,
  reasons: string[],
  domain: Scored<string | null>,
  type: Scored<string | null>,
  placement: Scored<string>,
  links: LinkProposal[],
  matter: { front_matter: Record<string, unknown>; diff: FrontMatterChange[] },
  entityId: string | null,
): PlanNote {
  return {
    path: note.path,
    folder: note.folder,
    status,
    ambiguous,
    review_reasons: reasons,
    domain,
    type,
    placement,
    links,
    diff: matter.diff,
    front_matter: matter.front_matter,
    entity_id: entityId,
  };
}

function toPlanNote(note: ScanNote, classification: DomainClassification, model: ModelLoadResult, vault: VaultConfig, ignored: boolean): PlanNote {
  const scored = domainScore(classification);
  if (ignored) {
    return finish(note, "ignored", false, [], scored, noneType(), stay(note.path), [], withDiff(note.front_matter, {}, false), null);
  }
  if (!note.parseable) {
    const reason = note.front_matter_error ?? "The front matter cannot be parsed.";
    return finish(note, "review", true, [reason], scored, noneType(), stay(note.path), [], withDiff(note.front_matter, {}, false), null);
  }
  if (isHub(note)) {
    const matter = withDiff(note.front_matter, wantedMatter("hub", note, null), true);
    return finish(note, "hub", false, [], scored, noneType(), stay(note.path), [], matter, null);
  }
  if (note.entity_id) {
    const type = typeForId(model, note.entity_id);
    if (!type) {
      return finish(
        note,
        "review",
        true,
        ["entity_id has no type prefix."],
        scored,
        { value: null, confidence: 0, method: "entity_id", evidence: [note.entity_id] },
        stay(note.path),
        [],
        withDiff(note.front_matter, {}, false),
        null,
      );
    }
    const domain = model.domains.find((item) => item.id === type.domain);
    const typeScore: Scored<string | null> = { value: type.name, confidence: 1, method: "entity_id", evidence: [note.entity_id] };
    const matter = withDiff(note.front_matter, wantedMatter("note", note, null), true);
    return finish(
      note,
      "linked",
      false,
      [],
      { value: type.domain, confidence: 1, method: "entity_id", evidence: [note.entity_id] },
      typeScore,
      placementFor(domain, type, note, 1, vault),
      linksFor(note, model, type.domain, note.entity_id, type, 1, true),
      matter,
      note.entity_id,
    );
  }
  if (classification.ambiguous || !classification.domain) {
    const reason = classification.domain ? "The domain is ambiguous." : "The note has no domain.";
    return finish(note, "review", true, [reason], scored, noneType(), stay(note.path), [], withDiff(note.front_matter, {}, false), null);
  }
  const choice = chooseType(model, classification.domain, note.path, classification);
  if (choice.ambiguous || !choice.type) {
    return finish(
      note,
      "review",
      true,
      [choice.reason ?? "The note has no type."],
      scored,
      { value: null, confidence: choice.confidence, method: choice.method, evidence: choice.evidence },
      stay(note.path),
      [],
      withDiff(note.front_matter, {}, false),
      null,
    );
  }
  const entityId = mintId(choice.type.prefix);
  const domain = model.domains.find((item) => item.id === choice.type!.domain);
  const typeScore: Scored<string | null> = { value: choice.type.name, confidence: choice.confidence, method: choice.method, evidence: choice.evidence };
  const matter = withDiff(note.front_matter, wantedMatter("note", note, entityId), true);
  return finish(
    note,
    "planned",
    false,
    [],
    scored,
    typeScore,
    placementFor(domain, choice.type, note, choice.confidence, vault),
    linksFor(note, model, classification.domain, entityId, choice.type, choice.confidence, false),
    matter,
    entityId,
  );
}

async function ignoredPaths(store: Store | undefined, paths: string[]): Promise<Set<string>> {
  if (!store || paths.length === 0) return new Set();
  const rows = await store.graph.listNotes();
  const wanted = new Set(paths);
  const out = new Set<string>();
  for (const row of rows) {
    if (row.status === "archived" || typeof row.path !== "string" || !wanted.has(row.path)) continue;
    // The ignore mark lives in generic props. A typed read reports it (FEAT-021).
    const node = await store.graph.getTypedNode(String(row.id));
    if (node?.props.ignored === true) out.add(row.path);
  }
  return out;
}

function bump(map: Record<string, FolderCounts>, key: string, status: PlanNote["status"]): void {
  if (status !== "linked" && status !== "planned" && status !== "review") return;
  const row = map[key] ?? { linked: 0, planned: 0, review: 0 };
  row[status] += 1;
  map[key] = row;
}

/** Build a dry-run plan. Files and the graph stay unchanged. */
export async function planVault(workspaceDir: string, model: ModelLoadResult, options: PlanOptions = {}): Promise<PlanReport> {
  const workspace = resolve(workspaceDir);
  const scan = await scanVault(workspace, options);
  const vault = readVaultConfig(workspace);
  const classify = options.classify ?? defaultClassify;
  const ignored = await ignoredPaths(options.store, scan.notes.map((note) => note.path));
  const notes: PlanNote[] = [];
  for (const note of scan.notes) {
    // A vault-only note is ignored like a note a person ignored, and it is not classified.
    if (isVaultOnly(note.front_matter)) {
      notes.push(toPlanNote(note, { domain: null, confidence: 0, method: "none", ambiguous: false, evidence: [VAULT_ONLY_TAG] }, model, vault, true));
      continue;
    }
    const classification = await classify(locate(note, vault), model);
    notes.push(toPlanNote(note, classification, model, vault, ignored.has(note.path)));
  }
  const by_folder: Record<string, FolderCounts> = {};
  const by_domain: Record<string, FolderCounts> = {};
  for (const note of notes) {
    bump(by_folder, note.folder, note.status);
    bump(by_domain, note.domain.value ?? "(none)", note.status);
  }
  return {
    dry_run: true,
    notes,
    review: notes.filter((note) => note.status === "review").map((note) => note.path),
    counts: { by_folder, by_domain },
  };
}
