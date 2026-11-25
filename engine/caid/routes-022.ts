// caid handlers for model proposal (FEAT-022): `model.propose` and `model.apply`.
// The integrator spreads these into the caid handler map. An agent cannot apply a proposal.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ApiError } from "../api/errors.ts";
import { decide, type Action, type AutonomyGate, type Decision } from "../autonomy/index.ts";
import { mintId } from "../graph/ids.ts";
import { applyProposal, migrateTypedSchema, parseProposalRequest, proposeFromContent, ProposalError, readModelVersion, type ModelProposal } from "../model/propose/index.ts";
import type { Store } from "../store/index.ts";
import type { Handler, RequestContext } from "./service.ts";

export interface ProposalRouteContext {
  workspaceDir: string;
  autonomy: AutonomyGate;
  /** Node ids that use a type. The handler asks once per named type. */
  nodesOfType(type: string): Promise<readonly string[]>;
  /** When set, a proposal is also stored in the graph so the review queue can list it. */
  store?: Store;
}

function gate(autonomy: AutonomyGate, ctx: RequestContext, action: Omit<Action, "actor" | "profile">): Decision {
  const decision = autonomy.check({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });
  if (decision.outcome === "refuse") throw new ApiError("blocked", decision.reason);
  return decision;
}

const queued = (decision: Decision) => ({ status: "queued" as const, decision: { class: decision.class, level: decision.level, reason: decision.reason } });

function asApi(error: unknown): never {
  if (error instanceof ProposalError) throw new ApiError(error.code, error.message);
  throw error;
}

function proposalFile(workspaceDir: string, id: string): string {
  return join(workspaceDir, ".state", "model-proposals", `${id}.json`);
}

export function saveStoredProposal(workspaceDir: string, proposal: ModelProposal): void {
  const file = proposalFile(workspaceDir, proposal.id);
  mkdirSync(join(workspaceDir, ".state", "model-proposals"), { recursive: true });
  writeFileSync(file, `${JSON.stringify(proposal, null, 2)}\n`);
}

export function loadStoredProposal(workspaceDir: string, id: string): ModelProposal | undefined {
  try {
    return JSON.parse(readFileSync(proposalFile(workspaceDir, id), "utf8")) as ModelProposal;
  } catch {
    return undefined;
  }
}

/** An agent apply stays queued, including when `model.change` would otherwise run. */
function queueAgentApply(autonomy: AutonomyGate, ctx: RequestContext): ReturnType<typeof queued> {
  const action: Action = {
    class: "model.change",
    actor: "agent",
    ...(ctx.profile ? { profile: ctx.profile } : {}),
    summary: "apply model proposal",
  };
  const preview = decide(autonomy.settings, action);
  if (preview.outcome === "refuse") {
    gate(autonomy, ctx, { class: "model.change", summary: action.summary });
    throw new ApiError("blocked", preview.reason);
  }
  if (preview.outcome === "queue") return queued(gate(autonomy, ctx, { class: "model.change", summary: action.summary }));
  const held: Decision = {
    class: "model.change",
    level: "propose",
    outcome: "queue",
    notify: false,
    reason: "A person applies a model change.",
  };
  autonomy.record(action, held);
  return queued(held);
}

export function modelProposalHandlers(c: ProposalRouteContext): Record<string, Handler> {
  return {
    "model.propose": async (ctx) => {
      const decision = gate(c.autonomy, ctx, { class: "proposals.queue", summary: "propose model from existing content" });
      if (decision.outcome === "queue") return queued(decision);
      let request;
      try {
        request = parseProposalRequest(ctx.body);
      } catch (e) {
        asApi(e);
      }
      const names = [...request.remove_types, ...request.retype.map((item) => item.type)];
      const nodes = new Map<string, string[]>();
      for (const name of names) nodes.set(name, [...new Set(await c.nodesOfType(name))].sort());
      let proposal;
      try {
        proposal = proposeFromContent(c.workspaceDir, request, nodes);
      } catch (e) {
        asApi(e);
      }
      saveStoredProposal(c.workspaceDir, proposal);
      if (c.store) {
        await c.store.graph.writeNode({
          id: mintId("MEM"),
          kind: "entity",
          layer: "working",
          type: "model",
          title: proposal.id,
          status: "active",
          confidence: 1,
          evidence: [],
          props: { model_proposal: { id: proposal.id } },
        });
      }
      return proposal;
    },
    "model.apply": async (ctx) => {
      if (ctx.actor === "agent") return queueAgentApply(c.autonomy, ctx);
      gate(c.autonomy, ctx, { class: "model.change", summary: "apply model proposal" });
      const id = ctx.body.id;
      if (typeof id !== "string" || id.trim() === "") throw new ApiError("bad-param", "Apply needs a proposal id.");
      const proposal = loadStoredProposal(c.workspaceDir, id);
      if (!proposal) throw new ApiError("not-found", `Proposal "${id}" does not exist.`);
      if (proposal.status === "applied") {
        try {
          return { id, status: "applied" as const, version: readModelVersion(c.workspaceDir), schema: migrateTypedSchema(c.workspaceDir) };
        } catch (e) {
          asApi(e);
        }
      }
      let result;
      try {
        result = applyProposal(c.workspaceDir, proposal);
      } catch (e) {
        asApi(e);
      }
      if (result.status === "applied") saveStoredProposal(c.workspaceDir, { ...proposal, status: "applied" });
      return result;
    },
  };
}
