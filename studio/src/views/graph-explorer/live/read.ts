// The live graph read (FEAT-051): caid's `explorer-graph` named query plus the model, mapped to
// the explorer's `ExplorerGraph`. Pure mapping, so it is tested without caid.
import type { CaidCall } from "../../../caid/browser.ts";
import type { ExplorerDomain, ExplorerEdge, ExplorerGraph, ExplorerNode, NodeKind } from "../graph.ts";

export const EXPLORER_QUERY = "explorer-graph";
/** The whole read: the Studio filters working items, target elements, notes and sources itself (FEAT-052). */
export const EXPLORER_PARAMS = { include_working: true, include_target: true, include_notes: true } as const;
const ENGINE_RELATIONS = new Set(["DESCRIBES", "HAS_SOURCE"]);
/** Domain of a node that has none and touches no node with one. */
export const NO_DOMAIN: ExplorerDomain = { id: "unplaced", label: "No domain" };

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | undefined => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : undefined);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** An ISO timestamp as its date, or null. */
function day(v: unknown): string | null {
  const s = str(v);
  return s === "" ? null : s.slice(0, 10);
}

export interface ModelInfo {
  domains: ExplorerDomain[];
  /** Type name to label. */
  typeLabels: Map<string, string>;
  /** Relation type to vocabulary term (null when unmapped). */
  terms: Map<string, string | null>;
}

/** The parts of `GET /model` the explorer uses. */
export function readModel(body: unknown): ModelInfo {
  const model = rec(body);
  const domains = list(model?.domains).flatMap((raw) => {
    const row = rec(raw);
    const id = str(row?.id);
    return id === "" ? [] : [{ id, label: str(row?.title) || id }];
  });
  const typeLabels = new Map<string, string>();
  for (const raw of list(model?.types)) {
    const row = rec(raw);
    const name = str(row?.name);
    if (name !== "") typeLabels.set(name, str(row?.label) || name);
  }
  const terms = new Map<string, string | null>();
  for (const raw of list(model?.relations)) {
    const row = rec(raw);
    const type = str(row?.type);
    if (type !== "") terms.set(type, str(row?.vocabulary) || null);
  }
  return { domains, typeLabels, terms };
}

/** Map the rows of `explorer-graph` to the explorer's graph. */
export function toExplorerGraph(model: ModelInfo, answer: unknown): ExplorerGraph {
  const body = rec(answer);
  const rows = list(body?.rows).flatMap((raw) => (rec(raw) ? [rec(raw)!] : []));
  const nodeRows = rows.filter((r) => r.element === "node" && str(r.id) !== "");
  const edgeRows = rows.filter((r) => r.element === "edge" && str(r.id) !== "");

  const own = new Map(nodeRows.map((r) => [str(r.id), str(r.domain)]));
  // A working item or a note without a domain takes the domain of a node it touches. A source has
  // no domain and stays under No domain, however many domains it is related to (FEAT-071).
  const sources = new Set(nodeRows.filter((r) => r.kind === "source" && r.layer !== "working").map((r) => str(r.id)));
  const borrowed = new Map<string, string>();
  for (const e of edgeRows) {
    const [from, to] = [str(e.from), str(e.to)];
    if (own.get(from) === "" && !sources.has(from) && !borrowed.has(from) && own.get(to)) borrowed.set(from, own.get(to)!);
    if (own.get(to) === "" && !sources.has(to) && !borrowed.has(to) && own.get(from)) borrowed.set(to, own.get(from)!);
  }

  let unplaced = false;
  const nodes: ExplorerNode[] = nodeRows.map((r) => {
    const id = str(r.id);
    const layer = r.layer === "working" ? "working" : "core";
    const kind: NodeKind = layer === "working" ? "working" : r.kind === "note" ? "note" : r.kind === "source" ? "source" : "entity";
    const typeName = str(r.type);
    const type =
      kind === "working" ? "Working item" : kind === "note" ? "Note" : kind === "source" ? "Source" : str(r.type_label) || model.typeLabels.get(typeName) || typeName;
    let domain = own.get(id) || borrowed.get(id) || "";
    if (domain === "") {
      domain = NO_DOMAIN.id;
      unplaced = true;
    }
    const path = str(r.path);
    return {
      id,
      title: str(r.title) || id,
      kind,
      layer,
      type,
      domain,
      state: r.state === "target" ? "target" : "baseline",
      ...(path !== "" ? { path } : {}),
      confidence: typeof r.confidence === "number" ? r.confidence : null,
      status: str(r.status) || null,
    };
  });

  const edges: ExplorerEdge[] = edgeRows.map((r) => {
    const relation = str(r.type);
    const layer = r.layer === "working" ? "working" : "core";
    // FEAT-070: a missing confidence is unrated, not 1.
    const confidence = typeof r.confidence === "number" ? r.confidence : null;
    return {
      id: str(r.id),
      from: str(r.from),
      to: str(r.to),
      relation,
      term: layer === "working" ? null : ENGINE_RELATIONS.has(relation) ? "engine" : (model.terms.get(relation) ?? null),
      layer,
      state: r.state === "target" ? "target" : "baseline",
      confidence,
      // Only the status makes an edge proposed; a weak current edge is still current (D53, AC-062.11).
      status: r.status === "proposed" ? "proposed" : "confirmed",
      validFrom: day(r.valid_from),
      validTo: day(r.valid_to),
    };
  });

  // Domains in the model's order, plus any a node names that the model does not declare.
  const domains = [...model.domains];
  const known = new Set(domains.map((d) => d.id));
  for (const n of nodes) {
    if (known.has(n.domain) || n.domain === NO_DOMAIN.id) continue;
    known.add(n.domain);
    domains.push({ id: n.domain, label: n.domain });
  }
  if (unplaced) domains.push(NO_DOMAIN);
  return { domains, nodes, edges, truncated: body?.truncated === true };
}

/**
 * Read the live graph from caid (FEAT-051): the model, then the named query. With `asOf`
 * (`YYYY-MM-DD`, the end of that day in UTC) caid returns the edges that held then (AC-052.3).
 */
export async function loadExplorerGraph(call: CaidCall, asOf?: string | null): Promise<ExplorerGraph> {
  const model = readModel(await call("GET", "/model"));
  const params = asOf ? { ...EXPLORER_PARAMS, as_of: asOf } : EXPLORER_PARAMS;
  const answer = await call("POST", "/graph/query", { name: EXPLORER_QUERY, params });
  const graph = toExplorerGraph(model, answer);
  const lowConfidence = await call("GET", "/workspace").then(explorerMinimum, () => undefined);
  return lowConfidence !== undefined ? { ...graph, lowConfidence } : graph;
}

/** The workspace's `minimum_confidence.explorer` from `GET /workspace` (FEAT-070), when caid reports it. */
export function explorerMinimum(body: unknown): number | undefined {
  const min = (body as { minimum_confidence?: { explorer?: unknown } } | null)?.minimum_confidence?.explorer;
  return typeof min === "number" && min >= 0 && min <= 1 ? min : undefined;
}
