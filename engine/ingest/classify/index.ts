// Domain-first classifier (FEAT-024; 01 · Classification behavior, 03 · Confidence).
// Propose a domain, then a type in that domain, then a target entity.
// Return a value. Do not write a file. Do not read the graph.
import type { Domain, EntityType, ModelLoadResult } from "../../model/load.ts";
import { GraphConfigError, readGraphSettings } from "../../graph/settings.ts";
import { normalizeRoot, withinFolder } from "../../paths.ts";

export interface Classification {
  domain: string | null;
  type: string | null;
  targetId: string | null;
  confidence: number;
  method: string;
  ambiguous: boolean;
  unclassified: boolean;
  state: "baseline" | "target" | null;
  supportingDomains: string[];
  evidence: string[];
}

export interface ClassifyInput {
  path: string;
  text: string;
  frontMatter: Record<string, unknown>;
  sessionPaths?: string[];
}

/** Thresholds from 03 · Confidence. `ambiguityMargin` is `confidence.ambiguity_margin`. */
export interface ClassifySettings {
  floor: number;
  trusted: number;
  ambiguityMargin: number;
}

export const DEFAULT_CLASSIFY_SETTINGS: ClassifySettings = { floor: 0.4, trusted: 0.7, ambiguityMargin: 0.1 };

const METHOD_ORDER = ["folder", "template", "session", "content", "placement", "entity-id", "related-entity"] as const;

/** Signal weights in hundredths, so the totals stay exact. */
const FOLDER = 46;
const TEMPLATE = 74;
const SESSION = 48;
const PLACEMENT = 46;
const ENTITY = 95;
const CONTENT_CAP = 72;
const TITLE_WEIGHT = 3;
const SUMMARY_WEIGHT = 2;
const BODY_WEIGHT = 1;

const PLANNED =
  /\b(?:planned|desired|to-be|intend(?:ed|s|ion|ions)?|propos(?:e|ed|al|als)|roadmap|aspir(?:e|ed|es|ation|ations)|target state|future state)\b/i;
const ID_IN_TEXT = /\b([A-Za-z][A-Za-z0-9]*)-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}\b/g;
const ID_EXACT = /^([A-Za-z][A-Za-z0-9]*)-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}$/;
const STOP = new Set(["the", "and", "for", "with", "from", "that", "this", "are", "was", "not", "but", "you", "your", "our", "its", "into", "over", "per", "via", "all", "any", "can", "may"]);

interface Region {
  pad: string;
  weight: number;
}

interface DomainScore {
  id: string;
  folder: number;
  template: number;
  session: number;
  entity: number;
  content: number;
  points: number;
}

interface TypeScore {
  name: string;
  prefix: string;
  template: number;
  placement: number;
  entity: number;
  content: number;
  points: number;
}

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function resolveSettings(over?: Partial<ClassifySettings>): ClassifySettings {
  const settings = { ...DEFAULT_CLASSIFY_SETTINGS };
  if (!over) return settings;
  if (over.floor !== undefined) settings.floor = over.floor;
  if (over.trusted !== undefined) settings.trusted = over.trusted;
  if (over.ambiguityMargin !== undefined) settings.ambiguityMargin = over.ambiguityMargin;
  return settings;
}

/** Read `confidence.floor`, `confidence.trusted` and `confidence.ambiguity_margin` from a parsed workspace.yaml. */
export function readClassifySettings(workspace: unknown): ClassifySettings {
  const graph = readGraphSettings(workspace);
  const raw = asRecord(asRecord(workspace).confidence).ambiguity_margin;
  if (raw === undefined) return { floor: graph.floor, trusted: graph.trusted, ambiguityMargin: DEFAULT_CLASSIFY_SETTINGS.ambiguityMargin };
  if (typeof raw !== "number" || !(raw >= 0 && raw <= 1)) {
    throw new GraphConfigError(`workspace.yaml: confidence.ambiguity_margin must be a number from 0 to 1, not ${JSON.stringify(raw)}.`);
  }
  return { floor: graph.floor, trusted: graph.trusted, ambiguityMargin: raw };
}

function fmt(points: number): string {
  return (points / 100).toFixed(2);
}

/** A setting at its own precision, with at least two decimals. */
function fmtSetting(value: number): string {
  const decimals = String(value).split(".")[1]?.length ?? 0;
  return value.toFixed(Math.max(2, decimals));
}

/** Points against a 0..1 setting. `points / 100` is the stored score, so 0.401 is above a score of 0.40. */
function reaches(points: number, setting: number): boolean {
  return points / 100 >= setting;
}

/** Collation first. Names that collate as equal (NFC and NFD forms) fall back to code units, so model order does not decide. */
function byName(a: string, b: string): number {
  return a.localeCompare(b) || (a < b ? -1 : a > b ? 1 : 0);
}

function points(parts: number[]): number {
  return Math.min(100, parts.reduce((sum, n) => sum + n, 0));
}

interface Signals {
  folder?: number;
  template?: number;
  session?: number;
  content?: number;
  placement?: number;
  entity?: number;
}

function methods(flags: Signals): string[] {
  const have = new Set<string>();
  if ((flags.folder ?? 0) > 0) have.add("folder");
  if ((flags.template ?? 0) > 0) have.add("template");
  if ((flags.session ?? 0) > 0) have.add("session");
  if ((flags.content ?? 0) > 0) have.add("content");
  if ((flags.placement ?? 0) > 0) have.add("placement");
  if ((flags.entity ?? 0) > 0) have.add("entity-id");
  return METHOD_ORDER.filter((name) => have.has(name));
}

function normalizePhrase(text: string): string {
  const spaced = text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  return spaced.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function phrasesOf(parts: (string | undefined)[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    const phrase = normalizePhrase(part);
    if (phrase.length < 3 || STOP.has(phrase) || seen.has(phrase)) continue;
    seen.add(phrase);
    out.push(phrase);
  }
  return out;
}

function templateName(template: string): string {
  const base = template.split(/[/\\]/).pop() ?? template;
  return base.replace(/\.[a-z0-9]+$/i, "");
}

function domainPhrases(domain: Domain): string[] {
  return phrasesOf([domain.id, domain.title]);
}

function typePhrases(type: EntityType): string[] {
  return phrasesOf([type.name, type.label, type.template ? templateName(type.template) : undefined]);
}

/** A note path inside a declared root. An empty root holds nothing here. */
function isUnder(path: string, root: string): boolean {
  const folder = normalizeRoot(root);
  return folder !== "" && withinFolder(normalizeRoot(path), folder);
}

function placementHit(path: string, root: string, placement: string): boolean {
  if (!isUnder(path, root)) return false;
  const relative = normalizeRoot(path).slice(normalizeRoot(root).length).replace(/^\//, "");
  const place = normalizeRoot(placement);
  if (place === "") return false;
  return relative === place || relative.startsWith(`${place}/`);
}

function pad(text: string): string {
  return ` ${normalizePhrase(text)} `;
}

function noteTitle(input: ClassifyInput): string {
  const title = input.frontMatter.title;
  if (typeof title === "string" && title.trim() !== "") return title.trim();
  const heading = /^#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/m.exec(input.text);
  const headingText = heading?.[1];
  if (headingText) return headingText.trim();
  const base = input.path.split(/[/\\]/).pop() ?? input.path;
  return base.replace(/\.[^.]+$/, "");
}

function stringsOf(value: unknown): string[] {
  if (typeof value === "string" && value.trim() !== "") return [value.trim()];
  if (Array.isArray(value)) return value.flatMap((item) => stringsOf(item));
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap((item) => stringsOf(item));
  return [];
}

function tagsOf(frontMatter: Record<string, unknown>): Set<string> {
  const raw = [...stringsOf(frontMatter.tags), ...stringsOf(frontMatter.template)];
  for (const [key, value] of Object.entries(frontMatter)) {
    if (key.startsWith("template/") || key.startsWith("template.")) raw.push(...stringsOf(value));
  }
  return new Set(phrasesOf(raw));
}

function contentPoints(phrases: string[], regions: Region[]): number {
  const seen = new Set<string>();
  let weight = 0;
  for (const phrase of phrases) {
    if (seen.has(phrase)) continue;
    seen.add(phrase);
    const needle = ` ${phrase} `;
    let best = 0;
    for (const region of regions) if (region.pad.includes(needle)) best = Math.max(best, region.weight);
    weight += best;
  }
  if (weight <= 0) return 0;
  return Math.min(CONTENT_CAP, weight * 20);
}

function tagHit(phrases: string[], tags: Set<string>): boolean {
  return phrases.some((phrase) => tags.has(phrase));
}

function idPrefix(id: string): string | undefined {
  return ID_EXACT.exec(id.trim())?.[1];
}

function idsInText(text: string, prefix: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(new RegExp(ID_IN_TEXT.source, "g"))) {
    const id = match[0];
    if (match[1] !== prefix || !id || seen.has(id)) continue;
    seen.add(id);
    found.push(id);
  }
  return found;
}

function blank(evidence: string[]): Classification {
  return {
    domain: null,
    type: null,
    targetId: null,
    confidence: 0,
    method: "none",
    ambiguous: false,
    unclassified: true,
    state: null,
    supportingDomains: [],
    evidence,
  };
}

/**
 * Classify one note from the loaded model.
 * Pass `settings` to override the defaults. A parsed workspace.yaml belongs in `readClassifySettings`.
 */
export function classifyNote(input: ClassifyInput, model: ModelLoadResult, settings?: Partial<ClassifySettings>): Classification {
  const cfg = resolveSettings(settings);
  const atFloor = (p: number) => reaches(p, cfg.floor);
  const withinMargin = (gap: number) => gap / 100 <= cfg.ambiguityMargin;
  const evidence: string[] = [];

  const domains = model.domains.filter((domain) => domain.id !== "" && domain.root !== "");
  const domainIds = new Set(domains.map((domain) => domain.id));
  const types = model.types.filter((type) => type.name !== "" && domainIds.has(type.domain));
  const byPrefix = new Map<string, EntityType>();
  for (const type of types) if (type.prefix !== "") byPrefix.set(type.prefix, type);

  const declaredId = typeof input.frontMatter.entity_id === "string" ? input.frontMatter.entity_id.trim() : "";
  const declaredType = declaredId ? byPrefix.get(idPrefix(declaredId) ?? "") : undefined;
  if (declaredId !== "" && !declaredType) evidence.push(`Entity id "${declaredId}" matches no type.`);
  if (domains.length === 0) {
    evidence.unshift("The model has no domain.");
    return blank(evidence);
  }

  const title = noteTitle(input);
  const summary = typeof input.frontMatter.summary === "string" ? input.frontMatter.summary.trim() : "";
  const regions: Region[] = [
    { pad: pad(title), weight: TITLE_WEIGHT },
    { pad: pad(summary), weight: SUMMARY_WEIGHT },
    { pad: pad(input.text), weight: BODY_WEIGHT },
  ];
  const tags = tagsOf(input.frontMatter);
  const sessionPaths = input.sessionPaths ?? [];

  const typeContent = new Map<string, number>();
  const typeTemplate = new Set<string>();
  for (const type of types) {
    typeContent.set(type.name, contentPoints(typePhrases(type), regions));
    if (tagHit(typePhrases(type), tags)) typeTemplate.add(type.name);
  }

  const domainScores = new Map<string, DomainScore>();
  for (const domain of domains) {
    const own = domainPhrases(domain);
    const inDomain = types.filter((type) => type.domain === domain.id);
    const union = [...own, ...inDomain.flatMap((type) => typePhrases(type))];
    const row: DomainScore = {
      id: domain.id,
      folder: isUnder(input.path, domain.root) ? FOLDER : 0,
      template: tagHit(own, tags) || inDomain.some((type) => typeTemplate.has(type.name)) ? TEMPLATE : 0,
      session: sessionPaths.some((path) => isUnder(path, domain.root)) ? SESSION : 0,
      entity: declaredType?.domain === domain.id ? ENTITY : 0,
      content: contentPoints(union, regions),
      points: 0,
    };
    row.points = points([row.folder, row.template, row.session, row.entity, row.content]);
    domainScores.set(domain.id, row);
  }

  const ranked = [...domainScores.values()].filter((row) => row.points > 0).sort((a, b) => b.points - a.points || byName(a.id, b.id));
  const best = ranked[0];
  const second = ranked[1];
  const domainAmbiguous = Boolean(best && second && withinMargin(best.points - second.points));
  // The leader wins at or above the floor. Below the floor, the file's domain root remains a hint.
  const folderHint = [...domainScores.values()].find((row) => row.folder > 0);
  const chosen = best && atFloor(best.points) ? best : folderHint;

  const chosenDomain = chosen ? domains.find((domain) => domain.id === chosen.id) : undefined;
  const typeScores: TypeScore[] = [];
  if (chosenDomain) {
    for (const type of types.filter((type) => type.domain === chosenDomain.id)) {
      const row: TypeScore = {
        name: type.name,
        prefix: type.prefix,
        template: typeTemplate.has(type.name) ? TEMPLATE : 0,
        placement: type.placement && placementHit(input.path, chosenDomain.root, type.placement) ? PLACEMENT : 0,
        entity: declaredType?.name === type.name ? ENTITY : 0,
        content: typeContent.get(type.name) ?? 0,
        points: 0,
      };
      row.points = points([row.template, row.placement, row.entity, row.content]);
      if (row.points > 0) typeScores.push(row);
    }
    typeScores.sort((a, b) => b.points - a.points || byName(a.name, b.name));
  }

  const bestType = typeScores[0];
  const secondType = typeScores[1];
  const typeAmbiguous = Boolean(bestType && secondType && withinMargin(bestType.points - secondType.points));
  const proposed = bestType && atFloor(bestType.points) ? bestType : undefined;

  let targetId: string | null = null;
  let targetAmbiguous = false;
  let targetIds: string[] = [];
  if (proposed) {
    const fromText = idsInText(`${title}\n${summary}\n${input.text}`, proposed.prefix);
    if (declaredType?.name === proposed.name && declaredId !== "") {
      targetId = declaredId;
    } else if (fromText.length === 1) {
      targetId = fromText[0] ?? null;
    } else if (fromText.length > 1) {
      targetAmbiguous = true;
      targetIds = fromText;
      targetId = fromText[0] ?? null;
    }
  }

  const supporting = new Set<string>();
  const extra: string[] = [];
  const relatedLines: string[] = [];
  if (chosen && !domainAmbiguous) {
    for (const row of ranked) {
      if (row.id === chosen.id) continue;
      if (atFloor(row.content) || atFloor(row.template)) supporting.add(row.id);
    }
    for (const id of stringsOf(input.frontMatter.related_entity_ids)) {
      const related = byPrefix.get(idPrefix(id) ?? "");
      if (!related || related.domain === chosen.id) continue;
      supporting.add(related.domain);
      extra.push("related-entity");
      relatedLines.push(`Related entity ${id} supports domain "${related.domain}".`);
    }
  }

  const state = proposed ? (PLANNED.test(`${title}\n${summary}\n${input.text}`) ? "target" : "baseline") : null;
  const ambiguous = domainAmbiguous || typeAmbiguous || targetAmbiguous;
  const unclassified = !proposed;
  let confidencePoints = 0;
  if (proposed) confidencePoints = proposed.points;
  else if (bestType) confidencePoints = bestType.points;
  else if (!chosen && best) confidencePoints = best.points;

  for (const row of [...domainScores.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    if (row.points <= 0) continue;
    evidence.push(`Domain "${row.id}" scores ${fmt(row.points)} (${methods(row).join(", ")}).`);
  }
  if (domainAmbiguous && best && second) {
    evidence.push(`Domain "${best.id}" and domain "${second.id}" are ambiguous (${fmt(best.points)} and ${fmt(second.points)}).`);
  }
  if (!chosen) evidence.push(`No domain reaches the floor ${fmtSetting(cfg.floor)}.`);
  for (const row of [...typeScores].sort((a, b) => a.name.localeCompare(b.name))) {
    evidence.push(`Type "${row.name}" scores ${fmt(row.points)} (${methods(row).join(", ")}).`);
  }
  if (typeAmbiguous && bestType && secondType) {
    evidence.push(`Type "${bestType.name}" and type "${secondType.name}" are ambiguous (${fmt(bestType.points)} and ${fmt(secondType.points)}).`);
  }
  if (unclassified) evidence.push(`No type reaches the floor ${fmtSetting(cfg.floor)}.`);
  evidence.push(...relatedLines);
  for (const id of [...supporting].sort()) evidence.push(`Domain "${id}" is supporting.`);
  if (state === "target") evidence.push("State is target. The note describes something planned or desired. The proposal does not replace a baseline element.");
  if (state === "baseline") evidence.push("State is baseline.");
  const firstTarget = targetIds[0];
  const secondTarget = targetIds[1];
  if (targetAmbiguous && firstTarget && secondTarget) evidence.push(`Target ${firstTarget} and target ${secondTarget} are ambiguous.`);
  else if (targetId) evidence.push(`Target entity is ${targetId}.`);
  if (proposed && reaches(proposed.points, cfg.trusted)) evidence.push(`The confidence is at or above confidence.trusted (${fmtSetting(cfg.trusted)}).`);

  if (targetId) extra.push("entity-id");
  const fired = new Set([...methods(chosen ?? best ?? {}), ...methods(proposed ?? bestType ?? {}), ...extra]);
  const method = METHOD_ORDER.filter((name) => fired.has(name)).join("+") || "none";

  return {
    domain: chosen?.id ?? null,
    type: proposed?.name ?? null,
    targetId,
    confidence: confidencePoints / 100,
    method,
    ambiguous,
    unclassified,
    state,
    supportingDomains: [...supporting].sort(),
    evidence,
  };
}
