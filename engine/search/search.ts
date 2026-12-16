// Hybrid search with ranking and domain filter (FEAT-008; 04 · Search and retrieval,
// 01 · Understand). Full-text and vector matches on the generic Node table are fused by
// reciprocal rank fusion, filtered by the default visibility rules and ranked by
// `fused_score × layer_weight × priority` (03 · Priority).
import { type Layer, type NodeKind, NOT_IN_EFFECT, type State, type Store, type StoredNode, type UseCount } from "../store/index.ts";
import { computePriority, DEFAULT_RANKING, DEFAULT_FLAG_BELOW, fuse, type RankingSettings } from "./rank.ts";
import { EngineError } from "../errors.ts";
import { meetsMinimum } from "../graph/settings.ts";
import { toPosix, trimFolder } from "../paths.ts";

export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 100;
/** Candidates asked of each index at first; raised until enough rows survive the filters. */
export const FIRST_CANDIDATES = 200;
const MAX_CANDIDATES = 25_600;

export interface SearchRequest {
  text: string;
  kind?: NodeKind;
  layer?: Layer;
  type?: string;
  domain?: string;
  /** Vault folder, relative to the vault root: only notes under it. */
  folder?: string;
  /** Only nodes at or above this confidence. Above 0 it leaves unrated entities out; notes and sources have no confidence and stay (FEAT-070). */
  min_confidence?: number;
  /** Flag core entities below this confidence; default `minimum_confidence.search_flag`. Unrated entities are not flagged (FEAT-070). */
  flag_below?: number;
  include_working?: boolean;
  include_target?: boolean;
  limit?: number;
}

export interface SearchOptions {
  ranking?: RankingSettings;
  /** `minimum_confidence.search_flag`: core nodes below it are returned flagged, unless the request sets `flag_below`. */
  flagBelow?: number;
  /** Embeds the query text (FEAT-019). Without it, or when it throws, search is full-text only. */
  embed?: (text: string) => Promise<number[]>;
  now?: Date;
  /**
   * Buffers the uses this search counts, so the search itself does not write (caid). Without it the
   * uses are written before the search answers, in one batched write.
   */
  usage?: UsageRecorder;
}

export type MatchedBy = "text" | "vector";

export interface SearchHit {
  id: string;
  kind: NodeKind;
  layer: Layer;
  type: string;
  type_label: string | null;
  domain: string | null;
  state: State | null;
  title: string;
  summary: string | null;
  confidence: number | null;
  /** A core entity rated below the flag minimum (`flag_below` or `minimum_confidence.search_flag`). An unrated one is not flagged. */
  flagged: boolean;
  /** Vault path of a note. */
  path?: string;
  matched_by: MatchedBy[];
  fused_score: number;
  priority: number;
  /** `fused_score × layer_weight × priority`; hits are sorted by it, highest first. */
  rank: number;
}

/** A passage: one heading section of a note (FEAT-013), ranked like a hit on its note. */
export interface ChunkHit {
  id: string;
  /** The note node the passage belongs to. */
  node_id: string;
  /** The note's vault path and title. */
  path?: string;
  title: string;
  heading_path: string[];
  /** Vault path and line range of the passage; the text itself stays in the note. */
  text_ref: string;
  /** The entities the note describes. */
  entity_ids: string[];
  matched_by: MatchedBy[];
  fused_score: number;
  /** The note's priority. */
  priority: number;
  /** `fused_score × layer_weight × priority`; passages are sorted by it, highest first. */
  rank: number;
}

export interface SearchResult {
  nodes: SearchHit[];
  /** Passages (step 2 of 04 · Search and retrieval), at most `limit`, from notes the request's filters let through. */
  chunks: ChunkHit[];
}

export class SearchError extends EngineError<"bad-param"> {
  constructor(message: string) {
    super("bad-param", message, "bad-param");
    this.name = "SearchError";
  }
}

const KINDS: readonly string[] = ["entity", "note", "source"];
const LAYERS: readonly string[] = ["core", "working"];

/** Check an untrusted request body (for example `POST /search`) and return it typed. */
export function parseSearchRequest(body: unknown): SearchRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new SearchError('The body must be a JSON object with "text".');
  const b = body as Record<string, unknown>;
  const known = new Set(["text", "kind", "layer", "type", "domain", "folder", "min_confidence", "flag_below", "include_working", "include_target", "limit"]);
  const unknown = Object.keys(b).filter((k) => !known.has(k));
  if (unknown.length > 0) throw new SearchError(`Unknown search parameter${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}.`);
  if (typeof b.text !== "string" || b.text.trim() === "") throw new SearchError('"text" must be a non-empty string.');
  for (const k of ["type", "domain", "folder"] as const) {
    if (b[k] !== undefined && typeof b[k] !== "string") throw new SearchError(`"${k}" must be a string.`);
  }
  if (b.kind !== undefined && !KINDS.includes(b.kind as string)) throw new SearchError(`"kind" must be one of ${KINDS.join(", ")}.`);
  if (b.layer !== undefined && !LAYERS.includes(b.layer as string)) throw new SearchError(`"layer" must be one of ${LAYERS.join(", ")}.`);
  for (const k of ["include_working", "include_target"] as const) {
    if (b[k] !== undefined && typeof b[k] !== "boolean") throw new SearchError(`"${k}" must be true or false.`);
  }
  for (const k of ["min_confidence", "flag_below"] as const) {
    if (b[k] !== undefined && (typeof b[k] !== "number" || (b[k] as number) < 0 || (b[k] as number) > 1)) throw new SearchError(`"${k}" must be a number from 0 to 1.`);
  }
  if (b.limit !== undefined && (typeof b.limit !== "number" || !Number.isInteger(b.limit) || b.limit < 1 || b.limit > MAX_LIMIT)) {
    throw new SearchError(`"limit" must be a whole number from 1 to ${MAX_LIMIT}.`);
  }
  return b as unknown as SearchRequest;
}

function notePath(node: StoredNode): string | undefined {
  return node.kind === "note" && typeof node.props.path === "string" ? node.props.path : undefined;
}

/** 01 · Understand: default visibility plus the request's filters. */
function visible(node: StoredNode, req: SearchRequest): boolean {
  // An explicit layer filter asks for that layer; otherwise working items need include_working.
  const layers: Layer[] = req.layer ? [req.layer] : req.include_working ? ["core", "working"] : ["core"];
  if (!layers.includes(node.layer)) return false;
  if (node.state === "target" && !req.include_target) return false;
  if (node.status === "archived" || (node.status !== null && NOT_IN_EFFECT.includes(node.status))) return false;
  if (req.kind && node.kind !== req.kind) return false;
  if (req.type !== undefined && node.type !== req.type) return false;
  if (req.domain !== undefined && node.domain !== req.domain) return false;
  // FEAT-070: a minimum above 0 leaves unrated entities out. Notes and sources have no confidence, so the filter skips them.
  if (req.min_confidence !== undefined && node.kind === "entity" && !meetsMinimum(node.confidence, req.min_confidence)) return false;
  if (req.folder !== undefined) {
    const path = notePath(node);
    const folder = trimFolder(req.folder);
    if (path === undefined) return false;
    if (folder !== "" && !toPosix(path).startsWith(`${folder}/`)) return false;
  }
  return true;
}

/** Run one search (FEAT-008). */
export async function search(store: Store, request: SearchRequest, options: SearchOptions = {}): Promise<SearchResult> {
  const req = parseSearchRequest(request);
  const limit = req.limit ?? DEFAULT_LIMIT;
  const ranking = options.ranking ?? DEFAULT_RANKING;
  const flagBelow = req.flag_below ?? options.flagBelow ?? DEFAULT_FLAG_BELOW;
  const now = options.now ?? new Date();
  const vector = options.embed ? await options.embed(req.text).catch(() => undefined) : undefined;

  // Filters the vector index can apply itself (FEAT-003 nearestNodes); the rest run afterwards. The
  // default layer (core) is not pushed: a filtered vector query builds and drops a projected graph
  // each time, and the visibility filter below drops working rows anyway. An explicit filter is pushed.
  const pushedLayer: Layer | undefined = req.layer;

  let candidates = FIRST_CANDIDATES;
  for (;;) {
    const text = await store.vectors.textNodes(req.text, { k: candidates });
    const near = vector
      ? await store.vectors.nearestNodes(vector, { k: candidates, kind: req.kind, layer: pushedLayer, domain: req.domain })
      : [];
    // Filter each list before the fusion, so a hidden row does not lower a shown row's rank (FEAT-008 behaviour 2).
    const found = await store.graph.getNodes([...new Set([...text.map((m) => m.id), ...near.map((n) => n.id)])]);
    const nodes = found.filter((n) => visible(n, req));
    const shown = new Set(nodes.map((n) => n.id));
    const textIds = text.map((m) => m.id).filter((id) => shown.has(id));
    const nearIds = near.map((n) => n.id).filter((id) => shown.has(id));
    const fused = fuse([textIds, nearIds]);
    const byText = new Set(textIds);
    const byVector = new Set(nearIds);

    const hits: SearchHit[] = [];
    for (const node of nodes) {
      const fusedScore = fused.get(node.id) ?? 0;
      const priority = node.priority ?? computePriority(node, ranking, now);
      const matched: MatchedBy[] = [];
      if (byText.has(node.id)) matched.push("text");
      if (byVector.has(node.id)) matched.push("vector");
      const path = notePath(node);
      hits.push({
        id: node.id,
        kind: node.kind,
        layer: node.layer,
        type: node.type,
        type_label: node.type_label,
        domain: node.domain,
        state: node.state,
        title: node.title,
        summary: node.summary,
        confidence: node.confidence,
        flagged: node.layer === "core" && node.kind === "entity" && node.confidence !== null && node.confidence < flagBelow,
        ...(path !== undefined ? { path } : {}),
        matched_by: matched,
        fused_score: fusedScore,
        priority,
        rank: fusedScore * ranking[node.layer].layer_weight * priority,
      });
    }

    const exhausted = text.length < candidates && near.length < candidates;
    if (hits.length >= limit || exhausted || candidates >= MAX_CANDIDATES) {
      hits.sort(byRank);
      const returned = hits.slice(0, limit);
      const chunkHits = await passages(store, req, limit, ranking, now, vector);
      // Rank with the priority from before this retrieval, then count the use (03 · Columns, Priority).
      const used = [...new Set([...returned.map((h) => h.id), ...chunkHits.map((c) => c.node_id)])];
      if (options.usage) options.usage.add(used, now);
      else await recordUses(store, used.map((id) => ({ id, count: 1, last_seen: now.toISOString() })), ranking, now);
      return { nodes: returned, chunks: chunkHits };
    }
    candidates = Math.min(candidates * 4, MAX_CANDIDATES);
  }
}

const byRank = (a: { rank: number; id: string }, b: { rank: number; id: string }) => b.rank - a.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Count uses (`last_seen`, `use_count`) and store the priority they imply (03 · Columns, Priority),
 * as one transaction with one statement per table, so a parallel write cannot land in between.
 */
export async function recordUses(store: Store, uses: UseCount[], ranking: RankingSettings = DEFAULT_RANKING, now: Date = new Date()): Promise<void> {
  if (uses.length === 0) return;
  await store.graph.atomic(async () => {
    const counted = await store.graph.countUses(uses);
    await store.graph.setPriorities(counted.map((n) => ({ id: n.id, priority: computePriority(n, ranking, now) })));
  });
}

/** Buffers search uses in memory and writes them in one batch (B-3): search stays a read. */
export interface UsageRecorder {
  /** Count one use of each node, seen at `at`. */
  add(ids: string[], at: Date): void;
  /** Write what is buffered now. Uses added while it writes go in the next flush. */
  flush(): Promise<void>;
  /** Stop the timer and write what is left. */
  stop(): Promise<void>;
}

export const USAGE_FLUSH_MS = 5_000;

/**
 * A recorder that flushes every `flushMs` (default USAGE_FLUSH_MS) and on `stop`. Priority is a
 * ranking hint, so a few seconds of delay change nothing a person sees. A failed flush keeps its
 * uses for the next one and goes to `onError`.
 */
export function startUsageRecorder(
  store: Store,
  options: { ranking?: RankingSettings | (() => RankingSettings); flushMs?: number; now?: () => Date; onError?: (error: unknown) => void } = {},
): UsageRecorder {
  // A function is read at each write, so caid's live settings apply (B-9).
  const ranking = (): RankingSettings => (typeof options.ranking === "function" ? options.ranking() : (options.ranking ?? DEFAULT_RANKING));
  const now = options.now ?? (() => new Date());
  const onError = options.onError ?? ((e: unknown) => console.error(`caid: writing search usage failed: ${(e as Error).message}`));
  let pending = new Map<string, UseCount>();
  let writing: Promise<void> = Promise.resolve();
  const add1 = (id: string, count: number, at: string) => {
    const prev = pending.get(id);
    pending.set(id, prev ? { id, count: prev.count + count, last_seen: prev.last_seen > at ? prev.last_seen : at } : { id, count, last_seen: at });
  };
  const write = async () => {
    if (pending.size === 0) return;
    const batch = pending;
    pending = new Map();
    try {
      await recordUses(store, [...batch.values()], ranking(), now());
    } catch (e) {
      // Keep the uses for the next flush, merged with any added meanwhile.
      for (const u of batch.values()) add1(u.id, u.count, u.last_seen);
      onError(e);
    }
  };
  // One write at a time; a flush asked for during a write runs after it.
  const flush = (): Promise<void> => (writing = writing.then(write));
  const timer = setInterval(() => void flush(), options.flushMs ?? USAGE_FLUSH_MS);
  timer.unref();
  return {
    add(ids, at) {
      const iso = at.toISOString();
      for (const id of new Set(ids)) add1(id, 1, iso);
    },
    flush,
    async stop() {
      clearInterval(timer);
      await flush();
    },
  };
}

/**
 * Store `priority` from 03 · Priority on every node, or on `ids` only. caid runs it over every node
 * once a day; ingest runs it over the nodes it wrote. Reads only the columns the formula needs and
 * writes the changed values in one batched write. Returns how many changed.
 */
export async function recomputePriorities(store: Store, options: { ranking?: RankingSettings; now?: Date; ids?: string[] } = {}): Promise<number> {
  const ranking = options.ranking ?? DEFAULT_RANKING;
  const now = options.now ?? new Date();
  const changed: { id: string; priority: number }[] = [];
  for (const node of await store.graph.priorityInputs(options.ids)) {
    const priority = computePriority(node, ranking, now);
    if (node.priority !== null && Math.abs(node.priority - priority) < PRIORITY_EPSILON) continue;
    changed.push({ id: node.id, priority });
  }
  if (changed.length > 0) await store.graph.setPriorities(changed);
  return changed.length;
}

const PRIORITY_EPSILON = 1e-6;

/**
 * Step 2 (FEAT-013): full-text and vector matches on Chunk, fused the same way as nodes. A passage
 * is returned only when its note passes the request's visibility and filters; it ranks with its
 * note's priority.
 */
async function passages(store: Store, req: SearchRequest, limit: number, ranking: RankingSettings, now: Date, vector?: number[]): Promise<ChunkHit[]> {
  let candidates = FIRST_CANDIDATES;
  for (;;) {
    const text = await store.vectors.textChunks(req.text, { k: candidates });
    const near = vector ? await store.vectors.nearestChunks(vector, { k: candidates }) : [];
    const found = await store.graph.getChunks([...new Set([...text.map((m) => m.id), ...near.map((n) => n.id)])]);
    const notes = new Map((await store.graph.getNodes([...new Set(found.map((c) => c.node_id))])).map((n) => [n.id, n]));
    // A passage is a passage of a note; `type` names the entity types the note describes (04 · Search step 2),
    // or "Note" for passages of any note. As for nodes, each list is filtered before the fusion.
    const chunks = found.filter((c) => {
      const note = notes.get(c.node_id);
      return note !== undefined && visible(note, { ...req, type: undefined }) && (req.type === undefined || req.type === "Note" || c.entity_types.includes(req.type));
    });
    const shown = new Set(chunks.map((c) => c.id));
    const textIds = text.map((m) => m.id).filter((id) => shown.has(id));
    const nearIds = near.map((n) => n.id).filter((id) => shown.has(id));
    const fused = fuse([textIds, nearIds]);
    const byText = new Set(textIds);
    const byVector = new Set(nearIds);
    const hits: ChunkHit[] = [];
    for (const c of chunks) {
      const note = notes.get(c.node_id)!;
      const fusedScore = fused.get(c.id) ?? 0;
      const priority = note.priority ?? computePriority(note, ranking, now);
      const matched: MatchedBy[] = [];
      if (byText.has(c.id)) matched.push("text");
      if (byVector.has(c.id)) matched.push("vector");
      const path = notePath(note);
      hits.push({
        id: c.id,
        node_id: c.node_id,
        ...(path !== undefined ? { path } : {}),
        title: note.title,
        heading_path: c.heading_path,
        text_ref: c.text_ref,
        entity_ids: c.entity_ids,
        matched_by: matched,
        fused_score: fusedScore,
        priority,
        rank: fusedScore * ranking[note.layer].layer_weight * priority,
      });
    }
    const exhausted = text.length < candidates && near.length < candidates;
    if (hits.length >= limit || exhausted || candidates >= MAX_CANDIDATES) return hits.sort(byRank).slice(0, limit);
    candidates = Math.min(candidates * 4, MAX_CANDIDATES);
  }
}
