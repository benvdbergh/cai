// caid handlers for graph writes (FEAT-010 to FEAT-012; 05 · HTTP API and MCP tools):
// `edges.set` (`PUT /nodes/{id}/edges`, set_edges), `working.remember` (`POST /working`),
// `working.promote` (`POST /working/{id}/promote`, promote or merge with `merge_into`) and
// `ingest.decide` (`POST /ingest/items/{id}/decide`, ignore only).
// An edge that would supersede a current core edge is also checked as `edge.supersede`.
// Requests are already checked against their schemas (FEAT-016); every call is checked against
// the autonomy levels (FEAT-006) for the caller the cai-actor header names.
import { ApiError } from "../api/index.ts";
import { decide, type Action, type AutonomyGate, type Decision } from "../autonomy/index.ts";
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

/**
 * An agent ignore waits until 01 names a class for it.
 * `review.decide` is for edges and its default executes.
 * Pass the note domain so a domain override can refuse or queue.
 * A blocked domain still refuses. Any other agent result is queued.
 */
function queueAgentIgnore(
  autonomy: AutonomyGate,
  ctx: RequestContext,
  review: Omit<Action, "actor" | "profile">,
): ReturnType<typeof queued> {
  const action: Action = { ...review, actor: "agent", ...(ctx.profile ? { profile: ctx.profile } : {}) };
  const preview = decide(autonomy.settings, action);
  if (preview.outcome === "refuse" || preview.outcome === "queue") return queued(gate(autonomy, ctx, review));
  const held: Decision = {
    class: "review.decide",
    level: "propose",
    outcome: "queue",
    notify: false,
    reason: "An agent ignore waits until 01 names a class for it.",
  };
  autonomy.record(action, held);
  return queued(held);
}

export function graphWriteHandlers(c: GraphRouteContext): Record<string, Handler> {
  const { store, model, settings, autonomy, embedText } = c;
  return {
    "edges.set": async (ctx) => {
      const id = ctx.params.id!;
      const from = await store.graph.getNode(id);
      if (!from) throw new ApiError("not-found", `Node "${id}" does not exist.`);
      const edges = ctx.body.edges as Record<string, unknown>[];
      // Gate every edge before any write (FEAT-010 behaviour 9, FEAT-006 behaviour 6). A later refusal
      // must not leave an earlier edge persisted, and must not log core.write as executed.
      type ActionBody = Omit<Action, "actor" | "profile">;
      type Step = { proposal: EdgeProposal; actions: ActionBody[]; write: true } | { proposal: EdgeProposal; actions: ActionBody[]; write: false; queuedDecision: Decision };
      const steps: Step[] = [];
      const pending: EdgeProposal[] = [];
      let refusal: ActionBody | undefined;
      const withActor = (action: ActionBody): Action => ({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });

      for (const e of edges) {
        // A user's write is a person's (03 · Front matter): it may revive an edge a person rejected.
        const proposal = { ...e, from: id, by_person: ctx.actor === "user" } as unknown as EdgeProposal;
        const writeAction: ActionBody = {
          class: proposal.layer === "working" ? "working.write" : "core.write",
          domain: from.domain ?? undefined,
          target_type: from.type,
          confidence: proposal.confidence,
          targets: [id, proposal.to],
          summary: `set_edges ${proposal.type} ${id} -> ${proposal.to}`,
        };
        const decision = decide(autonomy.settings, withActor(writeAction));
        if (decision.outcome === "refuse") {
          refusal = writeAction;
          break;
        }
        // Below confidence.trusted the stored edge is itself the review-queue entry (03 · Edge confidence);
        // only a configured propose level holds the write back.
        if (decision.outcome === "queue" && decision.level === "propose") {
          steps.push({ proposal, actions: [writeAction], write: false, queuedDecision: decision });
          continue;
        }
        // 01 · Autonomy levels: superseding a core edge is its own action class (FEAT-006, FEAT-010 behaviour 9).
        // Edges earlier in this request count too: they are not in the graph until the write below.
        const replaces = await wouldSupersede(store, model, proposal);
        if (replaces.length > 0 || conflictsWithPending(model, proposal, pending)) {
          const supAction: ActionBody = {
            class: "edge.supersede",
            domain: from.domain ?? undefined,
            target_type: from.type,
            confidence: proposal.confidence,
            targets: [id, proposal.to, ...replaces],
            summary: replaces.length > 0 ? `supersede ${replaces.join(", ")} with ${proposal.type} ${id} -> ${proposal.to}` : `supersede ${proposal.type} ${id} -> ${proposal.to}`,
          };
          const sup = decide(autonomy.settings, withActor(supAction));
          if (sup.outcome === "refuse") {
            // edge.supersede is the level that applied. core.write did not execute.
            refusal = supAction;
            break;
          }
          // Below confidence.trusted the successor is stored with props.supersedes and the old edge stays
          // current: that stored edge is the review-queue entry. At or above it, a queued supersede is held back.
          if (sup.outcome === "queue" && proposal.confidence >= settings.trusted) {
            steps.push({ proposal, actions: [writeAction, supAction], write: false, queuedDecision: sup });
            continue;
          }
          steps.push({ proposal, actions: [writeAction, supAction], write: true });
          pending.push(proposal);
          continue;
        }
        steps.push({ proposal, actions: [writeAction], write: true });
        pending.push(proposal);
      }

      if (refusal) {
        gate(autonomy, ctx, refusal);
        throw new ApiError("blocked", "The action is not allowed.");
      }
      for (const step of steps) for (const action of step.actions) gate(autonomy, ctx, action);
      const results = await store.graph.atomic(async () => {
        const out = [];
        for (const step of steps) out.push(step.write ? await proposeEdge(store, model, settings, step.proposal) : queued(step.queuedDecision));
        return out;
      });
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
      return promote(
        store,
        model,
        settings,
        {
          id,
          type: body.type,
          confidence: body.confidence,
          props: body.props as Record<string, unknown> | undefined,
          created_by: typeof body.created_by === "string" ? body.created_by : undefined,
        },
        undefined,
        embedText ? { embed: embedText } : undefined,
      );
    },
  };
}

/** Ignore one ingest item (01 · Items, batches and undo). Confirm, reject, merge and reassign come later. */
export function ingestItemHandlers(c: Pick<GraphRouteContext, "store" | "autonomy">): Record<string, Handler> {
  const { store, autonomy } = c;
  return {
    "ingest.decide": async (ctx) => {
      const id = ctx.params.id!;
      const node = await store.graph.getNode(id);
      if (!node) throw new ApiError("not-found", `Node "${id}" does not exist.`);
      if (node.kind !== "note") throw new ApiError("conflict", `Node "${id}" is a ${node.kind}, not a note.`);
      const review = { class: "review.decide" as const, domain: node.domain ?? undefined, targets: [id], summary: `ignore ingest item ${id}` };
      // 01 gives ignore to the user and names no class for an agent ignore.
      if (ctx.actor === "agent") return queueAgentIgnore(autonomy, ctx, review);
      gate(autonomy, ctx, review);
      await store.graph.updateNode(id, { props: { ignored: true } });
      return { id, ignored: true };
    },
  };
}

/**
 * True when an earlier edge of this same request will be written and `proposal` would supersede it
 * (cardinality one, same node and state, different target). Those edges are not in the graph yet.
 */
function conflictsWithPending(model: ModelLoadResult, proposal: EdgeProposal, pending: EdgeProposal[]): boolean {
  if ((proposal.layer ?? "core") !== "core" || model.relations.find((r) => r.type === proposal.type)?.cardinality !== "one") return false;
  const state = proposal.state ?? "baseline";
  return pending.some((e) => (e.layer ?? "core") === "core" && e.type === proposal.type && e.from === proposal.from && e.to !== proposal.to && (e.state ?? "baseline") === state);
}
