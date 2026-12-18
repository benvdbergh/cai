/**
 * What the shared detail panel shows (FEAT-063), and the adapter from `GET /node/{id}` with
 * `GET /model`. The Graph explorer builds the same shape from its own graph.
 */
import { CaidError, type CaidCall } from "../../caid/browser.ts";
import { readModelLabels, termOf, toNodeView, type EdgeView, type ModelLabels, type NodeView } from "../model.ts";

export type Direction = "out" | "in";

export interface DetailEdge extends EdgeView {
  direction: Direction;
  /** The node at the other end. */
  other: NodeView;
  /** Null when the read does not carry evidence (AC-063.14). */
  evidence: readonly string[] | null;
  /** ISO date or timestamp, or null when unknown. */
  validFrom: string | null;
  /** When the edge stopped holding. Null or absent while it is current; the panel's read returns only current edges (FEAT-074). */
  validTo?: string | null;
  /** The edge this one replaced, and the edge that replaced it (FEAT-070). Null when there is none or the read does not say. */
  replaces?: string | null;
  supersededBy?: string | null;
}

export interface DetailNote {
  id: string;
  title: string;
  path: string | null;
  primary: boolean;
}

export interface DetailSource {
  id: string;
  title: string;
  locator: string | null;
}

export interface NodeDetail {
  node: NodeView;
  summary: string | null;
  /** Number of evidence paths on the node; null when the read does not say. */
  evidenceCount: number | null;
  edges: DetailEdge[];
  notes: DetailNote[];
  sources: DetailSource[];
  /** How each vocabulary term reads, for the edge detail. */
  readings: ReadonlyMap<string, string>;
}

export interface EdgeGroup {
  direction: Direction;
  relation: string;
  rows: DetailEdge[];
}

export function directionLabel(direction: Direction): string {
  return direction === "out" ? "Outgoing" : "Incoming";
}

/** Outgoing before incoming, then by relation; in a group, the strongest edge first. */
export function groupEdges(edges: readonly DetailEdge[]): EdgeGroup[] {
  const groups = new Map<string, EdgeGroup>();
  for (const edge of edges) {
    const key = `${edge.direction} ${edge.relation}`;
    const group = groups.get(key) ?? { direction: edge.direction, relation: edge.relation, rows: [] };
    group.rows.push(edge);
    groups.set(key, group);
  }
  const sorted = [...groups.values()].sort(
    (a, b) => (a.direction === b.direction ? 0 : a.direction === "out" ? -1 : 1) || a.relation.localeCompare(b.relation),
  );
  for (const group of sorted) {
    group.rows.sort(
      (a, b) => (b.confidence ?? 0) - (a.confidence ?? 0) || a.other.title.localeCompare(b.other.title) || a.other.id.localeCompare(b.other.id),
    );
  }
  return sorted;
}

/** The note Open note opens: the primary one, the only one, or "pick" when the user must choose (AC-063.9). */
export function noteToOpen(notes: readonly DetailNote[]): DetailNote | "pick" | null {
  const primary = notes.find((note) => note.primary && note.path);
  if (primary) return primary;
  const openable = notes.filter((note) => note.path);
  if (openable.length === 0) return null;
  return openable.length === 1 ? openable[0]! : "pick";
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | undefined => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : undefined);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Map `GET /node/{id}` to the panel's shape, with labels from `GET /model`. */
export function fromNodeRead(body: unknown, labels: ModelLabels): NodeDetail | null {
  const read = rec(body);
  const raw = rec(read?.node);
  if (!raw || str(raw.id) === "") return null;
  const node = toNodeView(raw, labels);
  const edges: DetailEdge[] = list(read?.edges).flatMap((value) => {
    const row = rec(value);
    const other = rec(row?.node);
    if (!row || !other) return [];
    const direction: Direction = row.direction === "in" ? "in" : "out";
    const relation = str(row.type);
    const layer = row.layer === "working" ? "working" : "core";
    const otherView = toNodeView(other, labels);
    return [
      {
        id: str(row.id),
        relation,
        term: layer === "working" ? null : termOf(relation, labels),
        from: direction === "out" ? node.id : otherView.id,
        to: direction === "out" ? otherView.id : node.id,
        layer,
        state: row.state === "target" ? "target" : "baseline",
        status: str(row.status) || null,
        confidence: typeof row.confidence === "number" ? row.confidence : null,
        direction,
        other: otherView,
        evidence: Array.isArray(row.evidence) ? row.evidence.filter((item): item is string => typeof item === "string") : null,
        validFrom: str(row.valid_from) || null,
        validTo: str(row.valid_to) || null,
        replaces: str(row.replaces) || null,
        supersededBy: str(row.superseded_by) || null,
      },
    ];
  });
  const notes: DetailNote[] = list(read?.notes).flatMap((value) => {
    const row = rec(value);
    const id = str(row?.id);
    return id === "" ? [] : [{ id, title: str(row?.title) || id, path: str(row?.path) || null, primary: row?.role === "primary" }];
  });
  const sources: DetailSource[] = list(read?.sources).flatMap((value) => {
    const row = rec(value);
    const id = str(row?.id);
    return id === "" ? [] : [{ id, title: str(row?.title) || id, locator: str(row?.locator) || null }];
  });
  return {
    node,
    summary: str(raw.summary) || null,
    evidenceCount: Array.isArray(raw.evidence) ? raw.evidence.length : null,
    edges,
    notes: notes.sort((a, b) => Number(b.primary) - Number(a.primary) || a.title.localeCompare(b.title)),
    sources,
    readings: labels.readings,
  };
}

export function nodeReadPath(id: string, options: { include_working?: boolean; include_target?: boolean } = {}): string {
  const query = new URLSearchParams();
  if (options.include_working) query.set("include_working", "true");
  if (options.include_target) query.set("include_target", "true");
  const text = query.toString();
  return `/node/${encodeURIComponent(id)}${text === "" ? "" : `?${text}`}`;
}

export type NodeDetailLoad = { found: true; detail: NodeDetail } | { found: false; id: string };

/**
 * Read one node for the panel: `GET /node/{id}` and `GET /model` side by side. A node caid does
 * not find is not an error: the panel says so (AC-063.12).
 */
export async function loadNodeDetail(
  call: CaidCall,
  id: string,
  options: { include_working?: boolean; include_target?: boolean } = {},
): Promise<NodeDetailLoad> {
  const [model, read] = await Promise.all([
    call("GET", "/model"),
    call("GET", nodeReadPath(id, options)).catch((error: unknown) => {
      if (error instanceof CaidError && error.status === 404) return null;
      throw error;
    }),
  ]);
  const detail = read === null ? null : fromNodeRead(read, readModelLabels(model));
  return detail ? { found: true, detail } : { found: false, id };
}
