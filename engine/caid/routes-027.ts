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
  listReviewItems,
  REVIEW_DECISIONS,
  REVIEW_KINDS,
  type ReviewItem,
  type ReviewKind,
  ReviewError,
} from "../review/index.ts";
import type { Store } from "../store/index.ts";
import { WorkingError } from "../working/index.ts";
import type { Handler, RequestContext } from "./service.ts";

export interface ReviewRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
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

function gate(autonomy: AutonomyGate, ctx: RequestContext, action: Omit<Action, "actor" | "profile">): Decision {
  const decision = autonomy.check({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });
  if (decision.outcome === "refuse") throw new ApiError("blocked", decision.reason);
  return decision;
}

const queued = (decision: Decision) => ({ status: "queued" as const, decision: { class: decision.class, level: decision.level, reason: decision.reason } });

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

function actionFor(item: ReviewItem, decision: string, domain: string | undefined): Omit<Action, "actor" | "profile"> {
  return { class: "review.decide", ...(domain ? { domain } : {}), targets: [item.id], summary: `${decision} ${item.id}` };
}

/** Handlers keyed by feat027Operations ids. caid serves them when the integrator registers both. */
export function reviewHandlers(c: ReviewRouteContext): Record<string, Handler> {
  const { store, model, settings, autonomy } = c;
  return {
    "review.list": async (ctx) => {
      try {
        requireFields(ctx.query, new Set(["kind", "min_confidence"]));
        const kind = ctx.query.kind;
        if (kind !== undefined && (typeof kind !== "string" || !(REVIEW_KINDS as readonly string[]).includes(kind))) {
          throw new ReviewError("bad-param", `kind must be one of ${REVIEW_KINDS.join(", ")}.`);
        }
        const items = await listReviewItems(store, settings, {
          ...(kind !== undefined ? { kind: kind as ReviewKind } : {}),
          ...(ctx.query.min_confidence !== undefined ? { minConfidence: confidenceOf(ctx.query.min_confidence, "min_confidence") } : {}),
        });
        return { items };
      } catch (e) {
        asApi(e);
      }
    },

    "review.decide": async (ctx) => {
      try {
        requireFields(ctx.body, new Set(["decision", "min_confidence"]));
        const decision = REVIEW_DECISIONS.find((item) => item === ctx.body.decision);
        if (decision === undefined) throw new ReviewError("bad-param", `decision must be one of ${REVIEW_DECISIONS.join(", ")}. Ignore is not this endpoint.`);
        const minConfidence = confidenceOf(ctx.body.min_confidence, "min_confidence");
        const id = ctx.params.id ?? "";
        if (id === "") throw new ReviewError("bad-param", "The review id is required.");

        const actor = (action: Omit<Action, "actor" | "profile">): Action => ({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });
        if (id === BULK_REVIEW_ID) {
          if (decision !== "confirm" || minConfidence === undefined) {
            return await decideReviewItem(store, model, settings, { id, decision, ...(minConfidence !== undefined ? { minConfidence } : {}) });
          }
          const selected = (await listReviewItems(store, settings)).filter((item) => item.confidence !== null && item.confidence >= minConfidence && item.kind !== "unlinked_note");
          const actions = await Promise.all(selected.map(async (item) => actionFor(item, decision, await domainOf(store, model, item))));
          if (actions.length === 0) actions.push({ class: "review.decide", targets: [BULK_REVIEW_ID], summary: `bulk-accept above ${minConfidence}` });
          const refused = actions.find((action) => decide(autonomy.settings, actor(action)).outcome === "refuse");
          if (refused) gate(autonomy, ctx, refused);
          const held = actions.find((action) => decide(autonomy.settings, actor(action)).outcome === "queue");
          if (held) return queued(gate(autonomy, ctx, held));
          for (const action of actions) gate(autonomy, ctx, action);
          return await decideReviewItem(store, model, settings, { id, decision, minConfidence });
        }

        if (decision === "reassign") throw new ReviewError("conflict", "No graph operation reassigns a review item.");
        const item = (await listReviewItems(store, settings)).find((entry) => entry.id === id);
        if (!item) throw new ReviewError("not-found", `Review item "${id}" is not in the queue.`);
        checkReviewDecision(item, decision);
        const action = actionFor(item, decision, await domainOf(store, model, item));
        const result = gate(autonomy, ctx, action);
        if (result.outcome === "queue") return queued(result);
        return await decideReviewItem(store, model, settings, { id, decision, ...(minConfidence !== undefined ? { minConfidence } : {}) });
      } catch (e) {
        asApi(e);
      }
    },
  };
}
