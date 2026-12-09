// caid handlers for the review queue (FEAT-027): `review.list` and `review.decide`.
// Register `reviewHandlers` next to the operation ids in feat027Operations.
// Ignore stays on POST /ingest/items/{id}/decide (FEAT-021). This file does not change that route.
import { ApiError, type ErrorCode } from "../api/index.ts";
import { decide, type Action, type AutonomyGate, type Decision } from "../autonomy/index.ts";
import type { GraphSettings } from "../graph/index.ts";
import { EdgeError } from "../graph/index.ts";
import type { ModelLoadResult } from "../model/load.ts";
import {
  BULK_REVIEW_ID,
  checkReviewDecision,
  decideReviewItem,
  kindFromReviewId,
  listReviewItems,
  REVIEW_DECISIONS,
  REVIEW_KINDS,
  type ReviewItem,
  type ReviewKind,
  ReviewError,
} from "../review/index.ts";
import type { MigrationReport, Store } from "../store/index.ts";
import { ProposalError } from "../model/propose/index.ts";
import { WorkingError } from "../working/index.ts";
import { gate, queued } from "./dispatch.ts";
import type { Handler, RequestContext } from "./service.ts";
import { applyStoredProposal } from "./routes-022.ts";

export interface ReviewRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
  /** Workspace folder. Confirm of a model proposal writes the model files here. */
  workspaceDir?: string;
  /** Migrates the live database after a confirmed model proposal is written (see ProposalRouteContext). */
  migrate?: () => Promise<MigrationReport | undefined>;
}

const API_CODE: Record<string, ErrorCode> = {
  "bad-param": "bad-param",
  "bad-proposal": "bad-param",
  "bad-request": "bad-param",
  "not-found": "not-found",
  conflict: "conflict",
  "not-current": "conflict",
  "not-working": "conflict",
  "not-core": "conflict",
  "not-target": "conflict",
  "endpoint-is-target": "conflict",
  "unknown-type": "bad-param",
};

function asApi(e: unknown): never {
  if (e instanceof ApiError) throw e;
  if (e instanceof ReviewError || e instanceof EdgeError || e instanceof WorkingError) {
    throw new ApiError(API_CODE[e.code] ?? "bad-request", e.message);
  }
  throw e;
}

function requireFields(body: Record<string, unknown>, allowed: Set<string>): void {
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) throw new ReviewError("bad-param", `Unknown field "${key}".`);
  }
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

/** Run each class in order. The first queued class stops the write. A refusal throws. */
function firstQueue(autonomy: AutonomyGate, ctx: RequestContext, actions: Omit<Action, "actor" | "profile">[]): Decision | undefined {
  for (const action of actions) {
    const result = gate(autonomy, ctx, action);
    if (result.outcome === "queue") return result;
  }
  return undefined;
}

/** Handlers keyed by feat027Operations ids. caid serves them when the integrator registers both. */
export function reviewHandlers(c: ReviewRouteContext): Record<string, Handler> {
  const { store, model, settings, autonomy } = c;
  const inFlightList = new Map<string, Promise<ReviewItem[]>>();
  return {
    "review.list": async (ctx) => {
      try {
        requireFields(ctx.query, new Set(["kind", "min_confidence"]));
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
        const items = await pending;
        return { items };
      } catch (e) {
        asApi(e);
      }
    },

    "review.decide": async (ctx) => {
      try {
        requireFields(ctx.body, new Set(["decision", "min_confidence", "domain"]));
        const decision = REVIEW_DECISIONS.find((item) => item === ctx.body.decision);
        if (decision === undefined) throw new ReviewError("bad-param", `decision must be one of ${REVIEW_DECISIONS.join(", ")}. Ignore is not this endpoint.`);
        const minConfidence = confidenceOf(ctx.body.min_confidence, "min_confidence");
        const domainName = typeof ctx.body.domain === "string" ? ctx.body.domain : undefined;
        if (ctx.body.domain !== undefined && domainName === undefined) throw new ReviewError("bad-param", "domain must be a domain id.");
        const id = ctx.params.id ?? "";
        if (id === "") throw new ReviewError("bad-param", "The review id is required.");

        const actor = (action: Omit<Action, "actor" | "profile">): Action => ({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });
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
          return await decideReviewItem(store, model, settings, { id, decision, minConfidence });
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
        return await decideReviewItem(store, model, settings, {
          id,
          decision,
          ...(minConfidence !== undefined ? { minConfidence } : {}),
          ...(domainName !== undefined ? { domain: domainName } : {}),
        });
      } catch (e) {
        asApi(e);
      }
    },
  };
}
