// caid handlers for model proposal (FEAT-022): `model.propose` and `model.apply`.
// The integrator spreads these into the caid handler map. caid checks both against the autonomy
// levels before they run, and it queues an agent apply (`agentHold` on the operation).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ApiError } from "../api/errors.ts";
import type { AutonomyGate } from "../autonomy/index.ts";
import { mintId } from "../graph/ids.ts";
import { applyProposal, parseProposalRequest, proposeFromContent, ProposalError, type ModelProposal } from "../model/propose/index.ts";
import type { Store } from "../store/index.ts";
import type { Route } from "./dispatch.ts";

export interface ProposalRouteContext {
  workspaceDir: string;
  /** Kept for the handler map signature. caid gates these operations before they run. */
  autonomy?: AutonomyGate;
  /** Node ids that use a type. The handler asks once per named type. */
  nodesOfType(type: string): Promise<readonly string[]>;
  /** When set, a proposal is also stored in the graph so the review queue can list it. */
  store?: Store;
}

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

/** Apply the stored proposal `id` and mark it applied. A second apply keeps the version (behaviour 16). */
export function applyStoredProposal(workspaceDir: string, id: string): ReturnType<typeof applyProposal> | undefined {
  const proposal = loadStoredProposal(workspaceDir, id);
  if (!proposal) return undefined;
  const result = applyProposal(workspaceDir, proposal);
  if (result.status === "applied" && proposal.status !== "applied") saveStoredProposal(workspaceDir, { ...proposal, status: "applied" });
  return result;
}

export function modelProposalHandlers(c: ProposalRouteContext): Record<string, Route> {
  return {
    "model.propose": {
      facts: () => ({ summary: "propose model from existing content" }),
      run: async (ctx) => {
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
    },
    "model.apply": {
      facts: () => ({ summary: "apply model proposal" }),
      run: async (ctx) => {
        const id = ctx.body.id;
        if (typeof id !== "string" || id.trim() === "") throw new ApiError("bad-param", "Apply needs a proposal id.");
        let result;
        try {
          result = applyStoredProposal(c.workspaceDir, id);
        } catch (e) {
          asApi(e);
        }
        if (!result) throw new ApiError("not-found", `Proposal "${id}" does not exist.`);
        return result;
      },
    },
  };
}
