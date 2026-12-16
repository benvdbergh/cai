// Node lifecycle (03 · Lifecycle; 01 · Autonomy levels): create a core entity and retire a node.
// Retire is the normal removal: the node keeps its row with status deprecated or archived, and
// its current edges are closed (superseded without a successor). Hard delete is not here.
import type { ModelLoadResult } from "../model/load.ts";
import { computePriority } from "../search/rank.ts";
import { PROPOSED, type State, type Store, type StoredNode } from "../store/index.ts";
import { closeEdge, EdgeError } from "./edges.ts";
import { mintId } from "./ids.ts";
import type { GraphSettings } from "./settings.ts";

export interface CreateEntityRequest {
  type: string;
  title: string;
  summary?: string;
  state?: State;
  /** The entity's relevance, from 0 to 1. Left out or null: unrated (FEAT-070). */
  confidence?: number | null;
  evidence?: string[];
  props?: Record<string, unknown>;
  created_by?: string;
  /** True: the node is a proposal that waits for a person (FEAT-060). */
  propose?: boolean;
}

/** Create a core entity of a declared type (02 · Domains: add an entity). It has no note until one links to it. */
export async function createEntity(store: Store, model: ModelLoadResult, _settings: GraphSettings, request: CreateEntityRequest): Promise<{ node_id: string; proposed?: true }> {
  const type = model.types.find((t) => t.name === request.type);
  if (!type) throw new EdgeError("unknown-type", `Type "${request.type}" is not declared in the model.`);
  const title = request.title.trim();
  if (title === "") throw new EdgeError("bad-request", "A node needs a title.");
  // FEAT-070: confidence is the entity's relevance. Left out, the entity is unrated; there is no floor.
  const confidence = request.confidence ?? null;
  if (confidence !== null && !(typeof confidence === "number" && confidence >= 0 && confidence <= 1)) throw new EdgeError("bad-request", "confidence must be from 0 to 1, or left out.");
  const at = new Date().toISOString();
  const id = mintId(type.prefix);
  await store.graph.writeNode({
    id,
    kind: "entity",
    layer: "core",
    type: type.name,
    state: request.state ?? "baseline",
    title,
    summary: request.summary,
    evidence: request.evidence ?? [],
    ...(confidence !== null ? { confidence } : {}),
    status: request.propose ? PROPOSED : "active",
    created_by: request.created_by,
    created_at: at,
    last_modified: at,
    use_count: 0,
    priority: computePriority({ layer: "core", last_seen: null, last_modified: at, use_count: 0 }, undefined, new Date(at)),
    props: request.props,
  });
  return request.propose ? { node_id: id, proposed: true } : { node_id: id };
}

export interface CreateSourceRequest {
  title: string;
  /** What the external location is, such as web, dashboard or confluence. */
  source_kind: string;
  /** Where it is: a URL. Two sources are the same when their locators match exactly after trimming (FEAT-071). */
  locator: string;
  summary?: string;
  evidence?: string[];
  created_by?: string;
  /** True: the source is a proposal that waits for a person (an agent at `core.write` propose). */
  propose?: boolean;
}

export interface CreateSourceResult {
  node_id: string;
  /** True when the source waits in the review queue as a proposal. */
  proposed?: true;
  /** True when a source with this locator, current or an open proposal, already existed and nothing was created. */
  existing?: true;
}

/**
 * Create a source node for an external location (FEAT-071). A source has no domain and no confidence
 * (FEAT-070). A source with the same locator, current or in an open proposal, is returned instead.
 */
export async function createSource(store: Store, request: CreateSourceRequest): Promise<CreateSourceResult> {
  const title = request.title.trim();
  const locator = request.locator.trim();
  const sourceKind = request.source_kind.trim();
  if (title === "") throw new EdgeError("bad-request", "A source needs a title.");
  if (locator === "") throw new EdgeError("bad-request", "A source needs a locator, such as a URL.");
  if (sourceKind === "") throw new EdgeError("bad-request", "A source needs a source kind.");
  return store.graph.atomic(async () => {
    const same = await findSourceByLocator(store, locator);
    if (same) return { node_id: same.id, existing: true as const, ...(same.status === PROPOSED ? { proposed: true as const } : {}) };
    const at = new Date().toISOString();
    const id = mintId("SRC");
    await store.graph.writeNode({
      id,
      kind: "source",
      layer: "core",
      title,
      summary: request.summary,
      evidence: request.evidence ?? [],
      status: request.propose ? PROPOSED : "active",
      created_by: request.created_by,
      created_at: at,
      last_modified: at,
      use_count: 0,
      priority: computePriority({ layer: "core", last_seen: null, last_modified: at, use_count: 0 }, undefined, new Date(at)),
      source: { source_kind: sourceKind, locator },
    });
    return request.propose ? { node_id: id, proposed: true as const } : { node_id: id };
  });
}

/** The current or openly proposed source at this locator (exact match after trimming), if any. */
export async function findSourceByLocator(store: Store, locator: string): Promise<StoredNode | undefined> {
  const want = locator.trim();
  const sources = await store.graph.findNodes({ kind: "source", proposals: "include", propsContainsAny: [want] });
  return sources.find((n) => (n.status === null || n.status === "active" || n.status === PROPOSED) && typeof n.props.locator === "string" && n.props.locator.trim() === want);
}

export type RetireStatus = "deprecated" | "archived";

export interface RetireResult {
  id: string;
  status: RetireStatus;
  /** Current edges closed because the node retired. */
  closed_edges: string[];
}

/** Retire a core entity (03 · Retire versus delete): set its status and close its current edges. */
export async function retireNode(store: Store, id: string, status: RetireStatus = "deprecated", at = new Date().toISOString()): Promise<RetireResult> {
  return store.graph.atomic(async () => {
    const node = await store.graph.getNode(id);
    if (!node) throw new EdgeError("not-found", `Node "${id}" does not exist.`);
    if (node.kind !== "entity" || node.layer !== "core") throw new EdgeError("not-core", `Node "${id}" is not a core entity; only a core entity retires.`);
    const edges = [...(await store.graph.findEdges({ from: id, current: true })), ...(await store.graph.findEdges({ to: id, current: true }))];
    const closed = [...new Set(edges.map((e) => e.id))].sort();
    for (const edge of closed) await closeEdge(store, edge, at, { closed_by_retire: id });
    await store.graph.updateNode(id, { status, last_modified: at, props: { retired_at: at } });
    return { id, status, closed_edges: closed };
  });
}
