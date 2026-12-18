// Edit a proposal before accepting it (FEAT-061). Pure: the relation choice the catalog allows for a pair
// of ends, the edge draft the form holds, and the queue item the change graph draws from that draft.
// Saving goes through the FEAT-060 edit operation; this module only builds what the form shows and sends.
import type { ReviewItem, ReviewNodeRef } from "./fixture.ts";

/** One catalog relation from GET /model. */
export interface CatalogRelation {
  type: string;
  from: string[];
  to: string[];
}

/** Relations the engine adds to every catalog, with the node kinds they join (03 · Relations). */
const ENGINE_RELATIONS: Record<string, { from: string; to: string }> = {
  DESCRIBES: { from: "note", to: "entity" },
  HAS_SOURCE: { from: "entity", to: "source" },
};

export interface RelationChoice {
  /** Relations allowed from the from-end to the to-end, in catalog order. */
  allowed: string[];
  /** Relations that are allowed only with the ends swapped. */
  reversed: string[];
  /** Set when an end is not an entity, so catalog relations cannot apply. */
  hint: string | null;
}

export interface EdgeDraft {
  type: string;
  from: ReviewNodeRef;
  to: ReviewNodeRef;
  state: "baseline" | "target";
  /** The edge's strength, or null when it is unrated: an empty field clears it (FEAT-070). */
  confidence: number | null;
  /** A note link's role (FEAT-072). The form shows it and does not change it. */
  role?: "primary" | "supporting";
}

function rec(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v !== "") : [];
}

/** The catalog relations in a GET /model body. Rows without a type or ends are left out. */
export function parseRelations(body: unknown): CatalogRelation[] {
  const rows = rec(body)?.relations;
  if (!Array.isArray(rows)) return [];
  const out: CatalogRelation[] = [];
  for (const entry of rows) {
    const row = rec(entry);
    const type = typeof row?.type === "string" ? row.type : "";
    const from = strings(row?.from);
    const to = strings(row?.to);
    if (type !== "" && from.length > 0 && to.length > 0) out.push({ type, from, to });
  }
  return out;
}

/** The table a node lives in, as the catalog names it: its type for an entity, Note or Source. */
function tableOf(n: ReviewNodeRef): string {
  return n.kind === "note" ? "Note" : n.kind === "source" ? "Source" : n.type;
}

function fits(type: string, relations: CatalogRelation[], from: ReviewNodeRef, to: ReviewNodeRef): boolean {
  const engine = ENGINE_RELATIONS[type];
  if (engine) return from.kind === engine.from && to.kind === engine.to;
  const rel = relations.find((r) => r.type === type);
  // A catalog relation may name Note or Source as an end (FEAT-071).
  if (!rel) return false;
  return rel.from.includes(tableOf(from)) && rel.to.includes(tableOf(to));
}

/** What the relation field offers for a pair of ends (AC-061.1 to AC-061.4). */
export function relationChoice(relations: CatalogRelation[], from: ReviewNodeRef, to: ReviewNodeRef): RelationChoice {
  const types = [...relations.map((r) => r.type), ...Object.keys(ENGINE_RELATIONS)];
  const allowed = types.filter((t) => fits(t, relations, from, to));
  const reversed = types.filter((t) => !allowed.includes(t) && fits(t, relations, to, from));
  let hint: string | null = null;
  const note = from.kind === "note" ? from : to.kind === "note" ? to : undefined;
  const source = from.kind === "source" ? from : to.kind === "source" ? to : undefined;
  if (note && allowed.every((t) => ENGINE_RELATIONS[t]))
    hint = `${note.title} is a note. A note links to an entity through DESCRIBES, or through a relation the catalog lists for Note; pick an entity for that end to use another relation.`;
  else if (source && allowed.length === 0) hint = `${source.title} is a source. Only relations the catalog lists for Source can use it.`;
  else if (from.layer === "working" || to.layer === "working") hint = "Catalog relations join two core nodes.";
  else if (allowed.length === 0) hint = `The model has no relation from ${from.type} to ${to.type}.`;
  return { allowed, reversed, hint };
}

/**
 * The draft the form starts from, or undefined when the item is not an edge with both ends named. A retire
 * has no values to edit (FEAT-072), so it has no draft either.
 */
export function edgeDraftOf(item: ReviewItem): EdgeDraft | undefined {
  if (item.kind !== "edge") return undefined;
  const p = item.proposal ?? {};
  if (p.retire === true) return undefined;
  const find = (id: unknown) => (typeof id === "string" ? (item.nodes ?? []).find((n) => n.id === id) : undefined);
  const from = find(p.from);
  const to = find(p.to);
  if (typeof p.type !== "string" || !from || !to) return undefined;
  const role = p.role === "primary" || p.role === "supporting" ? { role: p.role as EdgeDraft["role"] } : {};
  return { type: p.type, from, to, state: p.state === "target" ? "target" : "baseline", confidence: item.confidence, ...role };
}

/** Swap the ends (AC-061.4). The relation stays only when it still fits; otherwise the first allowed one is taken. */
export function swapEnds(draft: EdgeDraft, relations: CatalogRelation[]): EdgeDraft {
  const next = { ...draft, from: draft.to, to: draft.from };
  return withFittingType(next, relations);
}

/** Change one end (AC-061.3), keeping the relation when it still fits. */
export function withEnd(draft: EdgeDraft, end: "from" | "to", node: ReviewNodeRef, relations: CatalogRelation[]): EdgeDraft {
  return withFittingType({ ...draft, [end]: node }, relations);
}

function withFittingType(draft: EdgeDraft, relations: CatalogRelation[]): EdgeDraft {
  if (fits(draft.type, relations, draft.from, draft.to)) return draft;
  const first = relationChoice(relations, draft.from, draft.to).allowed[0];
  return first ? { ...draft, type: first } : draft;
}

export function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
}

/** True when the draft differs from what the item stores. */
export function isChanged(item: ReviewItem, draft: EdgeDraft): boolean {
  const start = edgeDraftOf(item);
  if (!start) return true;
  return (
    start.type !== draft.type ||
    start.from.id !== draft.from.id ||
    start.to.id !== draft.to.id ||
    start.state !== draft.state ||
    start.confidence !== draft.confidence
  );
}

/** True when the draft's relation fits its ends, so save may be pressed. */
export function isValid(draft: EdgeDraft, relations: CatalogRelation[]): boolean {
  return fits(draft.type, relations, draft.from, draft.to) && (draft.confidence === null || (draft.confidence >= 0 && draft.confidence <= 1));
}

/** The item as the edited draft would store it, for the change graph before save (AC-061.5). */
export function previewItem(item: ReviewItem, draft: EdgeDraft): ReviewItem {
  const nodes = [...(item.nodes ?? [])];
  for (const n of [draft.from, draft.to]) if (!nodes.some((x) => x.id === n.id)) nodes.push(n);
  return {
    ...item,
    confidence: draft.confidence,
    nodes,
    proposal: { ...(item.proposal ?? {}), type: draft.type, from: draft.from.id, to: draft.to.id, state: draft.state },
  };
}

/** The changed fields of an edge proposal, for the FEAT-060 edit operation. */
export function edgeEditBody(item: ReviewItem, draft: EdgeDraft): Record<string, unknown> {
  const start = edgeDraftOf(item);
  const body: Record<string, unknown> = {};
  if (!start || start.type !== draft.type) body.type = draft.type;
  if (!start || start.from.id !== draft.from.id) body.from = draft.from.id;
  if (!start || start.to.id !== draft.to.id) body.to = draft.to.id;
  if (!start || start.state !== draft.state) body.state = draft.state;
  if (!start || start.confidence !== draft.confidence) body.confidence = draft.confidence;
  return body;
}

/** A search hit from POST /search as a node the form can pick. */
export function nodeRefOfHit(hit: unknown): ReviewNodeRef | undefined {
  const row = rec(hit);
  if (!row || typeof row.id !== "string" || typeof row.title !== "string") return undefined;
  const s = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  return {
    id: row.id,
    kind: s(row.kind) ?? "entity",
    layer: s(row.layer) ?? "core",
    type: s(row.type) ?? "",
    domain: s(row.domain),
    state: s(row.state),
    title: row.title,
  };
}

/** A proposed node's editable values (FEAT-060 node edit: title, summary, state, confidence, props). */
export interface NodeDraft {
  title: string;
  summary: string;
  state: "baseline" | "target";
  /** The entity's relevance, or null when it is unrated: an empty field clears it (FEAT-070). */
  confidence: number | null;
  /** Typed properties with a plain value (text, number or yes/no). Other values are not offered. */
  props: Record<string, string | number | boolean>;
}

function plainProps(value: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(rec(value) ?? {})) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = v;
  }
  return out;
}

/** The draft the node form starts from, or undefined when the item is not a node proposal. */
export function nodeDraftOf(item: ReviewItem): NodeDraft | undefined {
  if (item.kind !== "node") return undefined;
  const p = item.proposal ?? {};
  return {
    title: typeof p.title === "string" ? p.title : (item.title ?? ""),
    summary: typeof p.summary === "string" ? p.summary : "",
    state: p.state === "target" ? "target" : "baseline",
    confidence: item.confidence,
    props: plainProps(p.props),
  };
}

/** A property value typed in the form, read as the kind of value it had. */
export function parseProp(before: string | number | boolean, typed: string): string | number | boolean {
  if (typeof before === "number") {
    const n = Number(typed);
    return typed.trim() !== "" && Number.isFinite(n) ? n : before;
  }
  if (typeof before === "boolean") return typed === "true";
  return typed;
}

/** The changed fields of a node proposal, for the FEAT-060 edit operation. `props` is sent whole. */
export function nodeEditBody(item: ReviewItem, draft: NodeDraft): Record<string, unknown> {
  const start = nodeDraftOf(item);
  const body: Record<string, unknown> = {};
  if (!start || start.title !== draft.title) body.title = draft.title;
  if (!start || start.summary !== draft.summary) body.summary = draft.summary;
  if (!start || start.state !== draft.state) body.state = draft.state;
  if (!start || start.confidence !== draft.confidence) body.confidence = draft.confidence;
  if (!start || JSON.stringify(start.props) !== JSON.stringify(draft.props)) {
    body.props = { ...(rec(item.proposal?.props) ?? {}), ...draft.props };
  }
  return body;
}

export function isNodeValid(draft: NodeDraft): boolean {
  return draft.title.trim() !== "" && (draft.confidence === null || (draft.confidence >= 0 && draft.confidence <= 1));
}

/** The item as the edited node draft would store it, for the panel before save. */
export function previewNodeItem(item: ReviewItem, draft: NodeDraft): ReviewItem {
  const props = { ...(rec(item.proposal?.props) ?? {}), ...draft.props };
  return {
    ...item,
    title: draft.title,
    confidence: draft.confidence,
    proposal: { ...(item.proposal ?? {}), title: draft.title, summary: draft.summary, state: draft.state, confidence: draft.confidence, props },
  };
}
