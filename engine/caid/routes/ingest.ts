// caid handlers for ingest: scan, plan and apply (FEAT-023), ignoring one item (FEAT-021) and
// folder graduation (FEAT-030). Batches, the inbox and extraction have their own files.
import { ApiError } from "../../api/errors.ts";
import type { AutonomyGate, Decision } from "../../autonomy/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { VaultError } from "../../../connectors/vault/index.ts";
import { IngestBatchError } from "../../ingest/batch/batch.ts";
import { classifyNoteForPlan } from "../../ingest/plan/classify-adapter.ts";
import { applyVault, planVault, scanVault, type ApplyAdmit, type ClassifyFn, type PlanNote } from "../../ingest/plan/index.ts";
import { FolderEnforcementError, graduateFolder, graduationPreview, ungraduateFolder } from "../../ingest/folders/index.ts";
import type { Handler, Route } from "../dispatch.ts";

export interface IngestRouteDeps {
  workspace: string;
  model: ModelLoadResult;
  store: Store;
  autonomy: AutonomyGate;
  classify?: ClassifyFn;
}

function readFolder(body: Record<string, unknown>): string | undefined {
  if (body.folder === undefined) return undefined;
  if (typeof body.folder !== "string") throw new ApiError("bad-param", "folder must be a vault path.");
  const folder = body.folder.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
  if (folder.split("/").includes("..")) throw new ApiError("bad-param", "folder must stay inside the vault.");
  return folder === "" ? undefined : folder;
}

function readDryRun(body: Record<string, unknown>): boolean {
  if (body.dry_run === undefined) return true;
  if (typeof body.dry_run !== "boolean") throw new ApiError("bad-param", "dry_run must be true or false.");
  return body.dry_run;
}

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof VaultError) throw new ApiError("vault-unreadable", e.message);
    if (e instanceof IngestBatchError) throw new ApiError(e.code, e.message);
    throw e;
  }
}

function noteConfidence(note: PlanNote): number {
  return typeof note.type.value === "string" ? note.type.confidence : note.domain.confidence;
}

const queued = (decision: Decision) => ({ status: "queued" as const, decision: { class: decision.class, level: decision.level, reason: decision.reason } });

/** Scan, plan and apply (FEAT-023). */
export function ingestPlanHandlers(deps: IngestRouteDeps): Record<string, Handler> {
  const { workspace, model, store, autonomy } = deps;
  // Production default is the domain-first classifier. Pass classify to keep the folder fallback.
  const planOptions = { classify: deps.classify ?? classifyNoteForPlan, store };
  return {
    "ingest.scan": (ctx) => run(async () => ({ scan: await scanVault(workspace, { folder: readFolder(ctx.body) }) })),
    "ingest.plan": (ctx) => run(async () => ({ plan: await planVault(workspace, model, { ...planOptions, folder: readFolder(ctx.body) }) })),
    "ingest.apply": (ctx) =>
      run(async () => {
        const dry = readDryRun(ctx.body);
        let queuedDecision: Decision | undefined;
        const admit = (note: PlanNote): ApplyAdmit => {
          const decision = autonomy.check({
            class: "ingest.apply",
            actor: ctx.actor,
            ...(ctx.profile ? { profile: ctx.profile } : {}),
            ...(note.domain.value ? { domain: note.domain.value } : {}),
            confidence: noteConfidence(note),
            targets: [note.path],
            summary: `apply ${note.path}`,
          });
          if (decision.outcome === "refuse") throw new ApiError("blocked", decision.reason);
          if (decision.outcome === "queue") queuedDecision = decision;
          return decision.outcome === "execute" ? "execute" : "queue";
        };
        const review = dry
          ? undefined
          : autonomy.check({
              class: "proposals.queue",
              actor: ctx.actor,
              ...(ctx.profile ? { profile: ctx.profile } : {}),
              summary: "queue unclassified and ambiguous notes",
            });
        if (review?.outcome === "refuse") throw new ApiError("blocked", review.reason);
        const result = await applyVault(workspace, model, store, {
          ...planOptions,
          folder: readFolder(ctx.body),
          dry_run: dry,
          actor: ctx.actor,
          ...(dry ? {} : { admit }),
          storeReview: review?.outcome === "execute",
        });
        if (!dry && !result.applied && queuedDecision) return { ...queued(queuedDecision), ...result };
        return result;
      }),
  };
}

/** Ignore one ingest item (01 · Items, batches and undo). Confirm, reject, merge and reassign come later. */
export function ingestItemHandlers(c: { store: Store }): Record<string, Route> {
  const { store } = c;
  const note = async (id: string) => {
    const node = await store.graph.getNode(id);
    if (!node) throw new ApiError("not-found", `Node "${id}" does not exist.`);
    if (node.kind !== "note") throw new ApiError("conflict", `Node "${id}" is a ${node.kind}, not a note.`);
    return node;
  };
  return {
    // 01 gives ignore to the user and names no class for an agent ignore, so the operation holds an agent call.
    "ingest.decide": {
      facts: async (ctx) => {
        const id = ctx.params.id!;
        return { domain: (await note(id)).domain ?? undefined, targets: [id], summary: `ignore ingest item ${id}` };
      },
      run: async (ctx) => {
        const id = ctx.params.id!;
        await note(id);
        await store.graph.updateNode(id, { props: { ignored: true } });
        return { id, ignored: true };
      },
    },
  };
}

/** Graduate a folder to enforced validation, or undo that (FEAT-030). Users only. */
export function folderHandlers(c: { store: Store; workspaceDir: string }): Record<string, Route> {
  const { store } = c;
  return {
    // 00 · Principle 9: a settings write is shown as a diff first and can be undone (`undo: true`).
    "ingest.folders.graduate": async ({ body }) => {
      const folder = body.folder as string;
      const dryRun = body.dry_run !== false;
      const undo = body.undo === true;
      try {
        const preview = await graduationPreview(store, c.workspaceDir, folder, undo);
        const diff = [...preview.before.filter((f) => !preview.after.includes(f)).map((f) => `- validation.enforced_folders: ${f}`), ...preview.after.filter((f) => !preview.before.includes(f)).map((f) => `+ validation.enforced_folders: ${f}`)];
        if (!dryRun) {
          if (undo) ungraduateFolder(c.workspaceDir, folder);
          else await graduateFolder(store, c.workspaceDir, folder);
        }
        return { folder: preview.folder, dry_run: dryRun, undo, diff, enforced_folders: preview.after, coverage: preview.coverage };
      } catch (e) {
        if (e instanceof FolderEnforcementError) throw new ApiError("conflict", e.message);
        throw e;
      }
    },
  };
}
