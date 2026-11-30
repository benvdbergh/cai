// HTTP handlers for scan, plan and apply (FEAT-023).
// Wire them next to the handlers in engine/caid/service.ts. This file does not change that list.
import { ApiError } from "../api/errors.ts";
import type { AutonomyGate, Decision } from "../autonomy/index.ts";
import type { ModelLoadResult } from "../model/load.ts";
import type { Store } from "../store/index.ts";
import { VaultError } from "../../connectors/vault/index.ts";
import { IngestBatchError } from "../ingest/batch/batch.ts";
import { classifyNoteForPlan } from "../ingest/plan/classify-adapter.ts";
import { applyVault, planVault, scanVault, type ApplyAdmit, type ClassifyFn, type PlanNote } from "../ingest/plan/index.ts";
import type { Handler } from "./service.ts";

export interface Feat023RouteDeps {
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

/** Handlers keyed by FEAT-023 operation id. */
export function feat023Handlers(deps: Feat023RouteDeps): Record<string, Handler> {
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
