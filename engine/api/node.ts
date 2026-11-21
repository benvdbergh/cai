// GET /node/{id} and get_node (FEAT-016; 05 · Tool notes): a node with the notes that describe
// it, its sources and its other edges, under the same visibility rules as search (01 · Understand).
import type { Store, StoredNode } from "../store/index.ts";
import { ApiError } from "./errors.ts";

export interface NodeViewOptions {
  include_working?: boolean;
  include_target?: boolean;
  /** `confidence.trusted`: edges below it are returned flagged. */
  trusted: number;
}

export interface NodeView {
  node: StoredNode;
  notes: { id: string; title: string; path: string | null; role: string | null }[];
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
    node: { id: string; kind: StoredNode["kind"]; layer: StoredNode["layer"]; type: string; title: string; domain: string | null };
  }[];
}

// A fixed read-only statement over the generic projection; parameters only, no text built from input.
const EDGES = [
  "MATCH (a:Node {id: $id})-[e:Edge]->(b:Node)",
  "RETURN e.id AS id, e.type AS type, e.layer AS layer, e.state AS state, e.confidence AS confidence, e.status AS status, e.props AS props, b.id AS other, 'out' AS direction",
  "UNION ALL",
  "MATCH (a:Node {id: $id})<-[e:Edge]-(b:Node)",
  "RETURN e.id AS id, e.type AS type, e.layer AS layer, e.state AS state, e.confidence AS confidence, e.status AS status, e.props AS props, b.id AS other, 'in' AS direction",
].join("\n");

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

export async function nodeView(store: Store, id: string, options: NodeViewOptions): Promise<NodeView> {
  const node = await store.graph.getNode(id);
  if (!node) throw new ApiError("not-found", `There is no node ${id}.`);
  const rows = await store.graph.readQuery(EDGES, { id });
  const others = new Map((await store.graph.getNodes([...new Set(rows.map((r) => r.other as string))])).map((n) => [n.id, n]));
  const shown = (layer: unknown, st: unknown) => (options.include_working || layer !== "working") && (options.include_target || st !== "target");

  const view: NodeView = { node, notes: [], sources: [], edges: [] };
  const sorted = [...rows].sort((a, b) => String(a.type).localeCompare(String(b.type)) || String(a.other).localeCompare(String(b.other)) || String(a.id).localeCompare(String(b.id)));
  for (const r of sorted) {
    const other = others.get(r.other as string);
    if (!other || !shown(r.layer, r.state) || !shown(other.layer, other.state)) continue;
    const props = typeof r.props === "string" && r.props !== "" ? (JSON.parse(r.props) as Record<string, unknown>) : {};
    if (r.type === "DESCRIBES" && r.direction === "in") {
      view.notes.push({ id: other.id, title: other.title, path: str(other.props.path), role: str(props.role) });
    } else if (r.type === "HAS_SOURCE" && r.direction === "out") {
      view.sources.push({ id: other.id, title: other.title, source_kind: str(other.props.source_kind), locator: str(other.props.locator), direction: str(props.direction) });
    } else {
      const confidence = typeof r.confidence === "number" ? r.confidence : null;
      view.edges.push({
        id: r.id as string,
        type: r.type as string,
        direction: r.direction as "out" | "in",
        layer: r.layer as "core" | "working",
        state: (r.state as "baseline" | "target" | null) ?? null,
        confidence,
        flagged: r.layer === "core" && confidence !== null && confidence < options.trusted,
        status: str(r.status),
        node: { id: other.id, kind: other.kind, layer: other.layer, type: other.type, title: other.title, domain: other.domain },
      });
    }
  }
  return view;
}
