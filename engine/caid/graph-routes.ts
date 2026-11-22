// caid handlers for graph writes (FEAT-010 to FEAT-012; 05 · HTTP API and MCP tools):
// `edges.set` (`PUT /nodes/{id}/edges`, set_edges), `working.remember` (`POST /working`) and
// `working.promote` (`POST /working/{id}/promote`, promote or merge with `merge_into`).
// An edge that would supersede a current core edge is also checked as `edge.supersede`.
// Requests are already checked against their schemas (FEAT-016); every call is checked against
// the autonomy levels (FEAT-006) for the caller the cai-actor header names.
import { ApiError } from "../api/index.ts";
import type { Action, AutonomyGate, Decision } from "../autonomy/index.ts";
import { type EdgeProposal, type GraphSettings, proposeEdge, wouldSupersede } from "../graph/index.ts";
import type { ModelLoadResult } from "../model/load.ts";
import type { Store } from "../store/index.ts";
import { liveCoreEntity, mergeWorking, parseRememberRequest, promote, remember, workingNode } from "../working/index.ts";
import type { Handler, RequestContext } from "./service.ts";

export interface GraphRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
  /** Embeds a text for remember's similarity check (FEAT-019); absent when embedding is off. */
  embedText?: (text: string) => Promise<number[]>;
}

/** Refused: 403 blocked. Queued: the answer says so; nothing is applied until a person decides. */
function gate(autonomy: AutonomyGate, ctx: RequestContext, action: Omit<Action, "actor" | "profile">): Decision {
  const decision = autonomy.check({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });
  if (decision.outcome === "refuse") throw new ApiError("blocked", decision.reason);
  return decision;
}

const queued = (decision: Decision) => ({ status: "queued" as const, decision: { class: decision.class, level: decision.level, reason: decision.reason } });

export function graphWriteHandlers(c: GraphRouteContext): Record<string, Handler> {
  const { store, model, settings, autonomy, embedText } = c;
  return {
    "edges.set": async (ctx) => {
      const id = ctx.params.id!;
      const from = await store.graph.getNode(id);
      if (!from) throw new ApiError("not-found", `Node "${id}" does not exist.`);
      const results = [];
      for (const e of ctx.body.edges as Record<string, unknown>[]) {
        // A user's write is a person's (03 · Front matter): it may revive an edge a person rejected.
        const proposal = { ...e, from: id, by_person: ctx.actor === "user" } as unknown as EdgeProposal;
        const decision = gate(autonomy, ctx, {
          class: proposal.layer === "working" ? "working.write" : "core.write",
          domain: from.domain ?? undefined,
          target_type: from.type,
          confidence: proposal.confidence,
          targets: [id, proposal.to],
          summary: `set_edges ${proposal.type} ${id} -> ${proposal.to}`,
        });
        // Below confidence.trusted the stored edge is itself the review-queue entry (03 · Edge confidence);
        // only a configured propose level holds the write back.
        if (decision.outcome === "queue" && decision.level === "propose") {
          results.push(queued(decision));
          continue;
        }
        // 01 · Autonomy levels: superseding a core edge is its own action class (FEAT-006, FEAT-010 behaviour 9).
        const replaces = await wouldSupersede(store, model, proposal);
        if (replaces.length > 0) {
          const sup = gate(autonomy, ctx, {
            class: "edge.supersede",
            domain: from.domain ?? undefined,
            target_type: from.type,
            confidence: proposal.confidence,
            targets: [id, proposal.to, ...replaces],
            summary: `supersede ${replaces.join(", ")} with ${proposal.type} ${id} -> ${proposal.to}`,
          });
          // Below confidence.trusted the successor is stored with props.supersedes and the old edge stays
          // current: that stored edge is the review-queue entry. At or above it, a queued supersede is held back.
          if (sup.outcome === "queue" && proposal.confidence >= settings.trusted) {
            results.push(queued(sup));
            continue;
          }
        }
        results.push(await proposeEdge(store, model, settings, proposal));
      }
      return { results };
    },

    "working.remember": async (ctx) => {
      const request = parseRememberRequest(ctx.body);
      const decision = gate(autonomy, ctx, { class: "working.write", targets: [], summary: `remember ${request.title}` });
      if (decision.outcome === "queue") return queued(decision);
      return remember(store, model, settings, request, embedText ? { embed: embedText } : {});
    },

    "working.promote": async (ctx) => {
      const id = ctx.params.id!;
      const body = ctx.body;
      // Only a live working node can be promoted or merged, queued or not (404 or 409 otherwise).
      await workingNode(store, id);
      if (typeof body.merge_into === "string") {
        if (body.type !== undefined || body.confidence !== undefined) throw new ApiError("bad-param", "promote takes either merge_into, or type and confidence.");
        await liveCoreEntity(store, body.merge_into);
        const decision = gate(autonomy, ctx, { class: "working.merge", targets: [id, body.merge_into], summary: `merge ${id} into ${body.merge_into}` });
        if (decision.outcome === "queue") {
          await store.graph.updateNode(id, { props: { merge_proposal: { into: body.merge_into, by: ctx.actor } } });
          return queued(decision);
        }
        return mergeWorking(store, model, settings, id, body.merge_into);
      }
      if (typeof body.type !== "string" || typeof body.confidence !== "number") throw new ApiError("bad-param", "promote needs type and confidence, or merge_into.");
      const type = model.types.find((t) => t.name === body.type);
      const decision = gate(autonomy, ctx, {
        class: "working.promote",
        domain: type?.domain,
        target_type: body.type,
        confidence: body.confidence,
        targets: [id],
        summary: `promote ${id} to ${body.type}`,
      });
      if (decision.outcome === "queue") {
        await store.graph.updateNode(id, { props: { promotion_proposal: { type: body.type, confidence: body.confidence, by: ctx.actor } } });
        return queued(decision);
      }
      return promote(store, model, settings, {
        id,
        type: body.type,
        confidence: body.confidence,
        props: body.props as Record<string, unknown> | undefined,
        created_by: typeof body.created_by === "string" ? body.created_by : undefined,
      });
    },
  };
}
