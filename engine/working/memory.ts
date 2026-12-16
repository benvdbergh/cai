// The working layer (FEAT-012; 01 · Remember, 03 · Layers, Promotion): `remember` with
// resolution against the core, promotion candidates, promotion and merge into the core.
import type { ModelLoadResult } from "../model/load.ts";
import { type EdgeResult, type GraphSettings, mintId, proposeEdge, union } from "../graph/index.ts";
import { computePriority } from "../search/rank.ts";
import type { Store, StoredEdge, StoredNode } from "../store/index.ts";
import { EngineError, type ErrorCode } from "../errors.ts";

export type WorkingErrorCode = "bad-request" | "not-found" | "not-working" | "unknown-type" | "not-core";

/** Each working-memory refusal as the API error caid answers with. */
const WORKING_API_CODES: Record<WorkingErrorCode, ErrorCode> = {
  "bad-request": "bad-param",
  "not-found": "not-found",
  "not-working": "conflict",
  "unknown-type": "bad-param",
  "not-core": "conflict",
};

export class WorkingError extends EngineError<WorkingErrorCode> {
  constructor(code: WorkingErrorCode, message: string) {
    super(code, message, WORKING_API_CODES[code]);
    this.name = "WorkingError";
  }
}

export interface RememberRelation {
  /** A free-text relation phrase, for example "talked about". */
  relation: string;
  /** The node ID the relation points to (core or working). */
  to: string;
  confidence?: number;
}

export interface RememberRequest {
  title: string;
  /** A free-form label; `preference` for agent and user preferences (D38). */
  label?: string;
  summary?: string;
  evidence?: string[];
  relations?: RememberRelation[];
  /** A domain hint the classifier may use (03 · Domains, rule 4). */
  domain_hint?: string;
  created_by?: string;
}

export interface RememberResult {
  /** `core`: an exact title or alias match reused a core node. `working`: an existing working node was reused. `created`: a new working node. */
  outcome: "core" | "working" | "created";
  node_id: string;
  /** Set when the new working node is similar to a core node; the merge proposal waits for a person. */
  merge_proposal?: { into: string; similarity: number };
  edges: EdgeResult[];
}

export interface RememberOptions {
  /** Embeds title and summary for the similarity check; without it, or when it throws, only exact matches resolve. */
  embed?: (text: string) => Promise<number[]>;
  now?: () => string;
}

const KEYS = new Set(["title", "label", "summary", "evidence", "relations", "domain_hint", "created_by"]);

/** Check an untrusted `remember` body (`POST /working`). */
export function parseRememberRequest(body: unknown): RememberRequest {
  const bad = (m: string) => new WorkingError("bad-request", m);
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw bad("The body must be a JSON object with a title.");
  const b = body as Record<string, unknown>;
  for (const k of Object.keys(b)) if (!KEYS.has(k)) throw bad(`Unknown field "${k}".`);
  if (typeof b.title !== "string" || b.title.trim() === "") throw bad("remember needs a title.");
  for (const k of ["label", "summary", "domain_hint", "created_by"] as const) {
    if (b[k] !== undefined && typeof b[k] !== "string") throw bad(`${k} must be a string.`);
  }
  if (b.evidence !== undefined && (!Array.isArray(b.evidence) || !b.evidence.every((e) => typeof e === "string" && e !== ""))) throw bad("evidence must be a list of references.");
  if (b.relations !== undefined) {
    if (!Array.isArray(b.relations)) throw bad("relations must be a list.");
    for (const r of b.relations as unknown[]) {
      const x = (typeof r === "object" && r !== null ? r : {}) as Record<string, unknown>;
      if (typeof x.relation !== "string" || x.relation.trim() === "" || typeof x.to !== "string" || x.to === "") throw bad("Each relation needs a relation phrase and a to node ID.");
      if (x.confidence !== undefined && (typeof x.confidence !== "number" || !(x.confidence >= 0 && x.confidence <= 1))) throw bad("A relation's confidence must be from 0 to 1.");
    }
  }
  return b as unknown as RememberRequest;
}

/** Count a use of a node that a writer mentioned (03 · Columns: `last_seen`, `use_count`) and store the new priority. */
async function touch(store: Store, node: StoredNode, at: string, evidence?: string[]): Promise<void> {
  const last_seen = at;
  const use_count = node.use_count + 1;
  await store.graph.updateNode(node.id, {
    last_seen,
    use_count,
    priority: computePriority({ layer: node.layer, last_seen, last_modified: node.last_modified, use_count }, undefined, new Date(at)),
    ...(node.layer === "working" && evidence ? { evidence: union(node.evidence, evidence) } : {}),
  });
}

/**
 * Record free-form knowledge (01 · Remember). Resolution against the core first: an exact
 * title or alias match (case-insensitive) reuses the core node; similarity at or above
 * `resolution.merge_threshold` creates the working node and a merge proposal; otherwise a new
 * working node. An exact match on a working node reuses it, so its evidence grows.
 */
export async function remember(store: Store, model: ModelLoadResult, settings: GraphSettings, request: RememberRequest, options: RememberOptions = {}): Promise<RememberResult> {
  const req = parseRememberRequest(request);
  const at = (options.now ?? (() => new Date().toISOString()))();
  const title = req.title.trim();
  const live = ["archived"];

  const match = async () => {
    const core = (await store.graph.findNodes({ layer: "core", kind: "entity", name: title, excludeStatus: live }))[0];
    const working = core ? undefined : (await store.graph.findNodes({ layer: "working", name: title, excludeStatus: live }))[0];
    return { core, working };
  };
  const before = await match();
  let embedding: number[] | undefined;
  let merge: RememberResult["merge_proposal"];
  if (!before.core && !before.working) {
    // FEAT-019: without a working embedding provider only exact matches resolve.
    if (options.embed) embedding = await options.embed([title, req.summary ?? ""].join("\n").trim()).catch(() => undefined);
    if (embedding) {
      const nearest = (await store.vectors.nearestNodes(embedding, { k: 1, layer: "core", kind: "entity" }))[0];
      // The vector index measures cosine distance; similarity is 1 − distance.
      const similarity = nearest ? 1 - nearest.distance : 0;
      if (nearest && similarity >= settings.mergeThreshold) merge = { into: nearest.id, similarity };
    }
  }

  // One transaction: the node (or its use) and its edges are written together. The title is matched
  // again inside it, so two overlapping calls with one title create one node.
  return store.graph.atomic(async () => {
    const { core, working } = await match();
    let outcome: RememberResult["outcome"];
    let nodeId: string;
    if (core) {
      await touch(store, core, at);
      outcome = "core";
      nodeId = core.id;
    } else if (working) {
      await touch(store, working, at, req.evidence);
      outcome = "working";
      nodeId = working.id;
    } else {
      nodeId = mintId("MEM");
      await store.graph.writeNode({
        id: nodeId,
        kind: "entity",
        layer: "working",
        type: req.label ?? "",
        type_label: req.label,
        title,
        summary: req.summary,
        evidence: union(req.evidence),
        status: "active",
        created_by: req.created_by,
        created_at: at,
        last_modified: at,
        last_seen: at,
        use_count: 0,
        priority: computePriority({ layer: "working", last_seen: at, last_modified: at, use_count: 0 }, undefined, new Date(at)),
        embedding,
        props: { ...(req.domain_hint ? { domain_hint: req.domain_hint } : {}), ...(merge ? { merge_proposal: merge } : {}) },
      });
      outcome = "created";
    }

    const edges: EdgeResult[] = [];
    for (const r of req.relations ?? []) {
      edges.push(
        await proposeEdge(store, model, settings, {
          type: r.relation.trim(),
          from: nodeId,
          to: r.to,
          layer: "working",
          ...(r.confidence !== undefined ? { confidence: r.confidence } : {}),
          evidence: req.evidence,
          created_by: req.created_by,
        }),
      );
    }
    return { outcome, node_id: nodeId, ...(merge && outcome === "created" ? { merge_proposal: merge } : {}), edges };
  });
}

// --- promotion -----------------------------------------------------------------------------

/** What the classifier says a working item is: the core type it fits, with its score (certainty, not graph confidence). */
export type Classify = (node: StoredNode) => Promise<{ type: string; confidence: number } | undefined>;

/**
 * Maps a free-text working relation to a catalog relation allowed between two core types, for
 * promotion (03 · Promotion). Undefined when nothing fits; the edge then stays working.
 */
export type MapRelation = (phrase: string, fromType: string, toType: string) => Promise<{ relation: string; confidence: number } | undefined>;

export interface PromotionCandidate {
  id: string;
  title: string;
  evidence: number;
  type: string;
  confidence: number;
}

const evidenceGate = (n: StoredNode, settings: GraphSettings) => {
  const rejectedAt = typeof n.props.promotion_rejected_evidence === "number" ? n.props.promotion_rejected_evidence : undefined;
  return n.evidence.length >= settings.minEvidence && (rejectedAt === undefined || n.evidence.length >= rejectedAt + settings.minEvidence);
};

/**
 * Working entity nodes that may be promoted (01 · Remember, promotion rules): at least
 * `promotion.min_evidence` distinct evidence references and a classifier score of at least
 * `promotion.min_score`. A rejected candidate returns once its evidence has grown by
 * `min_evidence`. The caller checks the autonomy level (blocked: no candidates).
 */
export async function promotionCandidates(store: Store, settings: GraphSettings, classify: Classify): Promise<PromotionCandidate[]> {
  const out: PromotionCandidate[] = [];
  for (const n of await store.graph.findNodes({ layer: "working", kind: "entity", excludeStatus: ["archived"] })) {
    if (!evidenceGate(n, settings)) continue;
    const c = await classify(n);
    if (!c || c.confidence < settings.minScore) continue;
    out.push({ id: n.id, title: n.title, evidence: n.evidence.length, type: c.type, confidence: c.confidence });
  }
  return out;
}

/** A person rejected a promotion candidate: it is not proposed again until its evidence grows. */
export async function rejectPromotion(store: Store, id: string): Promise<void> {
  const n = await workingNode(store, id);
  await store.graph.updateNode(id, { props: { promotion_rejected_evidence: n.evidence.length } });
}

/** The live working node `id`, or a WorkingError (`not-found`, `not-working`). */
export async function workingNode(store: Store, id: string): Promise<StoredNode> {
  const n = await store.graph.getNode(id);
  if (!n) throw new WorkingError("not-found", `Node "${id}" does not exist.`);
  if (n.layer !== "working" || n.status === "archived") throw new WorkingError("not-working", `Node "${id}" is not a live working node.`);
  return n;
}

export interface PromoteRequest {
  id: string;
  /** The core type the item becomes; fixes its domain. */
  type: string;
  /**
   * The new node's relevance, when a person or an agent set one (FEAT-070). Left out: the node is
   * unrated. A classifier's score is never passed here.
   */
  confidence?: number | null;
  /** Typed properties of the new node. */
  props?: Record<string, unknown>;
  created_by?: string;
  /** `target` makes the new node a planned element (01 · Where extracted content goes). Default `baseline`. */
  state?: "baseline" | "target";
}

export interface PromoteOptions {
  /**
   * Embeds the new core node from its title and summary joined by a newline, the same document
   * text other entity writes use. The embedder applies the document prefix (purpose "document").
   * With no embedder, promotion still succeeds and the node stays searchable by full text.
   */
  embed?: (text: string) => Promise<number[]>;
}

export interface PromoteResult {
  /** The new core node, or the core node merged into. */
  node_id: string;
  /** Edges that followed the item: core edges mapped from working ones, and re-pointed working edges. */
  edges: EdgeResult[];
}

/** Move the current working edges of `fromId` onto `toId` (03 · Promotion: working edges follow the item). */
async function followEdges(store: Store, model: ModelLoadResult, settings: GraphSettings, fromId: string, toId: string, at: string, mapRelation?: MapRelation): Promise<EdgeResult[]> {
  const edges: StoredEdge[] = [
    ...(await store.graph.findEdges({ from: fromId, layer: "working", current: true })),
    ...(await store.graph.findEdges({ to: fromId, layer: "working", current: true })),
  ];
  const results: EdgeResult[] = [];
  const target = await store.graph.getNode(toId);
  for (const e of edges) {
    const from = e.from === fromId ? toId : e.from;
    const to = e.to === fromId ? toId : e.to;
    const ends = await store.graph.getNodes([from, to]);
    const a = ends.find((n) => n.id === from);
    const b = ends.find((n) => n.id === to);
    let result: EdgeResult | undefined;
    if (target?.layer === "core" && a?.layer === "core" && b?.layer === "core" && a.kind === "entity" && b.kind === "entity" && mapRelation) {
      const mapped = await mapRelation(e.type, a.type, b.type);
      if (mapped) {
        // FEAT-070: a mapped core edge is always a proposal; the mapper's estimate is its proposed strength.
        const core = await proposeEdge(store, model, settings, {
          type: mapped.relation,
          from,
          to,
          confidence: mapped.confidence,
          evidence: e.evidence,
          created_by: e.created_by ?? undefined,
          propose: true,
        });
        if (core.outcome !== "refused" && core.outcome !== "dropped") result = core;
      }
    }
    // Not mapped, or the other endpoint is still working: the edge stays working and is re-pointed.
    result ??= await proposeEdge(store, model, settings, {
      type: e.type,
      from,
      to,
      layer: "working",
      ...(e.confidence !== null ? { confidence: e.confidence } : {}),
      evidence: e.evidence,
      created_by: e.created_by ?? undefined,
      props: { repointed_from: e.id },
    });
    await store.graph.updateEdge(e.id, { valid_to: at, props: { promoted_to: result.edge_id ?? null } });
    results.push(result);
  }
  return results;
}

/**
 * Promote a working item to a new core node (03 · Promotion, create). The working ID goes
 * into the new node's aliases; the working node is archived with `props.promoted_to`.
 * The caller has checked the autonomy level of `working.promote`.
 */
export async function promote(store: Store, model: ModelLoadResult, settings: GraphSettings, request: PromoteRequest, mapRelation?: MapRelation, options?: PromoteOptions): Promise<PromoteResult> {
  const n = await workingNode(store, request.id);
  const type = model.types.find((t) => t.name === request.type);
  if (!type) throw new WorkingError("unknown-type", `Type "${request.type}" is not declared in the model.`);
  const confidence = request.confidence ?? null;
  if (confidence !== null && (typeof confidence !== "number" || !(confidence >= 0 && confidence <= 1))) throw new WorkingError("bad-request", "A promotion's confidence is a number from 0 to 1, or left out.");
  // FEAT-070 (D60): no confidence floor. A low or missing value does not refuse the promotion.
  if (request.state !== undefined && request.state !== "baseline" && request.state !== "target") throw new WorkingError("bad-request", "state must be baseline or target.");
  const at = new Date().toISOString();
  const id = mintId(type.prefix);
  // Same document text as other entity writes. A missing or failing embedder does not block promotion.
  const embedding = options?.embed ? await options.embed([n.title, n.summary ?? ""].join("\n")).catch(() => undefined) : undefined;
  // One transaction: the core node, the archived item and the edges that follow it.
  return store.graph.atomic(async () => {
    await store.graph.writeNode({
      id,
      kind: "entity",
      layer: "core",
      type: type.name,
      state: request.state ?? "baseline",
      title: n.title,
      summary: n.summary ?? undefined,
      aliases: union(n.aliases, [n.id]),
      evidence: n.evidence,
      ...(confidence !== null ? { confidence } : {}),
      status: "active",
      created_by: request.created_by,
      created_at: at,
      last_modified: at,
      last_seen: n.last_seen ?? undefined,
      use_count: n.use_count,
      priority: computePriority({ layer: "core", last_seen: n.last_seen, last_modified: at, use_count: n.use_count }, undefined, new Date(at)),
      ...(embedding ? { embedding } : {}),
      props: request.props,
    });
    await store.graph.updateNode(n.id, { status: "archived", props: { promoted_to: id } });
    return { node_id: id, edges: await followEdges(store, model, settings, n.id, id, at, mapRelation) };
  });
}

/**
 * Merge a working node into an existing core node (03 · Promotion, merge): the working ID
 * becomes an alias, its evidence is appended, and it is archived with `props.merged_into`.
 * Merges are never automatic (01 · Autonomy levels); the caller checks `working.merge`.
 */
export async function mergeWorking(store: Store, model: ModelLoadResult, settings: GraphSettings, id: string, into: string, mapRelation?: MapRelation): Promise<PromoteResult> {
  // One transaction: the alias, the archived item and the edges that follow it.
  return store.graph.atomic(async () => {
    const n = await workingNode(store, id);
    const core = await liveCoreEntity(store, into);
    const at = new Date().toISOString();
    await store.graph.updateNode(into, { aliases: union(core.aliases, [n.id]), evidence: union(core.evidence, n.evidence) });
    await store.graph.updateNode(n.id, { status: "archived", props: { merged_into: into } });
    return { node_id: into, edges: await followEdges(store, model, settings, n.id, into, at, mapRelation) };
  });
}

/** The live core entity `id`, or a WorkingError (`not-core`): the target of a merge. */
export async function liveCoreEntity(store: Store, id: string): Promise<StoredNode> {
  const core = await store.graph.getNode(id);
  if (!core || core.layer !== "core" || core.kind !== "entity" || core.status === "archived") throw new WorkingError("not-core", `Node "${id}" is not a live core entity.`);
  return core;
}

/** One working edge as the Working memory view lists it (FEAT-040). */
export interface WorkingEdgeRow {
  id: string;
  from: string;
  from_title: string;
  to: string;
  to_title: string;
  /** The free-text relation phrase. */
  relation: string;
  confidence: number | null;
  evidence: string[];
}

export interface WorkingList {
  /** Live working nodes, highest priority first. */
  items: StoredNode[];
  /** Current working edges with a live working node at one end at least. */
  edges: WorkingEdgeRow[];
  truncated?: true;
}

/**
 * The working layer by priority (FEAT-040; 02 · Working memory). Archived items are left out unless asked for.
 * Never expires anything: an unused item stays listed (00 · Scope).
 */
export async function listWorking(store: Store, options: { limit?: number; include_archived?: boolean } = {}): Promise<WorkingList> {
  const limit = options.limit ?? 200;
  const [all, working] = await Promise.all([
    store.graph.findNodes({ layer: "working", kind: "entity", ...(options.include_archived ? {} : { excludeStatus: ["archived"] }) }),
    store.graph.findEdges({ layer: "working", current: true, excludeStatus: ["rejected"] }, { props: false }),
  ]);
  all.sort((a, b) => (b.priority ?? -1) - (a.priority ?? -1) || (b.last_seen ?? "").localeCompare(a.last_seen ?? "") || a.id.localeCompare(b.id));
  const items = all.slice(0, limit);
  const shown = new Set(items.map((n) => n.id));
  const raw = working.filter((e) => shown.has(e.from) || shown.has(e.to));
  const ends = new Map((await store.graph.getNodes([...new Set(raw.flatMap((e) => [e.from, e.to]))])).map((n) => [n.id, n]));
  const edges = raw
    .map((e) => ({
      id: e.id,
      from: e.from,
      from_title: ends.get(e.from)?.title ?? e.from,
      to: e.to,
      to_title: ends.get(e.to)?.title ?? e.to,
      relation: e.type,
      confidence: e.confidence ?? null,
      evidence: e.evidence ?? [],
    }))
    .sort((a, b) => a.from.localeCompare(b.from) || a.relation.localeCompare(b.relation) || a.id.localeCompare(b.id));
  return { items, edges, ...(all.length > limit ? { truncated: true as const } : {}) };
}

/**
 * Archive a working item (03 · Layers: archived by the user, never expired). Its working edges stay;
 * core never depends on working, so no core node or edge changes.
 */
export async function archiveWorking(store: Store, id: string): Promise<{ id: string; status: "archived" }> {
  await workingNode(store, id);
  await store.graph.updateNode(id, { status: "archived", props: { archived_at: new Date().toISOString() } });
  return { id, status: "archived" };
}
