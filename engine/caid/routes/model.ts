// caid handlers for model proposal (FEAT-022): `model.propose` and `model.apply`.
// caid spreads these into its handler map. caid checks both against the autonomy
// levels before they run, and it queues an agent apply (`agentHold` on the operation).
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ApiError } from "../../api/errors.ts";
import type { AutonomyGate } from "../../autonomy/index.ts";
import { mintId } from "../../graph/ids.ts";
import { applyProposal, parseProposalRequest, proposeFromContent, ProposalError, type ModelProposal } from "../../model/propose/index.ts";
import { type MigrationReport, type Store, StoreError } from "../../store/index.ts";
import type { Route } from "../dispatch.ts";

export interface ProposalRouteContext {
  workspaceDir: string;
  /** Kept for the handler map signature. caid gates these operations before they run. */
  autonomy?: AutonomyGate;
  /** Node ids that use a type. The handler asks once per named type. */
  nodesOfType(type: string): Promise<readonly string[]>;
  /** When set, a proposal is also stored in the graph so the review queue can list it. */
  store?: Store;
  /**
   * Migrate the live database to the model files as they are now (04 · Schema follows the model).
   * caid backs up, rebuilds and reloads its model. When it throws, apply puts the model files back.
   */
  migrate?: () => Promise<MigrationReport | undefined>;
}

const MODEL_FILES = ["domains.yaml", "types.yaml", "relations.yaml", "expectations.yaml", "version.yaml"];

/** The model files as they are, so a refused migration can put them back. Undefined for a missing file. */
function readModelFiles(workspaceDir: string): Map<string, string | undefined> {
  const dir = join(workspaceDir, "model");
  return new Map(MODEL_FILES.map((name) => [name, existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : undefined]));
}

function restoreModelFiles(workspaceDir: string, files: Map<string, string | undefined>): void {
  const dir = join(workspaceDir, "model");
  for (const [name, text] of files) {
    if (text === undefined) rmSync(join(dir, name), { force: true });
    else writeFileSync(join(dir, `${name}.next`), text);
  }
  // The version goes back last, like apply writes it last.
  for (const [name, text] of files) if (text !== undefined && name !== "version.yaml") renameSync(join(dir, `${name}.next`), join(dir, name));
  if (files.get("version.yaml") !== undefined) renameSync(join(dir, "version.yaml.next"), join(dir, "version.yaml"));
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

/**
 * Apply the stored proposal `id`, migrate the live database when `migrate` is given, and mark the
 * proposal applied. A second apply keeps the version (behaviour 16) and retries the migration.
 * When the migration fails, the model files go back to what they were and the proposal stays unapplied.
 */
export async function applyStoredProposal(
  workspaceDir: string,
  id: string,
  migrate?: () => Promise<MigrationReport | undefined>,
): Promise<(ReturnType<typeof applyProposal> & { migration?: MigrationReport | null }) | undefined> {
  const proposal = loadStoredProposal(workspaceDir, id);
  if (!proposal) return undefined;
  const before = readModelFiles(workspaceDir);
  const result: ReturnType<typeof applyProposal> & { migration?: MigrationReport | null } = applyProposal(workspaceDir, proposal);
  if (result.status !== "applied") return result;
  if (migrate) {
    try {
      result.migration = (await migrate()) ?? null;
    } catch (e) {
      if (proposal.status !== "applied") restoreModelFiles(workspaceDir, before);
      const refused = e instanceof StoreError && (e.code === "migration-refused" || e.code === "model-changed" || e.code === "schema-clash");
      throw new ProposalError("conflict", `${(e as Error).message}${refused ? "" : " The database was not migrated."} The model files are unchanged.`);
    }
  }
  if (proposal.status !== "applied") saveStoredProposal(workspaceDir, { ...proposal, status: "applied" });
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
          result = await applyStoredProposal(c.workspaceDir, id, c.migrate);
        } catch (e) {
          asApi(e);
        }
        if (!result) throw new ApiError("not-found", `Proposal "${id}" does not exist.`);
        return result;
      },
    },
  };
}
