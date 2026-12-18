// Review queue (FEAT-027; 01 · Review queue). The queue is a query over the graph.
// Confirm, reject, and merge call the existing graph operations. This module does not store a second queue.
import type { ModelLoadResult } from "../model/load.ts";
import { acceptEdge, acceptNode, type GraphSettings, realize, rejectEdge, rejectNode } from "../graph/index.ts";
import { PROPOSED, REJECTED, type Store, type StoredEdge, type StoredNode } from "../store/index.ts";
import { mergeWorking, promote, rejectPromotion } from "../working/index.ts";
import { EngineError } from "../errors.ts";
import { isIgnoredNote } from "../ingest/parse.ts";
import { RUN, runOf } from "./batch.ts";

export const REVIEW_KINDS = ["edge", "node", "unlinked_note", "unclassified", "ambiguous", "promotion", "merge", "model_proposal", "realization"] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];
export const REVIEW_DECISIONS = ["confirm", "reject", "merge", "reassign"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];
/** Path id for bulk-accept. It is not a graph id. */
export const BULK_REVIEW_ID = "bulk";

export class ReviewError extends EngineError<"not-found" | "bad-param" | "conflict"> {
  constructor(code: ReviewError["code"], message: string) {
    super(code, message, code);
    this.name = "ReviewError";
  }
}

export interface ReviewItem {
  /** Queue id: `edge:<id>`, `node:<id>`, `note:<id>`, `unclassified:<id>`, `ambiguous:<id>`, `promotion:<id>`, `merge:<id>`, `model:<id>`, or `realization:<id>`. */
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
  /** Who stored the item (`created_by` of the edge or node). Null when not recorded (FEAT-059). */
  proposed_by: string | null;
  /** When the edge was recorded or the node was created. Null when not recorded (FEAT-059). */
  recorded_at: string | null;
  /** Every node the item names: edge ends, the old edge's ends, the merge target, the item's own node (FEAT-059). */
  nodes: ReviewNodeRef[];
  /** Edge and node proposals that change a current item: its confidence now (FEAT-059, FEAT-060). Same as `original.confidence`. */
  previous_confidence: number | null;
  /** Edge and node proposals that change a current item: the item as it is now. Null for a new item and other kinds (FEAT-060). */
  original: Record<string, unknown> | null;
  /** Successor edge items: the current edge that accept retires. Null for other items (FEAT-059). */
  replaces: { id: string; type: string; from: string; to: string } | null;
  /** Merge items: the working edges that follow the item to the merge target (FEAT-059). */
  follows: { id: string; relation: string; direction: "out" | "in"; other: string }[];
  /** The review batch that holds the item: the ingest run that proposed it, split by the batch size. Null when no run proposed it (FEAT-069). */
  batch: string | null;
}

/** A node named by a review item, with what the item panel draws (FEAT-059). */
export interface ReviewNodeRef {
  id: string;
  kind: string;
  layer: string;
  type: string;
  domain: string | null;
  state: string | null;
  title: string;
  /** A source's kind, such as dashboard (FEAT-071): its card shows this instead of a type and a domain. */
  source_kind?: string;
}

type Detail = { [RUN]?: ReturnType<typeof runOf> } & Pick<ReviewItem, "proposed_by" | "recorded_at" | "nodes" | "previous_confidence" | "original" | "replaces" | "follows" | "batch">;

/** Detail read from the stored edge. `nodes`, `original`, `replaces` and `follows` are filled by `addDetail`. */
function edgeDetail(edge: StoredEdge): Detail {
  return { proposed_by: edge.created_by, recorded_at: edge.recorded_at ?? edge.valid_from, nodes: [], previous_confidence: null, original: null, replaces: null, follows: [], batch: null, [RUN]: runOf(edge.props) };
}

/** Detail read from the stored node. */
function nodeDetail(node: StoredNode): Detail {
  return { proposed_by: node.created_by, recorded_at: node.created_at, nodes: [], previous_confidence: null, original: null, replaces: null, follows: [], batch: null, [RUN]: runOf(node.props) };
}

/** The values of a node that a node proposal can change (FEAT-060). */
function nodeValues(n: StoredNode): Record<string, unknown> {
  const props = Object.fromEntries(Object.entries(n.props).filter(([k]) => !["proposes", "edited_by", "edited_at", "accepted_at", "rationale", "previous_version", "rejected_at", "superseded_by", "review_run"].includes(k)));
  return { type: n.type, title: n.title, summary: n.summary, state: n.state, confidence: n.confidence, props };
}

function nodeRef(n: StoredNode): ReviewNodeRef {
  const sourceKind = n.kind === "source" && typeof n.props.source_kind === "string" && n.props.source_kind !== "" ? { source_kind: n.props.source_kind } : {};
  return { id: n.id, kind: n.kind, layer: n.layer, type: n.type, domain: n.domain, state: n.state, title: n.title, ...sourceKind };
}

/**
 * Fill the fields the item panel draws (FEAT-059): the nodes each item names, the edge a successor retires,
 * and the working edges a merge moves. One batched node read for the whole list.
 */
async function addDetail(store: Store, items: ReviewItem[]): Promise<void> {
  for (const item of items) {
    if (item.kind === "edge" && typeof item.proposal?.proposes === "string") {
      const old = await store.graph.getEdge(item.proposal.proposes);
      if (old) {
        item.original = {
          id: old.id,
          type: old.type,
          from: old.from,
          to: old.to,
          state: old.state,
          confidence: old.confidence,
          evidence: old.evidence,
          ...(old.type === "DESCRIBES" ? { role: old.props.role === "primary" ? "primary" : "supporting" } : {}),
        };
        item.previous_confidence = old.confidence;
        const p = item.proposal;
        if (old.valid_to === null && (old.type !== p.type || old.from !== p.from || old.to !== p.to)) item.replaces = { id: old.id, type: old.type, from: old.from, to: old.to };
      }
    }
    if (item.kind === "edge" && !item.replaces && typeof item.proposal?.supersedes === "string") {
      const old = await store.graph.getEdge(item.proposal.supersedes);
      if (old) item.replaces = { id: old.id, type: old.type, from: old.from, to: old.to };
    }
    if (item.kind === "node" && typeof item.proposal?.proposes === "string") {
      const old = await store.graph.getNode(item.proposal.proposes);
      if (old) {
        item.original = { id: old.id, ...nodeValues(old) };
        item.previous_confidence = old.confidence;
      }
    }
    if (item.kind === "merge") {
      const out = await store.graph.findEdges({ from: item.target_id, layer: "working", current: true });
      const inc = await store.graph.findEdges({ to: item.target_id, layer: "working", current: true });
      item.follows = [
        ...out.map((e) => ({ id: e.id, relation: e.type, direction: "out" as const, other: e.to })),
        ...inc.map((e) => ({ id: e.id, relation: e.type, direction: "in" as const, other: e.from })),
      ];
    }
  }
  const named = (item: ReviewItem): string[] => {
    const p = item.proposal ?? {};
    const ids = [item.target_id];
    if (item.kind === "edge") ids.splice(0, 1, ...[p.from, p.to].filter((v): v is string => typeof v === "string"));
    if (item.kind === "node" && typeof p.proposes === "string") ids.push(p.proposes);
    if (item.replaces) ids.push(item.replaces.from, item.replaces.to);
    if (item.kind === "merge" && typeof p.into === "string") ids.push(p.into);
    for (const f of item.follows) ids.push(f.other);
    return [...new Set(ids)];
  };
  const all = [...new Set(items.flatMap(named))];
  const found = all.length > 0 ? await store.graph.getNodes(all) : [];
  const byId = new Map(found.map((n) => [n.id, nodeRef(n)]));
  for (const item of items) item.nodes = named(item).flatMap((id) => byId.get(id) ?? []);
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
  /**
   * Used when `id` is `bulk`, instead of `minConfidence`: the queue ids to decide, whatever their confidence (FEAT-069, D58).
   * Confirm decides the kinds a bulk confirm can write; reject decides every kind that has a reject. Others are skipped.
   */
  ids?: string[];
  /** Domain id for a reassign decision (01 · Review queue). */
  domain?: string;
  /**
   * Called with the current edge each confirmed edge item leaves and the edges the accept closed, so the
   * caller can write note links back to the vault.
   */
  onEdgeAccepted?: EdgeAccepted;
}

export type EdgeAccepted = (edgeId: string, closed: readonly string[]) => void;

export interface DecideResult {
  id: string;
  decision: ReviewDecision;
  /** True when this call wrote the graph. */
  applied: boolean;
  results: { id: string; kind: ReviewKind; outcome: "confirmed" | "rejected" | "merged" | "reassigned" | "realized" }[];
  /** Bulk with ids: ids not decided, because they are no longer in the queue or need a decision of their own. */
  skipped?: string[];
}

const edgeId = (id: string) => `edge:${id}`;
const nodeProposalId = (id: string) => `node:${id}`;
const noteId = (id: string) => `note:${id}`;
const unclassifiedId = (id: string) => `unclassified:${id}`;
const ambiguousId = (id: string) => `ambiguous:${id}`;
const promotionId = (id: string) => `promotion:${id}`;
const mergeId = (id: string) => `merge:${id}`;
const modelId = (id: string) => `model:${id}`;
const realizationId = (id: string) => `realization:${id}`;

const PREFIX_KIND: Record<string, ReviewKind> = {
  edge: "edge",
  node: "node",
  note: "unlinked_note",
  unclassified: "unclassified",
  ambiguous: "ambiguous",
  promotion: "promotion",
  merge: "merge",
  model: "model_proposal",
  realization: "realization",
};

/** Infer the review kind from a queue item ID prefix, or undefined for an unknown prefix. */
export function kindFromReviewId(id: string): ReviewKind | undefined {
  const sep = id.indexOf(":");
  return sep > 0 ? PREFIX_KIND[id.slice(0, sep)] : undefined;
}

/** Kinds a bulk confirm can write. A note has no confidence decision. A model proposal is a file apply. */
export const BULK_KINDS = new Set<ReviewKind>(["edge", "node", "promotion", "merge", "realization"]);

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}


/**
 * A live working node still shows a promotion after rejection only when evidence has grown.
 * `confidence` is the relevance a person or an agent set, null when nobody did; `score` is the
 * classifier's certainty, shown with the proposal and never written as the node's confidence (FEAT-070).
 */
function promotionVisible(node: StoredNode, settings: GraphSettings): { type: string; confidence: number | null; score: number | null; state?: "target" } | undefined {
  const raw = node.props.promotion_proposal;
  if (!isObject(raw) || typeof raw.type !== "string" || raw.type === "") return undefined;
  const rejectedAt = node.props.promotion_rejected_evidence;
  if (typeof rejectedAt === "number" && node.evidence.length < rejectedAt + settings.minEvidence) return undefined;
  const confidence = typeof raw.confidence === "number" ? raw.confidence : null;
  const score = typeof raw.score === "number" ? raw.score : null;
  // An extracted planned item is proposed as a target element (01 · Where extracted content goes).
  return { type: raw.type, confidence, score, ...(raw.state === "target" ? { state: "target" as const } : {}) };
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
    // FEAT-060: the queue lists proposals, whatever their confidence.
    const edges: StoredEdge[] = await store.graph.findEdges({
      layer: "core",
      current: true,
      proposals: "only",
      ...(options.minConfidence !== undefined ? { minConfidence: options.minConfidence } : {}),
    });
    const endIds = [...new Set(edges.flatMap((e) => [e.from, e.to]))];
    const ends = endIds.length > 0 ? await store.graph.getNodes(endIds) : [];
    const byId = new Map(ends.map((n) => [n.id, n]));
    for (const edge of edges) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      const cross = from?.kind === "entity" && to?.kind === "entity" && from.domain !== null && to.domain !== null && from.domain !== to.domain;
      const supersedes = typeof edge.props.supersedes === "string" ? edge.props.supersedes : undefined;
      const proposes = typeof edge.props.proposes === "string" ? edge.props.proposes : undefined;
      items.push({
        ...edgeDetail(edge),
        id: edgeId(edge.id),
        kind: "edge",
        target_id: edge.id,
        confidence: edge.confidence,
        evidence: edge.evidence,
        cross_domain: cross,
        title: null,
        path: null,
        proposal: {
          type: edge.type,
          from: edge.from,
          to: edge.to,
          state: edge.state,
          confidence: edge.confidence,
          ...(proposes ? { proposes } : {}),
          ...(supersedes ? { supersedes } : {}),
          ...(edge.props.retire === true ? { retire: true } : {}),
          ...(edge.type === "DESCRIBES" ? { role: edge.props.role === "primary" ? "primary" : "supporting" } : {}),
        },
      });
    }
  }

  if (want === undefined || want === "node") {
    for (const node of await store.graph.findNodes({ layer: "core", proposals: "only" })) {
      const proposes = typeof node.props.proposes === "string" ? node.props.proposes : undefined;
      items.push({
        ...nodeDetail(node),
        id: nodeProposalId(node.id),
        kind: "node",
        target_id: node.id,
        confidence: node.confidence,
        evidence: node.evidence,
        cross_domain: false,
        title: node.title,
        path: null,
        proposal: { ...nodeValues(node), ...(proposes ? { proposes } : {}) },
      });
    }
  }

  if (want === undefined || want === "unlinked_note" || want === "unclassified" || want === "ambiguous") {
    const notePropsFilter =
      want === "ambiguous" ? ['"ambiguous_classification"'] : want === "unclassified" ? ['"unclassified"'] : undefined;
    const notes = await store.graph.findNodes({
      kind: "note",
      layer: "core",
      excludeStatus: ["archived"],
      unlinked: true,
      ...(notePropsFilter ? { propsContainsAny: notePropsFilter } : {}),
    });
    for (const note of notes) {
      // Same rule as the ingest report: no entity link, not a hub, not ignored.
      // A rejected classification clears both marks, so the note stays as an unlinked note (FEAT-027 behaviour 22).
      if (note.props.note_kind === "hub" || isIgnoredNote(note.props)) continue;
      const path = typeof note.props.path === "string" ? note.props.path : null;
      const ambiguous = isObject(note.props.ambiguous_classification);
      const unclassified = note.props.unclassified === true;
      if (ambiguous && (want === undefined || want === "ambiguous")) {
        const proposal = note.props.ambiguous_classification as Record<string, unknown>;
        items.push({
        ...nodeDetail(note),
          id: ambiguousId(note.id),
          kind: "ambiguous",
          target_id: note.id,
          // The classifier's domain score, shown with the proposal. A note has no confidence of its own (FEAT-070).
          confidence: typeof proposal.confidence === "number" ? proposal.confidence : null,
          evidence: note.evidence,
          cross_domain: false,
          title: note.title,
          path,
          proposal,
        });
        continue;
      }
      if (unclassified && (want === undefined || want === "unclassified")) {
        items.push({
        ...nodeDetail(note),
          id: unclassifiedId(note.id),
          kind: "unclassified",
          target_id: note.id,
          confidence: null,
          evidence: note.evidence,
          cross_domain: false,
          title: note.title,
          path,
          proposal: { reasons: note.props.review_reasons ?? [] },
        });
        continue;
      }
      if (!ambiguous && !unclassified && (want === undefined || want === "unlinked_note")) {
        items.push({
        ...nodeDetail(note),
          id: noteId(note.id),
          kind: "unlinked_note",
          target_id: note.id,
          confidence: null,
          evidence: note.evidence,
          cross_domain: false,
          title: note.title,
          path,
          proposal: isObject(note.props.ingest_proposal) ? note.props.ingest_proposal : null,
        });
      }
    }
  }

  if (want === undefined || want === "promotion" || want === "merge" || want === "model_proposal") {
    const workingPropsFilter =
      want === "model_proposal"
        ? ['"model_proposal"']
        : want === "merge"
          ? ['"merge_proposal"']
          : want === "promotion"
            ? ['"promotion_proposal"']
            : ['"model_proposal"', '"promotion_proposal"', '"merge_proposal"'];
    const working = await store.graph.findNodes({
      layer: "working",
      kind: "entity",
      excludeStatus: ["archived"],
      propsContainsAny: workingPropsFilter,
    });
    for (const node of working) {
      const model = isObject(node.props.model_proposal) ? node.props.model_proposal : undefined;
      if (model && typeof model.id === "string" && node.props.model_rejected !== true && (want === undefined || want === "model_proposal")) {
        items.push({
        ...nodeDetail(node),
          id: modelId(node.id),
          kind: "model_proposal",
          target_id: node.id,
          confidence: node.confidence,
          evidence: node.evidence,
          cross_domain: false,
          title: node.title,
          path: null,
          proposal: { id: model.id },
        });
        continue;
      }
      // One item per working node: a merge item hides the promotion item (FEAT-027 behaviour 21).
      const merge = mergeVisible(node);
      const promotion = merge ? undefined : promotionVisible(node, settings);
      if (promotion && (want === undefined || want === "promotion")) {
        items.push({
        ...nodeDetail(node),
          id: promotionId(node.id),
          kind: "promotion",
          target_id: node.id,
          confidence: promotion.confidence,
          evidence: node.evidence,
          cross_domain: false,
          title: node.title,
          path: null,
          proposal: {
            type: promotion.type,
            confidence: promotion.confidence,
            ...(promotion.score !== null ? { score: promotion.score } : {}),
            ...(promotion.state ? { state: promotion.state } : {}),
          },
        });
      }
      if (merge && (want === undefined || want === "merge")) {
        items.push({
        ...nodeDetail(node),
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

  if (want === undefined || want === "realization") {
    const entities = await store.graph.findNodes({
      kind: "entity",
      layer: "core",
      state: "target",
      excludeStatus: ["archived"],
      propsContainsAny: ['"realization_candidate"'],
    });
    for (const node of entities) {
      if (node.state !== "target" || node.props.realization_rejected === true || !isObject(node.props.realization_candidate)) continue;
      const candidate = node.props.realization_candidate;
      items.push({
        ...nodeDetail(node),
        id: realizationId(node.id),
        kind: "realization",
        target_id: node.id,
        confidence: node.confidence,
        evidence: typeof candidate.evidence === "string" ? [candidate.evidence] : node.evidence,
        cross_domain: false,
        title: node.title,
        path: null,
        proposal: candidate,
      });
    }
  }

  const min = options.minConfidence;
  const filtered = min === undefined ? items : items.filter((item) => item.confidence !== null && item.confidence >= min);
  await addDetail(store, filtered);
  return filtered.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

async function itemOrThrow(store: Store, settings: GraphSettings, id: string): Promise<ReviewItem> {
  const kind = kindFromReviewId(id);
  const found = kind ? (await listReviewItems(store, settings, { kind })).find((item) => item.id === id) : undefined;
  if (!found) throw new ReviewError("not-found", `Review item "${id}" is not in the queue.`);
  return found;
}

const NOTE_KINDS = new Set<ReviewKind>(["unlinked_note", "unclassified", "ambiguous"]);

/** Refuse a decision that has no graph operation. Call this before the autonomy gate. */
export function checkReviewDecision(item: ReviewItem, decision: ReviewDecision): void {
  if (decision === "reassign") {
    if (!NOTE_KINDS.has(item.kind)) throw new ReviewError("conflict", "Reassign applies to a note in the review queue.");
    return;
  }
  if (decision === "merge" && item.kind !== "merge") throw new ReviewError("conflict", "Merge applies to a merge proposal.");
  if (item.kind === "unlinked_note" && decision === "reject") {
    throw new ReviewError("conflict", "Reject does not apply to an unlinked note. Ignore is not this endpoint.");
  }
  if (item.kind === "unlinked_note") throw new ReviewError("conflict", "No graph operation confirms an unlinked note.");
  if ((item.kind === "ambiguous" || item.kind === "unclassified") && decision === "confirm") {
    throw new ReviewError("conflict", "Confirm does not link a note. Reassign writes the domain.");
  }
}

/**
 * The end of an edge item that is not a current node yet: a node proposal (or a rejected one) that the edge
 * names, such as a new node of the same agent change set (FEAT-073).
 */
async function pendingEnd(store: Store, item: ReviewItem): Promise<StoredNode | undefined> {
  const ends = [item.proposal?.from, item.proposal?.to].filter((v): v is string => typeof v === "string");
  const nodes = ends.length > 0 ? await store.graph.getNodes(ends) : [];
  return nodes.find((n) => n.status === PROPOSED || n.status === REJECTED);
}

function pendingEndError(item: ReviewItem, end: StoredNode): ReviewError {
  return end.status === PROPOSED
    ? new ReviewError("conflict", `${item.id} names ${end.id}, which is still a node proposal; decide node:${end.id} first.`)
    : new ReviewError("conflict", `${item.id} names ${end.id}, which a person rejected.`);
}

/** Accept order (FEAT-073 AC-073.14): node proposals before edge proposals, so an edge's new end exists when it is accepted. */
function nodesFirst(items: ReviewItem[]): ReviewItem[] {
  return [...items.filter((i) => i.kind === "node"), ...items.filter((i) => i.kind !== "node")];
}

async function confirmItem(
  store: Store,
  model: ModelLoadResult,
  settings: GraphSettings,
  item: ReviewItem,
  onEdgeAccepted?: EdgeAccepted,
): Promise<DecideResult["results"][number]> {
  if (item.kind === "edge") {
    const end = await pendingEnd(store, item);
    if (end) throw pendingEndError(item, end);
    const accepted = await acceptEdge(store, item.target_id);
    onEdgeAccepted?.(accepted.edge_id, accepted.superseded);
    return { id: item.id, kind: item.kind, outcome: "confirmed" };
  }
  if (item.kind === "node") {
    await acceptNode(store, model, item.target_id);
    return { id: item.id, kind: item.kind, outcome: "confirmed" };
  }
  if (item.kind === "promotion") {
    const proposal = item.proposal;
    if (!proposal || typeof proposal.type !== "string") throw new ReviewError("conflict", `Promotion "${item.id}" has no stored type.`);
    // FEAT-070: the node takes the relevance a person or an agent set, or is unrated. The classifier score is not used.
    await promote(store, model, settings, {
      id: item.target_id,
      type: proposal.type,
      ...(typeof proposal.confidence === "number" ? { confidence: proposal.confidence } : {}),
      ...(proposal.state === "target" ? { state: "target" as const } : {}),
    });
    return { id: item.id, kind: item.kind, outcome: "confirmed" };
  }
  if (item.kind === "merge") {
    const into = item.proposal?.into;
    if (typeof into !== "string") throw new ReviewError("conflict", `Merge "${item.id}" has no stored target.`);
    await mergeWorking(store, model, settings, item.target_id, into);
    return { id: item.id, kind: item.kind, outcome: "merged" };
  }
  if (item.kind === "realization") {
    await realize(store, model, item.target_id);
    await store.graph.updateNode(item.target_id, { props: { realization_candidate: null } });
    return { id: item.id, kind: item.kind, outcome: "realized" };
  }
  if (item.kind === "model_proposal") {
    await store.graph.updateNode(item.target_id, { props: { model_proposal: null, model_accepted: true } });
    return { id: item.id, kind: item.kind, outcome: "confirmed" };
  }
  throw new ReviewError("conflict", "No graph operation confirms an unlinked note.");
}

/**
 * Reject a node proposal and the open edge proposals of its batch that name it (FEAT-073 AC-073.16): those
 * edges cannot apply without the node. Returns the queue ids of the edges it rejected.
 */
async function rejectNodeWithEdges(store: Store, id: string): Promise<string[]> {
  return store.graph.atomic(async () => {
    const node = await store.graph.getNode(id);
    await rejectNode(store, id);
    const run = runOf(node?.props)?.id;
    if (!run) return [];
    const naming = [
      ...(await store.graph.findEdges({ from: id, layer: "core", current: true, proposals: "only" })),
      ...(await store.graph.findEdges({ to: id, layer: "core", current: true, proposals: "only" })),
    ].filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i && runOf(e.props)?.id === run);
    for (const e of naming) await rejectEdge(store, e.id);
    return naming.map((e) => edgeId(e.id));
  });
}

async function rejectItem(store: Store, settings: GraphSettings, item: ReviewItem): Promise<DecideResult["results"]> {
  if (item.kind === "edge") {
    await rejectEdge(store, item.target_id);
    return [{ id: item.id, kind: item.kind, outcome: "rejected" }];
  }
  if (item.kind === "node") {
    const edges = await rejectNodeWithEdges(store, item.target_id);
    return [{ id: item.id, kind: item.kind, outcome: "rejected" }, ...edges.map((id) => ({ id, kind: "edge" as const, outcome: "rejected" as const }))];
  }
  return [await rejectOther(store, item)];
}

async function rejectOther(store: Store, item: ReviewItem): Promise<DecideResult["results"][number]> {
  if (item.kind === "promotion") {
    await rejectPromotion(store, item.target_id);
    return { id: item.id, kind: item.kind, outcome: "rejected" };
  }
  if (item.kind === "merge") {
    // Clear the stored proposal. This slice does not write merge_proposal again.
    await store.graph.updateNode(item.target_id, { props: { merge_rejected: true, merge_proposal: null } });
    return { id: item.id, kind: item.kind, outcome: "rejected" };
  }
  if (item.kind === "ambiguous" || item.kind === "unclassified") {
    await store.graph.updateNode(item.target_id, {
      props: { classification_rejected: true, ambiguous_classification: null, unclassified: null },
    });
    return { id: item.id, kind: item.kind, outcome: "rejected" };
  }
  if (item.kind === "model_proposal") {
    await store.graph.updateNode(item.target_id, { props: { model_rejected: true, model_proposal: null } });
    return { id: item.id, kind: item.kind, outcome: "rejected" };
  }
  if (item.kind === "realization") {
    await store.graph.updateNode(item.target_id, { props: { realization_rejected: true, realization_candidate: null } });
    return { id: item.id, kind: item.kind, outcome: "rejected" };
  }
  throw new ReviewError("conflict", "Reject does not apply to an unlinked note. Ignore is not this endpoint.");
}

async function reassignItem(store: Store, model: ModelLoadResult, item: ReviewItem, domain: string): Promise<DecideResult["results"][number]> {
  if (!model.domains.some((entry) => entry.id === domain)) {
    throw new ReviewError("bad-param", `Domain "${domain}" is not in the model.`);
  }
  await store.graph.updateNode(item.target_id, {
    domain,
    props: {
      assigned_domain: domain,
      review_decision: "reassign",
      ambiguous_classification: null,
      unclassified: null,
    },
  });
  return { id: item.id, kind: item.kind, outcome: "reassigned" };
}

/** Which of `items` a bulk decision with ids decides: confirm the bulk kinds; reject every kind but an unlinked note. */
export function bulkDecidable(item: ReviewItem, decision: ReviewDecision): boolean {
  if (decision === "confirm") return BULK_KINDS.has(item.kind);
  if (decision === "reject") return item.kind !== "unlinked_note";
  return false;
}

/** Confirm or reject the listed queue items in one transaction, each as its own decision would (FEAT-069). */
async function decideMany(
  store: Store,
  model: ModelLoadResult,
  settings: GraphSettings,
  decision: ReviewDecision,
  ids: string[],
  onEdgeAccepted?: EdgeAccepted,
): Promise<DecideResult> {
  if (decision !== "confirm" && decision !== "reject") throw new ReviewError("bad-param", "A bulk decision with ids confirms or rejects.");
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === "string" && id !== "")) {
    throw new ReviewError("bad-param", "ids must be a non-empty list of queue ids.");
  }
  return store.graph.atomic(async () => {
    const want = new Set(ids);
    const open = (await listReviewItems(store, settings)).filter((item) => want.has(item.id));
    const chosen = nodesFirst(open.filter((item) => bulkDecidable(item, decision)));
    const results: DecideResult["results"] = [];
    const done = new Set<string>();
    for (const item of chosen) {
      if (done.has(item.id)) continue;
      if (decision === "reject") {
        for (const r of await rejectItem(store, settings, item)) {
          if (done.has(r.id)) continue;
          done.add(r.id);
          results.push(r);
        }
        continue;
      }
      // An edge whose new end stays a proposal (its node is not in this decision) stays open.
      if (item.kind === "edge" && (await pendingEnd(store, item))) continue;
      results.push(await confirmItem(store, model, settings, item, onEdgeAccepted));
      done.add(item.id);
    }
    const skipped = ids.filter((id) => !done.has(id));
    return { id: BULK_REVIEW_ID, decision, applied: results.length > 0, results, ...(skipped.length > 0 ? { skipped } : {}) };
  });
}

/**
 * Write one review decision to the graph, or confirm every item at or above `minConfidence` when `id` is `bulk`.
 * Reassign writes the chosen domain on the note (01 · Review queue). Confirm does not link an unlinked note.
 */
export async function decideReviewItem(store: Store, model: ModelLoadResult, settings: GraphSettings, request: DecideRequest): Promise<DecideResult> {
  if (!(REVIEW_DECISIONS as readonly string[]).includes(request.decision)) {
    throw new ReviewError("bad-param", `decision must be one of ${REVIEW_DECISIONS.join(", ")}.`);
  }
  if (request.id === BULK_REVIEW_ID) {
    if (request.ids !== undefined) return decideMany(store, model, settings, request.decision, request.ids, request.onEdgeAccepted);
    if (request.decision !== "confirm") throw new ReviewError("bad-param", "Bulk-accept only confirms items.");
    if (request.minConfidence === undefined) throw new ReviewError("bad-param", "Bulk-accept needs min_confidence.");
    checkShare(request.minConfidence, "min_confidence");
    const min = request.minConfidence;
    return store.graph.atomic(async () => {
      const chosen = nodesFirst((await listReviewItems(store, settings)).filter((item) => item.confidence !== null && item.confidence >= min && BULK_KINDS.has(item.kind)));
      const results: DecideResult["results"] = [];
      for (const item of chosen) {
        if (item.kind === "edge" && (await pendingEnd(store, item))) continue;
        results.push(await confirmItem(store, model, settings, item, request.onEdgeAccepted));
      }
      return { id: BULK_REVIEW_ID, decision: "confirm" as const, applied: results.length > 0, results };
    });
  }
  const item = await itemOrThrow(store, settings, request.id);
  checkReviewDecision(item, request.decision);
  if (request.decision === "reassign") {
    if (typeof request.domain !== "string" || request.domain === "") throw new ReviewError("bad-param", "Reassign needs a domain.");
    const outcome = await reassignItem(store, model, item, request.domain);
    return { id: item.id, decision: request.decision, applied: true, results: [outcome] };
  }
  const results = request.decision === "reject" ? await rejectItem(store, settings, item) : [await confirmItem(store, model, settings, item, request.onEdgeAccepted)];
  // Confirm of a merge proposal is the same write as merge. Both call mergeWorking.
  if (request.decision === "confirm" && item.kind === "merge") results[0]!.outcome = "merged";
  return { id: item.id, decision: request.decision, applied: true, results };
}
