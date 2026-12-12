// caid handlers for graph writes (FEAT-010, FEAT-035; 05 · HTTP API and MCP tools):
// `edges.set` (`PUT /nodes/{id}/edges`, set_edges), `nodes.create` (`POST /nodes`) and
// `nodes.retire` (`POST /nodes/{id}/retire`).
// An edge that would supersede a current core edge is also checked as `edge.supersede`.
// Requests are already checked against their schemas (FEAT-016). caid checks create and retire
// against the autonomy levels (FEAT-006) before they run; edges check each step here.
import { ApiError } from "../../api/index.ts";
import { decide, type Action, type AutonomyGate, type Decision } from "../../autonomy/index.ts";
import { createEntity, type EdgeProposal, type GraphSettings, proposeEdge, retireNode, type RetireStatus, wouldSupersede } from "../../graph/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { gate, queued, type Route } from "../dispatch.ts";

export interface GraphRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
}

export function graphHandlers(c: GraphRouteContext): Record<string, Route> {
  const { store, model, settings, autonomy } = c;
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

    "nodes.create": {
      facts: (ctx) => {
        const type = model.types.find((t) => t.name === ctx.body.type);
        return {
          domain: type?.domain,
          target_type: typeof ctx.body.type === "string" ? ctx.body.type : undefined,
          confidence: typeof ctx.body.confidence === "number" ? ctx.body.confidence : 1,
          targets: [],
          summary: `create ${String(ctx.body.type)} ${String(ctx.body.title)}`,
        };
      },
      run: async ({ body, actor }) =>
        createEntity(store, model, settings, {
          type: body.type as string,
          title: body.title as string,
          summary: body.summary as string | undefined,
          state: body.state as "baseline" | "target" | undefined,
          confidence: body.confidence as number | undefined,
          evidence: body.evidence as string[] | undefined,
          props: body.props as Record<string, unknown> | undefined,
          created_by: typeof body.created_by === "string" ? body.created_by : actor,
        }),
    },
    "nodes.retire": {
      facts: async ({ params }) => {
        const node = await store.graph.getNode(params.id!);
        if (!node) throw new ApiError("not-found", `Node "${params.id}" does not exist.`);
        return { domain: node.domain ?? undefined, target_type: node.type, targets: [node.id], summary: `retire ${node.id}` };
      },
      run: async ({ params, body }) => retireNode(store, params.id!, (body.status as RetireStatus | undefined) ?? "deprecated"),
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
