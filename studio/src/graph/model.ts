/**
 * The view model of every graph drawing and list (FEAT-062): one node shape and one edge shape,
 * mapped from caid's reads. The explorer graph, `GET /node/{id}`, the review queue's node
 * references, `domain-tree` and a viewpoint run all name their columns the same way, so one
 * mapper reads each of them. Labels and titles come from `GET /model`.
 */

/** Entity: a typed core element. Working: a working-layer item. Note and source: NOTE- and SRC- nodes. */
export type NodeKind = "entity" | "note" | "source" | "working";
export type Layer = "core" | "working";
/** Baseline is how things are; target is planned (03 · State). */
export type ElementState = "baseline" | "target";
/** How a change graph marks an item (02 principle 2). "removed" also stands for retired. */
export type ChangeTone = "added" | "changed" | "removed" | "unchanged";

export interface NodeView {
  id: string;
  /** The title, or the ID when caid names none (02 principle 6). */
  title: string;
  /** False when `title` is the ID fallback. */
  named: boolean;
  typeLabel: string;
  /** Domain ID, or null when the node has none. */
  domain: string | null;
  /** The domain's title, else its ID, else "No domain". */
  domainTitle: string;
  kind: NodeKind;
  layer: Layer;
  state: ElementState;
  status: string | null;
  confidence: number | null;
  /** A source's kind, such as web or dashboard (FEAT-071). A source has no type or domain, so cards show this instead. */
  sourceKind?: string;
  change?: ChangeTone;
  /** A short text mark that the host view adds, such as "chosen". */
  badge?: string;
}

export interface EdgeView {
  id: string;
  /** The company's relation name, such as OWNED_BY. */
  relation: string;
  /** The vocabulary term, or null when the relation is unmapped. */
  term: string | null;
  from: string;
  to: string;
  layer: Layer;
  state: ElementState;
  status: string | null;
  confidence: number | null;
  change?: ChangeTone;
  /** A short note on the line, such as `0.45 → 0.58`. */
  note?: string;
}

/** The parts of `GET /model` that name things. */
export interface ModelLabels {
  /** Type name to label. */
  typeLabels: ReadonlyMap<string, string>;
  /** Domain ID to title. */
  domainTitles: ReadonlyMap<string, string>;
  /** Relation type to vocabulary term (null when unmapped). */
  terms: ReadonlyMap<string, string | null>;
  /** Vocabulary term to how it reads, such as "is part of". */
  readings: ReadonlyMap<string, string>;
}

export const EMPTY_LABELS: ModelLabels = { typeLabels: new Map(), domainTitles: new Map(), terms: new Map(), readings: new Map() };
export const NO_DOMAIN_LABEL = "No domain";
/** DESCRIBES and HAS_SOURCE are the engine's own relations: no vocabulary term applies. */
export const ENGINE_RELATIONS: ReadonlySet<string> = new Set(["DESCRIBES", "HAS_SOURCE"]);

const KIND_TYPE_LABEL: Record<Exclude<NodeKind, "entity">, string> = { note: "Note", source: "Source", working: "Working item" };

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | undefined => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : undefined);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function readModelLabels(body: unknown): ModelLabels {
  const model = rec(body);
  const typeLabels = new Map<string, string>();
  for (const raw of list(model?.types)) {
    const name = str(rec(raw)?.name);
    if (name !== "") typeLabels.set(name, str(rec(raw)?.label) || name);
  }
  const domainTitles = new Map<string, string>();
  for (const raw of list(model?.domains)) {
    const id = str(rec(raw)?.id);
    if (id !== "") domainTitles.set(id, str(rec(raw)?.title) || id);
  }
  const terms = new Map<string, string | null>();
  for (const raw of list(model?.relations)) {
    const type = str(rec(raw)?.type);
    if (type !== "") terms.set(type, str(rec(raw)?.vocabulary) || null);
  }
  const readings = new Map<string, string>();
  for (const raw of list(model?.vocabulary)) {
    const term = str(rec(raw)?.term);
    const reads = str(rec(raw)?.reads_as);
    if (term !== "" && reads !== "") readings.set(term, reads);
  }
  return { typeLabels, domainTitles, terms, readings };
}

export function domainTitle(domain: string | null, labels: ModelLabels): string {
  if (!domain) return NO_DOMAIN_LABEL;
  return labels.domainTitles.get(domain) ?? domain;
}

function kindOf(row: Rec): NodeKind {
  if (row.layer === "working") return "working";
  if (row.kind === "note" || row.kind === "source") return row.kind;
  return "entity";
}

/** Map one node row of any read in the FEAT-062 audit. */
export function toNodeView(raw: unknown, labels: ModelLabels, change?: ChangeTone): NodeView {
  const row = rec(raw) ?? {};
  const id = str(row.id);
  const title = str(row.title);
  const kind = kindOf(row);
  const type = str(row.type);
  const typeLabel = str(row.type_label) || labels.typeLabels.get(type) || (kind === "entity" ? type : KIND_TYPE_LABEL[kind]) || type;
  const domain = str(row.domain) || null;
  return {
    id,
    title: title || id,
    named: title !== "",
    typeLabel,
    domain,
    domainTitle: domainTitle(domain, labels),
    kind,
    layer: row.layer === "working" ? "working" : "core",
    state: row.state === "target" ? "target" : "baseline",
    status: str(row.status) || null,
    confidence: num(row.confidence),
    ...(kind === "source" && sourceKindOf(row) !== "" ? { sourceKind: sourceKindOf(row) } : {}),
    ...(change ? { change } : {}),
  };
}

/** A source's kind: top level on an edge's other end and a review node, under `props` on `GET /node`'s own node. */
function sourceKindOf(row: Record<string, unknown>): string {
  return str(row.source_kind) || str(rec(row.props)?.source_kind);
}

/** The line under a node's title: type and domain, or for a source its kind (FEAT-071). */
export function nodeSubtitle(node: NodeView): string {
  if (node.kind === "source") return node.sourceKind ? `Source · ${node.sourceKind}` : "Source";
  return `${node.typeLabel} · ${node.domainTitle}`;
}

/** The vocabulary term of a relation: null when unmapped, and for the engine's own relations. */
export function termOf(relation: string, labels: ModelLabels): string | null {
  if (ENGINE_RELATIONS.has(relation)) return null;
  return labels.terms.get(relation) ?? null;
}

/** Map one edge row with `type`, `from` and `to` (the explorer graph, a viewpoint run). */
export function toEdgeView(raw: unknown, labels: ModelLabels, change?: ChangeTone): EdgeView {
  const row = rec(raw) ?? {};
  const relation = str(row.type) || str(row.relation);
  const layer = row.layer === "working" ? "working" : "core";
  return {
    id: str(row.id),
    relation,
    term: layer === "working" ? null : termOf(relation, labels),
    from: str(row.from),
    to: str(row.to),
    layer,
    state: row.state === "target" ? "target" : "baseline",
    status: str(row.status) || null,
    confidence: num(row.confidence),
    ...(change ? { change } : {}),
  };
}
