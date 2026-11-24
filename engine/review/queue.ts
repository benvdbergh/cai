// Review queue (FEAT-027; 01 · Review queue). The queue is a query over the graph.
// Confirm, reject, and merge call the existing graph operations. This module does not store a second queue.
import type { ModelLoadResult } from "../model/load.ts";
import { acceptEdge, type GraphSettings, rejectEdge } from "../graph/index.ts";
import type { Store, StoredEdge, StoredNode } from "../store/index.ts";
import { mergeWorking, promote, rejectPromotion } from "../working/index.ts";

export const REVIEW_KINDS = ["edge", "unlinked_note", "promotion", "merge"] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];
export const REVIEW_DECISIONS = ["confirm", "reject", "merge", "reassign"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];
/** Path id for bulk-accept. It is not a graph id. */
export const BULK_REVIEW_ID = "bulk";

export class ReviewError extends Error {
  readonly code: "not-found" | "bad-param" | "conflict";
  constructor(code: ReviewError["code"], message: string) {
    super(message);
    this.name = "ReviewError";
    this.code = code;
  }
}

export interface ReviewItem {
  /** Queue id: `edge:<id>`, `note:<id>`, `promotion:<id>`, `merge:<id>`. */
  id: string;
  kind: ReviewKind;
  /** Edge id or node id in the graph. */
  target_id: string;
  confidence: number | null;
  evidence: string[];
  /** True when both entity ends have a domain and the domains differ. */
  cross_domain: boolean;
  title: string | null;
  /** Vault path of an unlinked note. Null for other kinds. */
  path: string | null;
  proposal: Record<string, unknown> | null;
}

export interface ReviewListOptions {
  kind?: ReviewKind;
  /** Keep items whose confidence is a number at or above this value. */
  minConfidence?: number;
}

export interface DecideRequest {
  id: string;
  decision: ReviewDecision;
  /** Used when `id` is `bulk`. Confirms items at or above this confidence. */
  minConfidence?: number;
}

export interface DecideResult {
  id: string;
  decision: ReviewDecision;
  /** True when this call wrote the graph. */
  applied: boolean;
  results: { id: string; kind: ReviewKind; outcome: "confirmed" | "rejected" | "merged" }[];
}

const edgeId = (id: string) => `edge:${id}`;
const noteId = (id: string) => `note:${id}`;
const promotionId = (id: string) => `promotion:${id}`;
const mergeId = (id: string) => `merge:${id}`;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function queueEdge(edge: StoredEdge, trusted: number): boolean {
  if (edge.layer !== "core" || edge.valid_to !== null || edge.status === "rejected") return false;
  return edge.confidence === null || edge.confidence < trusted;
}

/** A live working node still shows a promotion after rejection only when evidence has grown. */
function promotionVisible(node: StoredNode, settings: GraphSettings): { type: string; confidence: number } | undefined {
  const raw = node.props.promotion_proposal;
  if (!isObject(raw) || typeof raw.type !== "string" || raw.type === "" || typeof raw.confidence !== "number") return undefined;
  const rejectedAt = node.props.promotion_rejected_evidence;
  if (typeof rejectedAt === "number" && node.evidence.length < rejectedAt + settings.minEvidence) return undefined;
  return { type: raw.type, confidence: raw.confidence };
}

/** A merge item is the stored proposal object. A null proposal is not an item. */
function mergeVisible(node: StoredNode): { into: string; similarity?: number } | undefined {
  const raw = node.props.merge_proposal;
  if (!isObject(raw) || typeof raw.into !== "string" || raw.into === "") return undefined;
  return typeof raw.similarity === "number" ? { into: raw.into, similarity: raw.similarity } : { into: raw.into };
}

function checkShare(value: number, name: string): void {
  if (typeof value !== "number" || !(value >= 0 && value <= 1)) {
    throw new ReviewError("bad-param", `${name} must be a number from 0 to 1.`);
  }
}

/**
 * List items stored in the graph that wait for a person.
 * An action that was not stored is absent. This function does not read a side file.
 */
export async function listReviewItems(store: Store, settings: GraphSettings, options: ReviewListOptions = {}): Promise<ReviewItem[]> {
  if (options.kind !== undefined && !(REVIEW_KINDS as readonly string[]).includes(options.kind)) {
    throw new ReviewError("bad-param", `kind must be one of ${REVIEW_KINDS.join(", ")}.`);
  }
  if (options.minConfidence !== undefined) checkShare(options.minConfidence, "min_confidence");
  const want = options.kind;
  const items: ReviewItem[] = [];

  if (want === undefined || want === "edge") {
    const edges = (await store.graph.findEdges({ layer: "core", current: true })).filter((e) => queueEdge(e, settings.trusted));
    const ends = await store.graph.getNodes([...new Set(edges.flatMap((e) => [e.from, e.to]))]);
    const byId = new Map(ends.map((n) => [n.id, n]));
    for (const edge of edges) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      const cross = from?.kind === "entity" && to?.kind === "entity" && from.domain !== null && to.domain !== null && from.domain !== to.domain;
      const supersedes = typeof edge.props.supersedes === "string" ? edge.props.supersedes : undefined;
      items.push({
        id: edgeId(edge.id),
        kind: "edge",
        target_id: edge.id,
        confidence: edge.confidence,
        evidence: edge.evidence,
        cross_domain: cross,
        title: null,
        path: null,
        proposal: { type: edge.type, from: edge.from, to: edge.to, ...(supersedes ? { supersedes } : {}) },
      });
    }
  }

  if (want === undefined || want === "unlinked_note") {
    const notes = await store.graph.findNodes({ kind: "note", layer: "core", excludeStatus: ["archived"] });
    const links = new Set(
      (await store.graph.findEdges({ type: "DESCRIBES", layer: "core", current: true })).filter((e) => e.status !== "rejected").map((e) => e.from),
    );
    for (const note of notes) {
      // Same rule as the ingest report: no entity link, not a hub, not ignored.
      if (links.has(note.id) || note.props.note_kind === "hub" || note.props.ignored === true) continue;
      items.push({
        id: noteId(note.id),
        kind: "unlinked_note",
        target_id: note.id,
        confidence: note.confidence,
        evidence: note.evidence,
        cross_domain: false,
        title: note.title,
        path: typeof note.props.path === "string" ? note.props.path : null,
        proposal: null,
      });
    }
  }

  if (want === undefined || want === "promotion" || want === "merge") {
    const working = await store.graph.findNodes({ layer: "working", kind: "entity", excludeStatus: ["archived"] });
    for (const node of working) {
      const promotion = promotionVisible(node, settings);
      if (promotion && (want === undefined || want === "promotion")) {
        items.push({
          id: promotionId(node.id),
          kind: "promotion",
          target_id: node.id,
          confidence: promotion.confidence,
          evidence: node.evidence,
          cross_domain: false,
          title: node.title,
          path: null,
          proposal: { type: promotion.type, confidence: promotion.confidence },
        });
      }
      const merge = mergeVisible(node);
      if (merge && (want === undefined || want === "merge")) {
        items.push({
          id: mergeId(node.id),
          kind: "merge",
          target_id: node.id,
          confidence: merge.similarity ?? null,
          evidence: node.evidence,
          cross_domain: false,
          title: node.title,
          path: null,
          proposal: { into: merge.into, ...(merge.similarity !== undefined ? { similarity: merge.similarity } : {}) },
        });
      }
    }
  }

  const min = options.minConfidence;
  const filtered = min === undefined ? items : items.filter((item) => item.confidence !== null && item.confidence >= min);
  return filtered.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

async function itemOrThrow(store: Store, settings: GraphSettings, id: string): Promise<ReviewItem> {
  const found = (await listReviewItems(store, settings)).find((item) => item.id === id);
  if (!found) throw new ReviewError("not-found", `Review item "${id}" is not in the queue.`);
  return found;
}

/** Refuse a decision that has no graph operation. Call this before the autonomy gate. */
export function checkReviewDecision(item: ReviewItem, decision: ReviewDecision): void {
  if (decision === "reassign") throw new ReviewError("conflict", "No graph operation reassigns a review item.");
  if (decision === "merge" && item.kind !== "merge") throw new ReviewError("conflict", "Merge applies to a merge proposal.");
  if (item.kind === "unlinked_note" && decision === "reject") {
    throw new ReviewError("conflict", "Reject does not apply to an unlinked note. Ignore is not this endpoint.");
  }
  if (item.kind === "unlinked_note") throw new ReviewError("conflict", "No graph operation confirms an unlinked note.");
}

async function confirmItem(store: Store, model: ModelLoadResult, settings: GraphSettings, item: ReviewItem): Promise<DecideResult["results"][number]> {
  if (item.kind === "edge") {
    await acceptEdge(store, item.target_id);
    return { id: item.id, kind: item.kind, outcome: "confirmed" };
  }
  if (item.kind === "promotion") {
    const proposal = item.proposal;
    if (!proposal || typeof proposal.type !== "string" || typeof proposal.confidence !== "number") {
      throw new ReviewError("conflict", `Promotion "${item.id}" has no stored type and confidence.`);
    }
    await promote(store, model, settings, { id: item.target_id, type: proposal.type, confidence: proposal.confidence });
    return { id: item.id, kind: item.kind, outcome: "confirmed" };
  }
  if (item.kind === "merge") {
    const into = item.proposal?.into;
    if (typeof into !== "string") throw new ReviewError("conflict", `Merge "${item.id}" has no stored target.`);
    await mergeWorking(store, model, settings, item.target_id, into);
    return { id: item.id, kind: item.kind, outcome: "merged" };
  }
  throw new ReviewError("conflict", "No graph operation confirms an unlinked note.");
}

async function rejectItem(store: Store, settings: GraphSettings, item: ReviewItem): Promise<DecideResult["results"][number]> {
  if (item.kind === "edge") {
    await rejectEdge(store, item.target_id);
    return { id: item.id, kind: item.kind, outcome: "rejected" };
  }
  if (item.kind === "promotion") {
    await rejectPromotion(store, item.target_id);
    return { id: item.id, kind: item.kind, outcome: "rejected" };
  }
  if (item.kind === "merge") {
    // Clear the stored proposal. This slice does not write merge_proposal again.
    await store.graph.updateNode(item.target_id, { props: { merge_rejected: true, merge_proposal: null } });
    return { id: item.id, kind: item.kind, outcome: "rejected" };
  }
  throw new ReviewError("conflict", "Reject does not apply to an unlinked note. Ignore is not this endpoint.");
}

/**
 * Write one review decision to the graph, or confirm every item at or above `minConfidence` when `id` is `bulk`.
 * Reassign is refused. No operation in this module links an unlinked note.
 */
export async function decideReviewItem(store: Store, model: ModelLoadResult, settings: GraphSettings, request: DecideRequest): Promise<DecideResult> {
  if (!(REVIEW_DECISIONS as readonly string[]).includes(request.decision)) {
    throw new ReviewError("bad-param", `decision must be one of ${REVIEW_DECISIONS.join(", ")}.`);
  }
  if (request.decision === "reassign") throw new ReviewError("conflict", "No graph operation reassigns a review item.");
  if (request.id === BULK_REVIEW_ID) {
    if (request.decision !== "confirm") throw new ReviewError("bad-param", "Bulk-accept only confirms items.");
    if (request.minConfidence === undefined) throw new ReviewError("bad-param", "Bulk-accept needs min_confidence.");
    checkShare(request.minConfidence, "min_confidence");
    const min = request.minConfidence;
    return store.graph.atomic(async () => {
      const chosen = (await listReviewItems(store, settings)).filter((item) => item.confidence !== null && item.confidence >= min && item.kind !== "unlinked_note");
      const results: DecideResult["results"] = [];
      for (const item of chosen) results.push(await confirmItem(store, model, settings, item));
      return { id: BULK_REVIEW_ID, decision: "confirm" as const, applied: results.length > 0, results };
    });
  }
  const item = await itemOrThrow(store, settings, request.id);
  checkReviewDecision(item, request.decision);
  const outcome = await (request.decision === "reject" ? rejectItem(store, settings, item) : confirmItem(store, model, settings, item));
  // Confirm of a merge proposal is the same write as merge. Both call mergeWorking.
  if (request.decision === "confirm" && item.kind === "merge") outcome.outcome = "merged";
  return { id: item.id, decision: request.decision, applied: true, results: [outcome] };
}
