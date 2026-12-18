// GET /node/{id} and get_node (FEAT-016; 05 · Tool notes): a node with the notes that describe
// it, its sources and its other edges, under the same visibility rules as search (01 · Understand).
// Each edge carries its evidence and valid-from, and the type label and state of its other end (FEAT-063).
// Only current links unless history is asked for; a relation filter and paging per list (FEAT-074).
import type { EdgeFilter, Store, StoredNode } from "../store/index.ts";
import { ApiError } from "./errors.ts";

export interface NodeViewOptions {
  include_working?: boolean;
  include_target?: boolean;
  /** Also return closed links: edges with a `valid_to` (FEAT-074). */
  include_history?: boolean;
  /** Only links of this relation: DESCRIBES gives the note links, HAS_SOURCE the source links (FEAT-074). */
  relation?: string;
  /** Per list, after the stable sort: skip `offset` rows, then return at most `limit` (FEAT-074). */
  limit?: number;
  offset?: number;
  /** `minimum_confidence.search_flag`: core edges rated below it are returned flagged. Unrated edges are not flagged (FEAT-070). */
  flagBelow: number;
}

export interface NodeView {
  node: StoredNode;
  notes: {
    id: string;
    title: string;
    path: string | null;
    role: string | null;
    /** The note's DESCRIBES edge, so a change to the link can be proposed by ID (FEAT-074). */
    edge_id: string;
    confidence: number | null;
    valid_from: string | null;
    valid_to: string | null;
  }[];
  sources: { id: string; title: string; source_kind: string | null; locator: string | null; direction: string | null }[];
  edges: {
    id: string;
    type: string;
    direction: "out" | "in";
    layer: "core" | "working";
    state: "baseline" | "target" | null;
    confidence: number | null;
    flagged: boolean;
    status: string | null;
    /** A note link's role on a DESCRIBES edge; null on other relations (FEAT-074). */
    role: string | null;
    /** Vault paths or source locators that support the edge (FEAT-063). */
    evidence: string[];
    valid_from: string | null;
    /** When the edge stopped holding; only `include_history` returns closed edges (FEAT-074). */
    valid_to: string | null;
    /** The edge this one replaced, and the edge that replaced this one (FEAT-070). */
    replaces: string | null;
    superseded_by: string | null;
    node: {
      id: string;
      kind: StoredNode["kind"];
      layer: StoredNode["layer"];
      type: string;
      type_label: string | null;
      title: string;
      domain: string | null;
      state: StoredNode["state"];
      /** A note's vault path, when the other end is a note (FEAT-071). */
      path?: string | null;
      /** A source's kind and locator, when the other end is a source (FEAT-071). */
      source_kind?: string | null;
      locator?: string | null;
    };
  }[];
  /** Rows per list after the visibility rules and the relation filter, before paging (FEAT-074). */
  totals: { notes: number; sources: number; edges: number };
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);

export async function nodeView(store: Store, id: string, options: NodeViewOptions): Promise<NodeView> {
  const filter: EdgeFilter = { ...(options.include_history ? {} : { current: true }), ...(options.relation !== undefined ? { type: options.relation } : {}) };
  // The node and its edges both ways, read side by side through the store (B-10).
  const [node, out, inbound] = await Promise.all([store.graph.getNode(id), store.graph.findEdges({ ...filter, from: id }), store.graph.findEdges({ ...filter, to: id })]);
  if (!node) throw new ApiError("not-found", `There is no node ${id}.`);
  const rows = [
    ...out.map((e) => ({ ...e, other: e.to, direction: "out" as const })),
    ...inbound.map((e) => ({ ...e, other: e.from, direction: "in" as const })),
  ];
  const others = new Map((await store.graph.getNodes([...new Set(rows.map((r) => r.other as string))])).map((n) => [n.id, n]));
  const shown = (layer: unknown, st: unknown) => (options.include_working || layer !== "working") && (options.include_target || st !== "target");

  const notes: NodeView["notes"] = [];
  const sources: NodeView["sources"] = [];
  const edges: NodeView["edges"] = [];
  const sorted = [...rows].sort((a, b) => String(a.type).localeCompare(String(b.type)) || String(a.other).localeCompare(String(b.other)) || String(a.id).localeCompare(String(b.id)));
  for (const r of sorted) {
    const other = others.get(r.other as string);
    if (!other || !shown(r.layer, r.state) || !shown(other.layer, other.state)) continue;
    const props = r.props;
    if (r.type === "DESCRIBES" && r.direction === "in") {
      notes.push({
        id: other.id,
        title: other.title,
        path: str(other.props.path),
        role: str(props.role),
        edge_id: r.id,
        confidence: num(r.confidence),
        valid_from: r.valid_from,
        valid_to: r.valid_to,
      });
    } else if (r.type === "HAS_SOURCE" && r.direction === "out") {
      sources.push({ id: other.id, title: other.title, source_kind: str(other.props.source_kind), locator: str(other.props.locator), direction: str(props.direction) });
    } else {
      const confidence = num(r.confidence);
      edges.push({
        id: r.id as string,
        type: r.type as string,
        direction: r.direction as "out" | "in",
        layer: r.layer as "core" | "working",
        state: (r.state as "baseline" | "target" | null) ?? null,
        confidence,
        flagged: r.layer === "core" && confidence !== null && confidence < options.flagBelow,
        status: str(r.status),
        role: str(props.role),
        evidence: r.evidence,
        valid_from: r.valid_from,
        valid_to: r.valid_to,
        replaces: str(props.replaces),
        superseded_by: str(props.superseded_by),
        node: {
          id: other.id,
          kind: other.kind,
          layer: other.layer,
          type: other.type,
          type_label: other.type_label,
          title: other.title,
          domain: other.domain,
          state: other.state,
          ...(other.kind === "note" ? { path: str(other.props.path) } : {}),
          ...(other.kind === "source" ? { source_kind: str(other.props.source_kind), locator: str(other.props.locator) } : {}),
        },
      });
    }
  }
  const start = options.offset ?? 0;
  const page = <T>(list: T[]): T[] => list.slice(start, options.limit === undefined ? undefined : start + options.limit);
  return { node, notes: page(notes), sources: page(sources), edges: page(edges), totals: { notes: notes.length, sources: sources.length, edges: edges.length } };
}
