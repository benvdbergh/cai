// Hybrid search with ranking and domain filter (FEAT-008; 04 · Search and retrieval,
// 01 · Understand). Full-text and vector matches on the generic Node table are fused by
// reciprocal rank fusion, filtered by the default visibility rules and ranked by
// `fused_score × layer_weight × priority` (03 · Priority).
import type { Layer, NodeKind, State, Store, StoredNode } from "../store/index.ts";
import { computePriority, DEFAULT_RANKING, DEFAULT_TRUSTED, fuse, type RankingSettings } from "./rank.ts";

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
  min_confidence?: number;
  include_working?: boolean;
  include_target?: boolean;
  limit?: number;
}

export interface SearchOptions {
  ranking?: RankingSettings;
  /** `confidence.trusted`: core nodes below it are returned flagged. */
  trusted?: number;
  /** Embeds the query text (FEAT-019). Without it, or when it throws, search is full-text only. */
  embed?: (text: string) => Promise<number[]>;
  now?: Date;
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
  /** A core node below `confidence.trusted`. */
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

export class SearchError extends Error {
  readonly code = "bad-param";
  constructor(message: string) {
    super(message);
    this.name = "SearchError";
  }
}

const KINDS: readonly string[] = ["entity", "note", "source"];
const LAYERS: readonly string[] = ["core", "working"];

/** Check an untrusted request body (for example `POST /search`) and return it typed. */
export function parseSearchRequest(body: unknown): SearchRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new SearchError('The body must be a JSON object with "text".');
  const b = body as Record<string, unknown>;
  const known = new Set(["text", "kind", "layer", "type", "domain", "folder", "min_confidence", "include_working", "include_target", "limit"]);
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
  if (b.min_confidence !== undefined && (typeof b.min_confidence !== "number" || b.min_confidence < 0 || b.min_confidence > 1)) {
    throw new SearchError('"min_confidence" must be a number from 0 to 1.');
  }
  if (b.limit !== undefined && (typeof b.limit !== "number" || !Number.isInteger(b.limit) || b.limit < 1 || b.limit > MAX_LIMIT)) {
    throw new SearchError(`"limit" must be a whole number from 1 to ${MAX_LIMIT}.`);
  }
  return b as unknown as SearchRequest;
}

function notePath(node: StoredNode): string | undefined {
  return node.kind === "note" && typeof node.props.path === "string" ? node.props.path : undefined;
}

function normalizeFolder(folder: string): string {
  return folder.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

/** 01 · Understand: default visibility plus the request's filters. */
function visible(node: StoredNode, req: SearchRequest): boolean {
  // An explicit layer filter asks for that layer; otherwise working items need include_working.
  const layers: Layer[] = req.layer ? [req.layer] : req.include_working ? ["core", "working"] : ["core"];
  if (!layers.includes(node.layer)) return false;
  if (node.state === "target" && !req.include_target) return false;
  if (node.status === "archived") return false;
  if (req.kind && node.kind !== req.kind) return false;
  if (req.type !== undefined && node.type !== req.type) return false;
  if (req.domain !== undefined && node.domain !== req.domain) return false;
  if (req.min_confidence !== undefined && node.confidence !== null && node.confidence < req.min_confidence) return false;
  if (req.folder !== undefined) {
    const path = notePath(node);
    const folder = normalizeFolder(req.folder);
    if (path === undefined) return false;
    if (folder !== "" && !path.replace(/\\/g, "/").startsWith(`${folder}/`)) return false;
  }
  return true;
}

/** Run one search (FEAT-008). */
export async function search(store: Store, request: SearchRequest, options: SearchOptions = {}): Promise<SearchResult> {
  const req = parseSearchRequest(request);
  const limit = req.limit ?? DEFAULT_LIMIT;
  const ranking = options.ranking ?? DEFAULT_RANKING;
  const trusted = options.trusted ?? DEFAULT_TRUSTED;
  const now = options.now ?? new Date();
  const vector = options.embed ? await options.embed(req.text).catch(() => undefined) : undefined;

  // Filters the vector index can apply itself (FEAT-003 nearestNodes); the rest run afterwards.
  const pushedLayer: Layer | undefined = req.layer ?? (req.include_working ? undefined : "core");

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
        flagged: node.layer === "core" && node.confidence !== null && node.confidence < trusted,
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
      await recordRetrieval(store, nodes, returned, chunkHits, ranking, now);
      return { nodes: returned, chunks: chunkHits };
    }
    candidates = Math.min(candidates * 4, MAX_CANDIDATES);
  }
}

const byRank = (a: { rank: number; id: string }, b: { rank: number; id: string }) => b.rank - a.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A search hit counts as a use: `last_seen`, `use_count`, and the priority those imply (03 · Columns). */
async function recordRetrieval(store: Store, candidates: StoredNode[], returned: SearchHit[], chunks: ChunkHit[], ranking: RankingSettings, now: Date): Promise<void> {
  const byId = new Map(candidates.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const used: StoredNode[] = [];
  const take = (node: StoredNode | undefined) => {
    if (!node || seen.has(node.id)) return;
    seen.add(node.id);
    used.push(node);
  };
  for (const hit of returned) take(byId.get(hit.id));
  const missing = [...new Set(chunks.map((c) => c.node_id))].filter((id) => !seen.has(id));
  if (missing.length > 0) for (const note of await store.graph.getNodes(missing)) take(note);
  const last_seen = now.toISOString();
  // One transaction: a parallel search cannot write its priority between this count and this priority.
  await store.graph.atomic(async () => {
    for (const node of used) {
      const use_count = await store.graph.countUse(node.id, last_seen);
      await store.graph.updateNode(node.id, {
        priority: computePriority({ layer: node.layer, last_seen, last_modified: node.last_modified, use_count }, ranking, now),
      });
    }
  });
}

const PRIORITY_EPSILON = 1e-6;

/**
 * Store `priority` on every node from 03 · Priority. Ingest calls this after it saves the cursor,
 * and caid calls it once a day when the daily backup is taken.
 */
export async function recomputePriorities(store: Store, options: { ranking?: RankingSettings; now?: Date } = {}): Promise<number> {
  const ranking = options.ranking ?? DEFAULT_RANKING;
  const now = options.now ?? new Date();
  let updated = 0;
  for (const node of await store.graph.findNodes({})) {
    const priority = computePriority(node, ranking, now);
    if (node.priority !== null && Math.abs(node.priority - priority) < PRIORITY_EPSILON) continue;
    await store.graph.updateNode(node.id, { priority });
    updated += 1;
  }
  return updated;
}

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
