// The graph read for the Graph explorer (FEAT-051). A named query served by `POST /graph/query`
// (05: graph queries come only from the named, read-only catalog), with its own bound above the
// catalog's row limit, because the explorer draws the whole graph. It reads through the store's
// read methods only: no node or edge changes and no use count moves (AC-051.6).
import type { Store, StoredEdge, StoredNode } from "../store/index.ts";
import { EngineError } from "../errors.ts";

export const EXPLORER_QUERY = "explorer-graph";

/** The explorer's own bound: at most this many nodes and this many edges in one read. */
export const EXPLORER_NODE_BOUND = 5000;
export const EXPLORER_EDGE_BOUND = 20000;

export interface ExplorerRequest {
  /** Add the working layer (working items and their edges). Default false. */
  include_working?: boolean;
  /** Add target-state nodes and edges. Default false. */
  include_target?: boolean;
  /** Add note and source nodes with DESCRIBES and HAS_SOURCE edges. Default false. */
  include_notes?: boolean;
  /** A date (`YYYY-MM-DD`) or timestamp: the edges that held then, instead of the current ones. */
  as_of?: string;
}

export interface ExplorerNodeRow {
  element: "node";
  id: string;
  kind: StoredNode["kind"];
  layer: StoredNode["layer"];
  type: string;
  type_label: string | null;
  domain: string | null;
  state: StoredNode["state"];
  title: string;
  confidence: number | null;
  status: string | null;
  /** Vault path of a note, or the locator of a source; null for other nodes. */
  path: string | null;
}

export interface ExplorerEdgeRow {
  element: "edge";
  id: string;
  type: string;
  from: string;
  to: string;
  layer: StoredEdge["layer"];
  state: StoredEdge["state"];
  confidence: number | null;
  status: string | null;
  valid_from: string | null;
  valid_to: string | null;
}

export type ExplorerRow = ExplorerNodeRow | ExplorerEdgeRow;

export interface ExplorerResult {
  /** Node rows first (by id), then edge rows (by id). */
  rows: ExplorerRow[];
  /** Present when the bound cut the result. */
  truncated?: true;
}

export class ExplorerError extends EngineError<"bad-param"> {
  constructor(message: string) {
    super("bad-param", message, "bad-param");
    this.name = "ExplorerError";
  }
}

const FLAGS = ["include_working", "include_target", "include_notes"] as const;
const NOTE_EDGES = ["DESCRIBES", "HAS_SOURCE"];
/** Archived nodes are retired (03 · Retire versus delete); a promoted working item is archived too. */
const HIDDEN_NODE_STATUS = ["archived"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseExplorerRequest(params: Record<string, unknown>): ExplorerRequest {
  const known = new Set<string>([...FLAGS, "as_of"]);
  for (const k of Object.keys(params)) if (!known.has(k)) throw new ExplorerError(`Query "${EXPLORER_QUERY}" has no parameter "${k}".`);
  const out: ExplorerRequest = {};
  for (const flag of FLAGS) {
    const v = params[flag];
    if (v === undefined) continue;
    if (typeof v !== "boolean") throw new ExplorerError(`${flag} must be true or false.`);
    out[flag] = v;
  }
  if (params.as_of !== undefined) {
    const v = params.as_of;
    if (typeof v !== "string" || Number.isNaN(Date.parse(v))) throw new ExplorerError("as_of must be a date (YYYY-MM-DD) or an ISO 8601 timestamp.");
    out.as_of = v;
  }
  return out;
}

function pathOf(n: StoredNode): string | null {
  const v = n.kind === "note" ? n.props.path : n.kind === "source" ? n.props.locator : undefined;
  return typeof v === "string" && v !== "" ? v : null;
}

/** The instant an as-of value stands for: a bare date means the end of that day (UTC). */
function asOfInstant(asOf: string): number {
  return DATE.test(asOf) ? Date.parse(`${asOf}T23:59:59.999Z`) : Date.parse(asOf);
}

/** Whether an edge held at `instant`: started by then (or no start) and not yet ended. */
function heldAt(edge: StoredEdge, instant: number): boolean {
  const from = edge.valid_from === null ? null : Date.parse(edge.valid_from);
  const to = edge.valid_to === null ? null : Date.parse(edge.valid_to);
  return (from === null || Number.isNaN(from) || from <= instant) && (to === null || Number.isNaN(to) || to > instant);
}

/**
 * Read the graph the explorer draws. By default: core, baseline entities and the current,
 * non-rejected edges between them (AC-051.2, AC-051.3). When more nodes or edges than the bound
 * qualify, the best-connected nodes are kept and `truncated` says so (AC-051.5).
 */
export async function explorerGraph(store: Pick<Store, "graph">, request: ExplorerRequest = {}): Promise<ExplorerResult> {
  // The flags are store filters (B-1), so the read returns only what is shown. Props are read
  // only when notes and sources are shown, for their path.
  const instant = request.as_of === undefined ? undefined : asOfInstant(request.as_of);
  const [nodes, candidates] = await Promise.all([
    store.graph.findNodes(
      {
        excludeStatus: HIDDEN_NODE_STATUS,
        ...(request.include_working === true ? {} : { layer: "core" as const }),
        ...(request.include_target === true ? {} : { excludeState: "target" as const }),
        ...(request.include_notes === true ? {} : { kind: "entity" as const }),
      },
      { props: request.include_notes === true },
    ),
    store.graph.findEdges(
      {
        excludeStatus: ["rejected"],
        ...(instant === undefined ? { current: true } : {}),
        ...(request.include_working === true ? {} : { layer: "core" as const }),
        ...(request.include_target === true ? {} : { excludeState: "target" as const }),
        ...(request.include_notes === true ? {} : { excludeTypes: NOTE_EDGES }),
      },
      { props: false },
    ),
  ]);
  const ids = new Set(nodes.map((n) => n.id));
  let edges = candidates.filter((e) => ids.has(e.from) && ids.has(e.to) && (instant === undefined || heldAt(e, instant)));

  // The store returns both lists sorted by id, and every cut below keeps that order (C-11).
  let truncated = false;
  let kept = nodes;
  if (nodes.length > EXPLORER_NODE_BOUND) {
    truncated = true;
    const degree = new Map<string, number>();
    for (const e of edges) for (const end of [e.from, e.to]) degree.set(end, (degree.get(end) ?? 0) + 1);
    const keptIds = new Set(
      [...nodes]
        .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .slice(0, EXPLORER_NODE_BOUND)
        .map((n) => n.id),
    );
    kept = nodes.filter((n) => keptIds.has(n.id));
    edges = edges.filter((e) => keptIds.has(e.from) && keptIds.has(e.to));
  }
  if (edges.length > EXPLORER_EDGE_BOUND) {
    truncated = true;
    const keptIds = new Set(
      [...edges]
        .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .slice(0, EXPLORER_EDGE_BOUND)
        .map((e) => e.id),
    );
    edges = edges.filter((e) => keptIds.has(e.id));
  }

  const rows: ExplorerRow[] = [
    ...kept.map(
      (n): ExplorerNodeRow => ({
        element: "node",
        id: n.id,
        kind: n.kind,
        layer: n.layer,
        type: n.type,
        type_label: n.type_label,
        domain: n.domain,
        state: n.state,
        title: n.title,
        confidence: n.confidence,
        status: n.status,
        path: pathOf(n),
      }),
    ),
    ...edges.map(
      (e): ExplorerEdgeRow => ({
        element: "edge",
        id: e.id,
        type: e.type,
        from: e.from,
        to: e.to,
        layer: e.layer,
        state: e.state,
        confidence: e.confidence,
        status: e.status,
        valid_from: e.valid_from,
        valid_to: e.valid_to,
      }),
    ),
  ];
  return truncated ? { rows, truncated: true } : { rows };
}
