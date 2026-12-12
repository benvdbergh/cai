// Model proposal from existing content (FEAT-022; 01 · Model, 03 · Model files).
// The proposal order is domains, types, relations, expectations.
// This module does not write the model files and does not apply a change.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "yaml";
import { normalizeFolder } from "../../../connectors/vault/config.ts";
import { isSkipped, readVaultConfig, VaultError } from "../../../connectors/vault/index.ts";
import { isTextFile, parseNote, stringList } from "../../ingest/parse.ts";
import {
  loadModel,
  normalizeRoot,
  RESERVED_PREFIXES,
  VOCABULARY,
  type Cardinality,
  type Domain,
  type EntityType,
  type ModelLoadResult,
  type Relation,
  type VocabularyTerm,
} from "../load.ts";
import { readWorkspaceDoc, section } from "../../config/index.ts";
import { EngineError } from "../../errors.ts";
import { posixRelative } from "../../paths.ts";

/** Two or more notes are enough to add a domain or a type (01 · Model). */
export const SEVERAL = 2;

export const PROPOSAL_ORDER = ["domains", "types", "relations", "expectations"] as const;

const ENGINE_RELATIONS = new Set(["DESCRIBES", "HAS_SOURCE"]);
const HIERARCHY_PHRASE = /drill down through ([A-Z][A-Z0-9_]*)/;

export class ProposalError extends EngineError<"bad-param" | "not-found" | "conflict" | "vault-unreadable"> {
  constructor(code: ProposalError["code"], message: string) {
    super(code, message, code);
    this.name = "ProposalError";
  }
}

export interface ProposedDomain {
  action: "add" | "keep";
  id: string;
  title: string;
  root: string;
  description?: string;
  hierarchy_relation?: string;
  method?: string;
  overlay?: string;
}

export interface ProposedType {
  action: "add" | "keep";
  name: string;
  prefix: string;
  domain: string;
  label: string;
  label_by?: Record<string, unknown>;
  description?: string;
  properties?: Record<string, unknown>;
  template?: string;
  placement?: string;
}

export interface ProposedRelation {
  action: "add" | "keep";
  type: string;
  from: string[];
  to: string[];
  cardinality: Cardinality;
  vocabulary?: VocabularyTerm;
  inverse?: boolean;
  hierarchy: boolean;
  hierarchy_domain?: string;
  cross_domain: boolean;
}

export interface ProposedExpectation {
  id: string;
  for: string;
  path: string[];
  to: string;
  min: number;
}

export interface AffectedNodes {
  change: "remove" | "retype";
  type: string;
  nodes: string[];
}

export interface HeldChange {
  change: "remove" | "retype";
  type: string;
  name?: string;
  domain?: string;
}

export interface ExplicitRelation {
  type: string;
  from: string[];
  to: string[];
  cardinality: Cardinality;
  vocabulary: VocabularyTerm;
  inverse?: boolean;
}

export interface RetypeRequest {
  type: string;
  name?: string;
  domain?: string;
}

export interface ProposalRequest {
  remove_types: string[];
  retype: RetypeRequest[];
  relation?: ExplicitRelation;
}

export interface ModelProposal {
  id: string;
  status: "proposed" | "applied" | "held";
  version: number;
  order: typeof PROPOSAL_ORDER;
  affected_nodes: AffectedNodes[];
  held_changes: HeldChange[];
  domains: ProposedDomain[];
  types: ProposedType[];
  relations: ProposedRelation[];
  expectations: ProposedExpectation[];
}

interface SampleNote {
  path: string;
  title: string;
  kind?: string;
  summary?: string;
  entityId?: string;
  prefix?: string;
  related: string[];
  /** Text used to read a hierarchy name from a hub note. */
  hubText: string;
}

const isTerm = (v: string): v is VocabularyTerm => (VOCABULARY as readonly string[]).includes(v);

function fail(code: ProposalError["code"], message: string): never {
  throw new ProposalError(code, message);
}

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

function stringArray(v: unknown, label: string): string[] {
  if (!Array.isArray(v) || v.some((item) => typeof item !== "string" || item.trim() === "")) {
    fail("bad-param", `${label} must be a list of names.`);
  }
  return v as string[];
}

/** Read the propose body. An explicit relation must name a vocabulary term first. */
export function parseProposalRequest(body: unknown): ProposalRequest {
  const record = asRecord(body) ?? fail("bad-param", "The proposal body must be an object.");
  const allowed = new Set(["remove_types", "retype", "relation"]);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) fail("bad-param", `Unknown proposal field "${key}".`);
  }
  const remove_types = record.remove_types === undefined ? [] : stringArray(record.remove_types, "remove_types");
  const retype: RetypeRequest[] = [];
  if (record.retype !== undefined) {
    if (!Array.isArray(record.retype)) fail("bad-param", "retype must be a list.");
    for (const raw of record.retype) {
      const item = asRecord(raw) ?? fail("bad-param", "Each retype entry must be an object.");
      for (const key of Object.keys(item)) {
        if (key !== "type" && key !== "name" && key !== "domain") fail("bad-param", `Unknown retype field "${key}".`);
      }
      if (typeof item.type !== "string" || item.type.trim() === "") fail("bad-param", "Each retype entry needs a type.");
      const entry: RetypeRequest = { type: item.type.trim() };
      if (item.name !== undefined) {
        if (typeof item.name !== "string" || item.name.trim() === "") fail("bad-param", "A retype name must be text.");
        entry.name = item.name.trim();
      }
      if (item.domain !== undefined) {
        if (typeof item.domain !== "string" || item.domain.trim() === "") fail("bad-param", "A retype domain must be text.");
        entry.domain = item.domain.trim();
      }
      if (entry.name === undefined && entry.domain === undefined) fail("bad-param", "A retype needs a new name or a new domain.");
      retype.push(entry);
    }
  }
  let relation: ExplicitRelation | undefined;
  if (record.relation !== undefined) {
    const item = asRecord(record.relation) ?? fail("bad-param", "relation must be an object.");
    for (const key of Object.keys(item)) {
      if (!["type", "from", "to", "cardinality", "vocabulary", "inverse"].includes(key)) fail("bad-param", `Unknown relation field "${key}".`);
    }
    if (typeof item.vocabulary !== "string" || !isTerm(item.vocabulary)) {
      fail("bad-param", "Pick a vocabulary term before the relation name.");
    }
    if (typeof item.type !== "string" || item.type.trim() === "") fail("bad-param", "A relation needs a name.");
    if (item.cardinality !== "one" && item.cardinality !== "many") fail("bad-param", 'A relation cardinality must be "one" or "many".');
    const from = stringArray(item.from, "relation.from");
    const to = stringArray(item.to, "relation.to");
    if (from.length === 0 || to.length === 0) fail("bad-param", "A relation needs a from list and a to list.");
    relation = {
      type: item.type.trim(),
      from,
      to,
      cardinality: item.cardinality,
      vocabulary: item.vocabulary,
      ...(typeof item.inverse === "boolean" ? { inverse: item.inverse } : {}),
    };
    if (item.inverse !== undefined && typeof item.inverse !== "boolean") fail("bad-param", "relation.inverse must be true or false.");
  }
  return { remove_types, retype, ...(relation ? { relation } : {}) };
}

function inboxFolder(workspaceDir: string): string {
  try {
    const raw = section(readWorkspaceDoc(workspaceDir).folders).inbox;
    // `folders.inbox` is one folder or a list; the first one receives new notes.
    const inbox = Array.isArray(raw) ? raw[0] : raw;
    if (typeof inbox === "string" && inbox.trim() !== "") return normalizeFolder(inbox);
  } catch {
    // A missing or unreadable settings file keeps the default inbox name.
  }
  return normalizeFolder("TO BE SORTED");
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(path));
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

function prefixOf(entityId: string): string | undefined {
  const prefix = entityId.split("-")[0]?.trim();
  if (!prefix || prefix === entityId) return undefined;
  if ((RESERVED_PREFIXES as readonly string[]).includes(prefix.toUpperCase())) return undefined;
  return prefix;
}

function readSample(workspaceDir: string): { notes: SampleNote[]; vaultRel: string } {
  let vault;
  try {
    vault = readVaultConfig(workspaceDir);
  } catch (e) {
    if (e instanceof VaultError) fail("vault-unreadable", e.message);
    throw e;
  }
  const vaultRel = normalizeRoot(relative(vault.workspace, vault.root));
  const excluded = [...vault.excluded, inboxFolder(workspaceDir)];
  const notes: SampleNote[] = [];
  for (const file of walkFiles(vault.root)) {
    const rel = posixRelative(vault.root, file);
    if (isSkipped(rel, excluded) || !isTextFile(rel)) continue;
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const parsed = parseNote(rel, text);
    const fm = parsed.front_matter;
    const entityId = typeof fm?.entity_id === "string" ? fm.entity_id.trim() : undefined;
    const prefix = entityId ? prefixOf(entityId) : undefined;
    const headings = parsed.sections.flatMap((section) => section.heading_path);
    const hubText = [parsed.title, parsed.summary, ...headings, parsed.sections[0]?.text ?? ""].filter(Boolean).join("\n");
    notes.push({
      path: rel,
      title: parsed.title,
      ...(typeof fm?.note_kind === "string" ? { kind: fm.note_kind } : {}),
      ...(parsed.summary ? { summary: parsed.summary } : {}),
      ...(entityId ? { entityId } : {}),
      ...(prefix ? { prefix } : {}),
      related: stringList(fm?.related_entity_ids),
      hubText,
    });
  }
  notes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { notes, vaultRel };
}

function titleFromId(id: string): string {
  const text = id.replaceAll("-", " ");
  return text.slice(0, 1).toUpperCase() + text.slice(1);
}

function pascal(id: string): string {
  return id
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part !== "")
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1).toLowerCase())
    .join("");
}

function stem(word: string): string {
  const cleaned = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  return cleaned.endsWith("s") && cleaned.length > 1 ? cleaned.slice(0, -1) : cleaned;
}

function keepDomain(domain: Domain): ProposedDomain {
  return {
    action: "keep",
    id: domain.id,
    title: domain.title ?? titleFromId(domain.id),
    root: normalizeRoot(domain.root),
    ...(domain.description ? { description: domain.description } : {}),
    ...(domain.hierarchy_relation ? { hierarchy_relation: domain.hierarchy_relation } : {}),
    ...(domain.method ? { method: domain.method } : {}),
    ...(domain.overlay ? { overlay: domain.overlay } : {}),
  };
}

function keepType(type: EntityType): ProposedType {
  return {
    action: "keep",
    name: type.name,
    prefix: type.prefix,
    domain: type.domain,
    label: type.label,
    ...(type.label_by ? { label_by: type.label_by } : {}),
    ...(type.description ? { description: type.description } : {}),
    ...(type.properties ? { properties: type.properties } : {}),
    ...(type.template ? { template: type.template } : {}),
    ...(type.placement ? { placement: type.placement } : {}),
  };
}

function keepRelation(relation: Relation): ProposedRelation {
  return {
    action: "keep",
    type: relation.type,
    from: [...relation.from],
    to: [...relation.to],
    cardinality: relation.cardinality,
    ...(relation.vocabulary ? { vocabulary: relation.vocabulary } : {}),
    ...(relation.inverse !== undefined ? { inverse: relation.inverse } : {}),
    hierarchy: false,
    cross_domain: false,
  };
}

function domainFor(path: string, domains: ProposedDomain[], vaultRel: string): ProposedDomain | undefined {
  const full = normalizeRoot(`${vaultRel}/${path}`);
  let best: ProposedDomain | undefined;
  for (const domain of domains) {
    const root = normalizeRoot(domain.root);
    if (full === root || full.startsWith(`${root}/`)) {
      if (!best || root.length > normalizeRoot(best.root).length) best = domain;
    }
  }
  return best;
}

function hubFor(domain: ProposedDomain, notes: SampleNote[], vaultRel: string): SampleNote | undefined {
  const root = normalizeRoot(domain.root);
  const prefix = root.startsWith(`${vaultRel}/`) ? root.slice(vaultRel.length + 1) : root;
  const depth = prefix === "" ? 1 : prefix.split("/").length + 1;
  const hubs = notes.filter((note) => note.kind === "hub" && note.path.startsWith(`${prefix}/`) && note.path.split("/").length === depth);
  return hubs.find((note) => note.path.split("/").pop()?.startsWith("_")) ?? hubs[0];
}

function typeName(domainId: string, prefix: string, countInDomain: number, used: Set<string>): string {
  const base = pascal(domainId) || prefix;
  let name = countInDomain > 1 ? `${base}${prefix}` : base;
  if (name === "") name = prefix;
  let n = 2;
  while (used.has(name)) {
    name = `${base}${prefix}${n}`;
    n += 1;
  }
  return name;
}

function annotate(domains: ProposedDomain[], types: ProposedType[], relations: ProposedRelation[]): void {
  const typeDomain = new Map(types.map((type) => [type.name, type.domain]));
  for (const relation of relations) {
    const used = new Set([...relation.from, ...relation.to].map((name) => typeDomain.get(name)).filter((id): id is string => id !== undefined));
    relation.cross_domain = used.size > 1;
    relation.hierarchy = false;
    delete relation.hierarchy_domain;
  }
  const byType = new Map(relations.map((relation) => [relation.type, relation]));
  for (const domain of domains) {
    if (!domain.hierarchy_relation) continue;
    const relation = byType.get(domain.hierarchy_relation);
    if (!relation) continue;
    const outside = [...relation.from, ...relation.to].some((name) => typeDomain.get(name) !== domain.id);
    if (outside) {
      delete domain.hierarchy_relation;
      continue;
    }
    relation.hierarchy = true;
    relation.hierarchy_domain = domain.id;
  }
}

function expectationId(from: string, relation: string, to: string): string {
  return `${from}-${relation}-${to}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function addExpectation(expectations: ProposedExpectation[], relation: ProposedRelation): void {
  for (const from of relation.from) {
    for (const to of relation.to) {
      const id = expectationId(from, relation.type, to);
      if (expectations.some((item) => item.id === id)) continue;
      expectations.push({ id, for: from, path: [relation.type], to, min: 1 });
    }
  }
}

function addHierarchyFromHub(domain: ProposedDomain, types: ProposedType[], relations: ProposedRelation[], notes: SampleNote[], vaultRel: string): void {
  if (domain.hierarchy_relation) return;
  const hub = hubFor(domain, notes, vaultRel);
  const match = hub?.hubText.match(HIERARCHY_PHRASE);
  const name = match?.[1];
  if (!name || ENGINE_RELATIONS.has(name)) return;
  const phrase = hub?.hubText.slice(0, match?.index ?? 0) ?? "";
  const words = new Set(phrase.split(/\s+/).map(stem));
  const owned = types.filter((type) => type.domain === domain.id);
  const matched = owned.filter((type) => words.has(stem(type.label)) || words.has(stem(type.name)));
  const endpoints = (matched.length > 0 ? matched : owned.length === 1 ? owned : []).map((type) => type.name);
  if (endpoints.length === 0) return;
  const existing = relations.find((relation) => relation.type === name);
  if (existing) {
    const same = (left: string[], right: string[]) => left.length === right.length && left.every((item) => right.includes(item));
    if (same(existing.from, endpoints) && same(existing.to, endpoints)) domain.hierarchy_relation = name;
    return;
  }
  relations.push({
    action: "add",
    type: name,
    from: [...endpoints],
    to: [...endpoints],
    cardinality: "many",
    vocabulary: "composition",
    hierarchy: false,
    cross_domain: false,
  });
  domain.hierarchy_relation = name;
}

interface PairCount {
  from: string;
  to: string;
  sources: Map<string, number>;
}

function addCrossDomainRelations(
  types: ProposedType[],
  relations: ProposedRelation[],
  expectations: ProposedExpectation[],
  notes: SampleNote[],
  domainOf: Map<string, string>,
): void {
  const byId = new Map(notes.filter((note) => note.entityId && note.prefix).map((note) => [note.entityId!, note]));
  const prefixType = new Map(types.map((type) => [type.prefix, type]));
  const pairs = new Map<string, PairCount>();
  for (const note of notes) {
    if (!note.entityId || !note.prefix) continue;
    const fromType = prefixType.get(note.prefix);
    if (!fromType || domainOf.get(note.path) !== fromType.domain) continue;
    const seen = new Set<string>();
    for (const related of note.related) {
      const target = byId.get(related);
      if (!target?.prefix || seen.has(target.prefix)) continue;
      seen.add(target.prefix);
      const toType = prefixType.get(target.prefix);
      if (!toType || toType.domain === fromType.domain) continue;
      const key = `${fromType.name}\0${toType.name}`;
      const pair = pairs.get(key) ?? { from: fromType.name, to: toType.name, sources: new Map() };
      pair.sources.set(note.entityId, (pair.sources.get(note.entityId) ?? 0) + 1);
      pairs.set(key, pair);
    }
  }
  const used = new Set(relations.map((relation) => relation.type));
  const added: ProposedRelation[] = [];
  for (const pair of [...pairs.values()].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : 1))) {
    if (pair.sources.size < SEVERAL) continue;
    if (relations.some((relation) => relation.from.includes(pair.from) && relation.to.includes(pair.to))) continue;
    const raw = `ASSOCIATED_${pair.from}_${pair.to}`.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    let name = raw;
    let n = 2;
    while (used.has(name)) {
      name = `${raw}_${n}`;
      n += 1;
    }
    used.add(name);
    const many = [...pair.sources.values()].some((count) => count > 1);
    added.push({
      action: "add",
      type: name,
      from: [pair.from],
      to: [pair.to],
      cardinality: many ? "many" : "one",
      vocabulary: "association",
      hierarchy: false,
      cross_domain: true,
    });
  }
  relations.push(...added);
  for (const relation of added) addExpectation(expectations, relation);
}

function dropType(types: ProposedType[], relations: ProposedRelation[], expectations: ProposedExpectation[], domains: ProposedDomain[], name: string): void {
  const nextTypes = types.filter((type) => type.name !== name);
  types.splice(0, types.length, ...nextTypes);
  for (const relation of relations) {
    relation.from = relation.from.filter((item) => item !== name);
    relation.to = relation.to.filter((item) => item !== name);
  }
  const nextRelations = relations.filter((relation) => relation.from.length > 0 && relation.to.length > 0);
  relations.splice(0, relations.length, ...nextRelations);
  const names = new Set(nextRelations.map((relation) => relation.type));
  for (const domain of domains) {
    if (domain.hierarchy_relation && !names.has(domain.hierarchy_relation)) delete domain.hierarchy_relation;
  }
  const nextExpectations = expectations.filter((item) => item.for !== name && item.to !== name && names.has(item.path[0] ?? ""));
  expectations.splice(0, expectations.length, ...nextExpectations);
}

function renameType(types: ProposedType[], relations: ProposedRelation[], expectations: ProposedExpectation[], from: string, to: string): void {
  const type = types.find((item) => item.name === from);
  if (!type) return;
  if (type.label === from) type.label = to;
  type.name = to;
  for (const relation of relations) {
    relation.from = relation.from.map((name) => (name === from ? to : name));
    relation.to = relation.to.map((name) => (name === from ? to : name));
  }
  for (const item of expectations) {
    if (item.for === from) item.for = to;
    if (item.to === from) item.to = to;
  }
}

/** The model version in `model/version.yaml`. A missing file means version 0. A file without a usable version throws. */
export function readModelVersion(workspaceDir: string): number {
  const file = join(workspaceDir, "model", "version.yaml");
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw e;
  }
  let version: unknown;
  try {
    version = asRecord(parse(text))?.version;
  } catch {
    version = undefined;
  }
  if (typeof version === "number" && Number.isInteger(version) && version >= 0) return version;
  fail("conflict", "model/version.yaml must hold a whole version number of 0 or more.");
}

/** The rows of `model/expectations.yaml`. A missing file means none. A file that is not a list throws. */
export function readExpectationRows(modelDir: string): Record<string, unknown>[] {
  let text: string;
  try {
    text = readFileSync(join(modelDir, "expectations.yaml"), "utf8");
  } catch {
    return [];
  }
  let data: unknown;
  try {
    data = parse(text);
  } catch (e) {
    fail("conflict", `expectations.yaml cannot be parsed: ${(e as Error).message.split("\n")[0]}`);
  }
  if (data == null) return [];
  if (!Array.isArray(data)) fail("conflict", "expectations.yaml must hold a list of entries.");
  return data.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null && !Array.isArray(item));
}

/** The stored expectations in proposal form, so a type remove or rename also changes them. */
function storedExpectations(workspaceDir: string): ProposedExpectation[] {
  return readExpectationRows(join(workspaceDir, "model")).flatMap((row) => {
    const { id, for: from, path, to, min } = row;
    if (typeof id !== "string" || typeof from !== "string" || typeof to !== "string" || typeof min !== "number") return [];
    if (!Array.isArray(path) || path.some((step) => typeof step !== "string")) return [];
    return [{ id, for: from, path: path as string[], to, min }];
  });
}

function proposalId(body: Pick<ModelProposal, "affected_nodes" | "held_changes" | "domains" | "types" | "relations" | "expectations">): string {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 12);
}

/**
 * Propose a model from the notes in the workspace.
 * `nodesByType` lists node ids that already use a type. A remove or a retype of those nodes is held.
 */
export function proposeFromContent(workspaceDir: string, request: ProposalRequest, nodesByType: ReadonlyMap<string, readonly string[]> = new Map()): ModelProposal {
  const model: ModelLoadResult = loadModel(resolve(workspaceDir));
  const { notes, vaultRel } = readSample(workspaceDir);
  const domains = model.domains.map(keepDomain);
  const types = model.types.map(keepType);
  const relations = model.relations.map(keepRelation);
  const changesTypes = request.remove_types.length > 0 || request.retype.length > 0;
  const expectations: ProposedExpectation[] = changesTypes ? storedExpectations(workspaceDir) : [];
  const usedNames = new Set(types.map((type) => type.name));
  const usedPrefixes = new Set(types.map((type) => type.prefix));

  const entityNotes = notes.filter((note) => note.kind === "entity" && note.prefix && note.entityId);
  const outside: SampleNote[] = [];
  for (const note of entityNotes) {
    if (domainFor(note.path, domains, vaultRel)) continue;
    outside.push(note);
  }
  const byFolder = new Map<string, SampleNote[]>();
  for (const note of outside) {
    if (!note.path.includes("/")) continue;
    const folder = note.path.split("/")[0]!;
    const list = byFolder.get(folder) ?? [];
    list.push(note);
    byFolder.set(folder, list);
  }
  for (const folder of [...byFolder.keys()].sort()) {
    const group = byFolder.get(folder)!;
    const byPrefix = new Map<string, SampleNote[]>();
    for (const note of group) {
      if (!note.prefix || usedPrefixes.has(note.prefix)) continue;
      const list = byPrefix.get(note.prefix) ?? [];
      list.push(note);
      byPrefix.set(note.prefix, list);
    }
    const ready = [...byPrefix.entries()].filter(([, list]) => list.length >= SEVERAL);
    if (ready.length === 0) continue;
    const id = folder.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (id === "" || domains.some((domain) => domain.id === id)) continue;
    const root = normalizeRoot(`${vaultRel}/${folder}`);
    if (domains.some((domain) => normalizeRoot(domain.root) === root)) continue;
    const domain: ProposedDomain = { action: "add", id, title: titleFromId(id), root };
    const hub = hubFor(domain, notes, vaultRel);
    if (hub) {
      domain.title = hub.title;
      if (hub.summary) domain.description = hub.summary;
    }
    domains.push(domain);
    for (const [prefix] of ready) {
      const name = typeName(id, prefix, ready.length, usedNames);
      usedNames.add(name);
      usedPrefixes.add(prefix);
      types.push({ action: "add", name, prefix, domain: id, label: name });
    }
  }

  const inDomain = new Map<string, SampleNote[]>();
  for (const note of entityNotes) {
    const domain = domainFor(note.path, domains, vaultRel);
    if (!domain || !note.prefix || usedPrefixes.has(note.prefix)) continue;
    const key = `${domain.id}\0${note.prefix}`;
    const list = inDomain.get(key) ?? [];
    list.push(note);
    inDomain.set(key, list);
  }
  const pending = [...inDomain.entries()].filter(([, list]) => list.length >= SEVERAL);
  const prefixesByDomain = new Map<string, number>();
  for (const [key] of pending) {
    const domainId = key.split("\0")[0]!;
    prefixesByDomain.set(domainId, (prefixesByDomain.get(domainId) ?? 0) + 1);
  }
  for (const [key] of pending.sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [domainId, prefix] = key.split("\0") as [string, string];
    if (usedPrefixes.has(prefix) || !prefix) continue;
    const name = typeName(domainId, prefix, prefixesByDomain.get(domainId) ?? 1, usedNames);
    usedNames.add(name);
    usedPrefixes.add(prefix);
    types.push({ action: "add", name, prefix, domain: domainId, label: name });
  }

  const domainOfPath = new Map<string, string>();
  for (const note of entityNotes) {
    const domain = domainFor(note.path, domains, vaultRel);
    if (domain) domainOfPath.set(note.path, domain.id);
  }
  for (const domain of domains) addHierarchyFromHub(domain, types, relations, notes, vaultRel);
  addCrossDomainRelations(types, relations, expectations, notes, domainOfPath);

  if (request.relation) {
    const relation = request.relation;
    if (relations.some((item) => item.type === relation.type)) fail("bad-param", `Relation "${relation.type}" is already in the model.`);
    const known = new Set(types.map((type) => type.name));
    for (const name of [...relation.from, ...relation.to]) {
      if (!known.has(name)) fail("bad-param", `Relation "${relation.type}" names unknown type "${name}".`);
    }
    const added: ProposedRelation = {
      action: "add",
      type: relation.type,
      from: [...relation.from],
      to: [...relation.to],
      cardinality: relation.cardinality,
      vocabulary: relation.vocabulary,
      ...(relation.inverse !== undefined ? { inverse: relation.inverse } : {}),
      hierarchy: false,
      cross_domain: false,
    };
    relations.push(added);
    annotate(domains, types, relations);
    if (added.cross_domain) addExpectation(expectations, added);
  }

  const knownTypes = new Set(types.map((type) => type.name));
  for (const name of request.remove_types) {
    if (!knownTypes.has(name)) fail("bad-param", `Type "${name}" is not in the model.`);
  }
  for (const change of request.retype) {
    if (!knownTypes.has(change.type)) fail("bad-param", `Type "${change.type}" is not in the model.`);
    if (change.name && (knownTypes.has(change.name) || request.retype.some((item) => item !== change && item.name === change.name))) {
      fail("bad-param", `Type name "${change.name}" is already used.`);
    }
    if (change.domain && !domains.some((domain) => domain.id === change.domain)) fail("bad-param", `Domain "${change.domain}" is not in the model.`);
  }

  const affected: AffectedNodes[] = [];
  const held: HeldChange[] = [];
  for (const name of request.remove_types) {
    const nodes = [...(nodesByType.get(name) ?? [])].sort();
    if (nodes.length > 0) affected.push({ change: "remove", type: name, nodes });
  }
  for (const change of request.retype) {
    const nodes = [...(nodesByType.get(change.type) ?? [])].sort();
    if (nodes.length > 0) affected.push({ change: "retype", type: change.type, nodes });
  }
  if (affected.length > 0) {
    for (const name of request.remove_types) held.push({ change: "remove", type: name });
    for (const change of request.retype) {
      held.push({ change: "retype", type: change.type, ...(change.name ? { name: change.name } : {}), ...(change.domain ? { domain: change.domain } : {}) });
    }
  }
  if (affected.length === 0) {
    for (const name of request.remove_types) dropType(types, relations, expectations, domains, name);
    for (const change of request.retype) {
      if (change.name) renameType(types, relations, expectations, change.type, change.name);
      if (change.domain) {
        const type = types.find((item) => item.name === (change.name ?? change.type));
        if (type) type.domain = change.domain;
      }
    }
  }

  annotate(domains, types, relations);
  expectations.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const body = { affected_nodes: affected, held_changes: held, domains, types, relations, expectations };
  return {
    id: proposalId(body),
    status: "proposed",
    version: readModelVersion(workspaceDir) + 1,
    order: PROPOSAL_ORDER,
    ...body,
  };
}
