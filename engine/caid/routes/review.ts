// caid handlers for the review queue (FEAT-027): `review.list` and `review.decide`.
// caid serves them for the operation ids in reviewOperations (engine/api/ops/review.ts).
// Ignore stays on POST /ingest/items/{id}/decide (FEAT-021). This file does not change that route.
import { toApiError } from "../../api/index.ts";
import { decide, type Action, type AutonomyGate, type Decision } from "../../autonomy/index.ts";
import type { GraphSettings } from "../../graph/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import {
  bulkDecidable,
  BULK_REVIEW_ID,
  DEFAULT_MAX_BATCH_SIZE,
  groupBatches,
  withoutRun,
  checkReviewDecision,
  decideReviewItem,
  type DecideResult,
  type EdgeAccepted,
  kindFromReviewId,
  listReviewItems,
  REVIEW_DECISIONS,
  REVIEW_KINDS,
  type ReviewItem,
  type ReviewKind,
  ReviewError,
} from "../../review/index.ts";
import type { MigrationReport, Store } from "../../store/index.ts";
import { vaultRoot, writeBackNoteLinks, type WriteBackFinding } from "../../ingest/writeback.ts";
import { ProposalError } from "../../model/propose/index.ts";
import { gate, type Handler, queued, type RequestContext } from "../dispatch.ts";
import { applyStoredProposal, loadStoredProposal } from "./model.ts";

export interface ReviewRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
  /** Workspace folder. Confirm of a model proposal writes the model files here. */
  workspaceDir?: string;
  /** Migrates the live database after a confirmed model proposal is written (see ProposalRouteContext). */
  migrate?: () => Promise<MigrationReport | undefined>;
  /** Live workspace.yaml content. `review.max_batch_size` sets the largest batch (FEAT-069). */
  workspace?: unknown;
}

/** `review.max_batch_size` from workspace.yaml, default 15 (FEAT-069). */
export function readMaxBatchSize(workspace: unknown): number {
  const review = typeof workspace === "object" && workspace !== null ? (workspace as Record<string, unknown>).review : undefined;
  const raw = typeof review === "object" && review !== null ? (review as Record<string, unknown>).max_batch_size : undefined;
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 1 ? raw : DEFAULT_MAX_BATCH_SIZE;
}

/** Turn a refusal into its API error (B-8), so the queue answers the same code wherever it is called from. */
function asApi(e: unknown): never {
  throw toApiError(e) ?? e;
}

function requireFields(body: Record<string, unknown>, allowed: Set<string>): void {
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) throw new ReviewError("bad-param", `Unknown field "${key}".`);
  }
}

/**
 * The agent filters of `GET /review` (FEAT-073): `node` matches the item's target or any node it names,
 * `proposer` its `proposed_by`, and `batch` a batch id or the run id of all its parts. Undefined without filters.
 */
function listFilter(query: Record<string, unknown>): ((item: ReviewItem) => boolean) | undefined {
  const text = (name: string): string | undefined => {
    const v = query[name];
    if (v === undefined) return undefined;
    if (typeof v !== "string" || v === "") throw new ReviewError("bad-param", `${name} must be a non-empty string.`);
    return v;
  };
  const node = text("node");
  const proposer = text("proposer");
  const batch = text("batch");
  if (node === undefined && proposer === undefined && batch === undefined) return undefined;
  return (item) =>
    (node === undefined || item.target_id === node || item.nodes.some((n) => n.id === node)) &&
    (proposer === undefined || item.proposed_by === proposer) &&
    (batch === undefined || item.batch === batch || (item.batch?.startsWith(`${batch}.`) ?? false));
}

function confidenceOf(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !(value >= 0 && value <= 1)) throw new ReviewError("bad-param", `${name} must be a number from 0 to 1.`);
  return value;
}

async function domainOf(store: Store, model: ModelLoadResult, item: ReviewItem): Promise<string | undefined> {
  if (item.kind === "promotion" && typeof item.proposal?.type === "string") {
    return model.types.find((t) => t.name === item.proposal?.type)?.domain;
  }
  if (item.kind === "merge" && typeof item.proposal?.into === "string") {
    return (await store.graph.getNode(item.proposal.into))?.domain ?? undefined;
  }
  if (item.kind === "edge" && typeof item.proposal?.from === "string") {
    return (await store.graph.getNode(item.proposal.from))?.domain ?? undefined;
  }
  return (await store.graph.getNode(item.target_id))?.domain ?? undefined;
}

/**
 * The review decision uses `review.decide`.
 * A confirm that promotes or merges also uses `working.promote` or `working.merge` (01 · Autonomy levels).
 * A confirm that realizes a target uses `target.realize`. A model confirm uses `model.change`.
 */
function actionsFor(item: ReviewItem, decision: string, domain: string | undefined): Omit<Action, "actor" | "profile">[] {
  const review: Omit<Action, "actor" | "profile"> = {
    class: "review.decide",
    ...(domain ? { domain } : {}),
    targets: [item.id],
    summary: `${decision} ${item.id}`,
  };
  const follow: Omit<Action, "actor" | "profile">[] = [];
  if (decision === "confirm" && item.kind === "promotion") {
    const type = typeof item.proposal?.type === "string" ? item.proposal.type : undefined;
    follow.push({
      class: "working.promote",
      ...(domain ? { domain } : {}),
      ...(type ? { target_type: type } : {}),
      ...(item.confidence !== null ? { confidence: item.confidence } : {}),
      targets: [item.target_id],
      summary: `promote ${item.target_id}`,
    });
  }
  if ((decision === "confirm" || decision === "merge") && item.kind === "merge") {
    const into = typeof item.proposal?.into === "string" ? item.proposal.into : item.target_id;
    follow.push({
      class: "working.merge",
      ...(domain ? { domain } : {}),
      targets: [item.target_id, into],
      summary: `merge ${item.target_id}`,
    });
  }
  if (decision === "confirm" && item.kind === "realization") {
    follow.push({
      class: "target.realize",
      ...(domain ? { domain } : {}),
      targets: [item.target_id],
      summary: `realize ${item.target_id}`,
    });
  }
  if (decision === "confirm" && item.kind === "model_proposal") {
    follow.push({
      class: "model.change",
      targets: [item.target_id],
      summary: `apply model proposal ${item.target_id}`,
    });
  }
  return [review, ...follow];
}

/**
 * A model proposal item stores only the proposal id. Add the stored changes, so the item panel can draw
 * the new types and relations and show the model-file diff (FEAT-059).
 */
function withModelChanges(workspaceDir: string, item: ReviewItem): ReviewItem {
  if (item.kind !== "model_proposal" || typeof item.proposal?.id !== "string") return item;
  const stored = loadStoredProposal(workspaceDir, item.proposal.id);
  if (!stored) return item;
  return {
    ...item,
    proposal: {
      ...item.proposal,
      status: stored.status,
      version: stored.version,
      domains: stored.domains.filter((d) => d.action === "add"),
      types: stored.types.filter((t) => t.action === "add"),
      relations: stored.relations.filter((r) => r.action === "add"),
      expectations: stored.expectations,
      affected_nodes: stored.affected_nodes,
    },
  };
}

/** Decide, then write each note link the confirm made current or closed back to its note (03 · Front matter, D18). */
async function withWriteBack(c: ReviewRouteContext, run: (onEdgeAccepted: EdgeAccepted) => Promise<DecideResult>): Promise<DecideResult & { front_matter?: WriteBackFinding[] }> {
  const accepted: string[] = [];
  const closed: string[] = [];
  const result = await run((edgeId, superseded) => {
    accepted.push(edgeId);
    closed.push(...superseded);
  });
  const root = c.workspaceDir && accepted.length + closed.length > 0 ? vaultRoot(c.workspaceDir) : undefined;
  if (!root) return result;
  const front_matter = await writeBackNoteLinks(c.store, root, [...closed, ...accepted]);
  return front_matter.length > 0 ? { ...result, front_matter } : result;
}

/** Run each class in order. The first queued class stops the write. A refusal throws. */
function firstQueue(autonomy: AutonomyGate, ctx: RequestContext, actions: Omit<Action, "actor" | "profile">[]): Decision | undefined {
  for (const action of actions) {
    const result = gate(autonomy, ctx, action);
    if (result.outcome === "queue") return result;
  }
  return undefined;
}

/** Handlers keyed by the ids in reviewOperations (engine/api/ops/review.ts). */
export function reviewHandlers(c: ReviewRouteContext): Record<string, Handler> {
  const { store, model, settings, autonomy } = c;
  const inFlightList = new Map<string, Promise<ReviewItem[]>>();
  return {
    "review.list": async (ctx) => {
      try {
        requireFields(ctx.query, new Set(["kind", "min_confidence", "node", "proposer", "batch"]));
        const filter = listFilter(ctx.query);
        const kind = ctx.query.kind;
        if (kind !== undefined && (typeof kind !== "string" || !(REVIEW_KINDS as readonly string[]).includes(kind))) {
          throw new ReviewError("bad-param", `kind must be one of ${REVIEW_KINDS.join(", ")}.`);
        }
        const minConfidence = ctx.query.min_confidence !== undefined ? confidenceOf(ctx.query.min_confidence, "min_confidence") : undefined;
        const key = `${kind ?? ""}:${minConfidence ?? ""}`;
        let pending = inFlightList.get(key);
        if (!pending) {
          pending = listReviewItems(store, settings, {
            ...(kind !== undefined ? { kind: kind as ReviewKind } : {}),
            ...(minConfidence !== undefined ? { minConfidence } : {}),
          }).finally(() => inFlightList.delete(key));
          inFlightList.set(key, pending);
        }
        const listed = await pending;
        // Copies, so a shared in-flight list is not changed by grouping.
        const items = (c.workspaceDir ? listed.map((item) => withModelChanges(c.workspaceDir!, item)) : listed).map((item) => ({ ...item }));
        const max_batch_size = readMaxBatchSize(c.workspace);
        // Batches are cut from the whole queue first, so a filter does not change a batch's parts.
        const batches = groupBatches(items, max_batch_size);
        if (!filter) return { items: items.map(withoutRun), batches, max_batch_size };
        const hits = items.filter(filter);
        const held = new Set(hits.map((item) => item.batch));
        return { items: hits.map(withoutRun), batches: batches.filter((b) => held.has(b.id)), max_batch_size };
      } catch (e) {
        asApi(e);
      }
    },

    "review.decide": async (ctx) => {
      try {
        requireFields(ctx.body, new Set(["decision", "min_confidence", "domain", "ids"]));
        const decision = REVIEW_DECISIONS.find((item) => item === ctx.body.decision);
        if (decision === undefined) throw new ReviewError("bad-param", `decision must be one of ${REVIEW_DECISIONS.join(", ")}. Ignore is not this endpoint.`);
        const minConfidence = confidenceOf(ctx.body.min_confidence, "min_confidence");
        const domainName = typeof ctx.body.domain === "string" ? ctx.body.domain : undefined;
        if (ctx.body.domain !== undefined && domainName === undefined) throw new ReviewError("bad-param", "domain must be a domain id.");
        const id = ctx.params.id ?? "";
        if (id === "") throw new ReviewError("bad-param", "The review id is required.");

        const actor = (action: Omit<Action, "actor" | "profile">): Action => ({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });
        if (id === BULK_REVIEW_ID && ctx.body.ids !== undefined) {
          const ids = ctx.body.ids;
          if (!Array.isArray(ids) || ids.length === 0 || !ids.every((x) => typeof x === "string" && x !== "")) throw new ReviewError("bad-param", "ids must be a non-empty list of queue ids.");
          if (decision !== "confirm" && decision !== "reject") throw new ReviewError("bad-param", "A bulk decision with ids confirms or rejects.");
          const want = new Set(ids as string[]);
          const selected = (await listReviewItems(store, settings)).filter((item) => want.has(item.id) && bulkDecidable(item, decision));
          const actions = (await Promise.all(selected.map(async (item) => actionsFor(item, decision, await domainOf(store, model, item))))).flat();
          if (actions.length === 0) actions.push({ class: "review.decide", targets: [BULK_REVIEW_ID], summary: `bulk ${decision} of ${ids.length} items` });
          const refused = actions.find((action) => decide(autonomy.settings, actor(action)).outcome === "refuse");
          if (refused) gate(autonomy, ctx, refused);
          const held = firstQueue(autonomy, ctx, actions);
          if (held) return queued(held);
          return await withWriteBack(c, (onEdgeAccepted) => decideReviewItem(store, model, settings, { id, decision, ids: ids as string[], onEdgeAccepted }));
        }
        if (id === BULK_REVIEW_ID) {
          if (decision !== "confirm" || minConfidence === undefined) {
            return await decideReviewItem(store, model, settings, { id, decision, ...(minConfidence !== undefined ? { minConfidence } : {}) });
          }
          const selected = (await listReviewItems(store, settings)).filter(
            (item) => item.confidence !== null && item.confidence >= minConfidence && (item.kind === "edge" || item.kind === "promotion" || item.kind === "merge" || item.kind === "realization"),
          );
          const actions = (await Promise.all(selected.map(async (item) => actionsFor(item, decision, await domainOf(store, model, item))))).flat();
          if (actions.length === 0) actions.push({ class: "review.decide", targets: [BULK_REVIEW_ID], summary: `bulk-accept above ${minConfidence}` });
          const refused = actions.find((action) => decide(autonomy.settings, actor(action)).outcome === "refuse");
          if (refused) gate(autonomy, ctx, refused);
          const held = firstQueue(autonomy, ctx, actions);
          if (held) return queued(held);
          return await withWriteBack(c, (onEdgeAccepted) => decideReviewItem(store, model, settings, { id, decision, minConfidence, onEdgeAccepted }));
        }

        const itemKind = kindFromReviewId(id);
        const item = itemKind ? (await listReviewItems(store, settings, { kind: itemKind })).find((entry) => entry.id === id) : undefined;
        if (!item) throw new ReviewError("not-found", `Review item "${id}" is not in the queue.`);
        checkReviewDecision(item, decision);
        if (decision === "reassign" && domainName === undefined) throw new ReviewError("bad-param", "Reassign needs a domain.");
        const held = firstQueue(autonomy, ctx, actionsFor(item, decision, domainName ?? (await domainOf(store, model, item))));
        if (held) return queued(held);
        if (decision === "confirm" && item.kind === "model_proposal" && c.workspaceDir) {
          const proposalId = typeof item.proposal?.id === "string" ? item.proposal.id : "";
          let applied: { status: string } | undefined;
          try {
            applied = await applyStoredProposal(c.workspaceDir, proposalId, c.migrate);
          } catch (error) {
            if (error instanceof ProposalError) throw new ReviewError("conflict", error.message);
            throw error;
          }
          if (!applied) throw new ReviewError("not-found", `Proposal "${proposalId}" does not exist.`);
          if (applied.status === "held") {
            return queued({
              class: "model.change",
              level: "propose",
              outcome: "queue",
              notify: false,
              reason: "The proposal names affected nodes. The model files stay unchanged.",
            });
          }
        }
        return await withWriteBack(c, (onEdgeAccepted) =>
          decideReviewItem(store, model, settings, {
            id,
            decision,
            ...(minConfidence !== undefined ? { minConfidence } : {}),
            ...(domainName !== undefined ? { domain: domainName } : {}),
            onEdgeAccepted,
          }),
        );
      } catch (e) {
        asApi(e);
      }
    },
  };
}
