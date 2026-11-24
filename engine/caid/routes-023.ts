// HTTP handlers for scan, plan and apply (FEAT-023).
// Wire them next to the handlers in engine/caid/service.ts. This file does not change that list.
import { ApiError } from "../api/errors.ts";
import type { ModelLoadResult } from "../model/load.ts";
import type { Store } from "../store/index.ts";
import { VaultError } from "../../connectors/vault/index.ts";
import { classifyNoteForPlan } from "../ingest/plan/classify-adapter.ts";
import { applyVault, planVault, scanVault, type ClassifyFn } from "../ingest/plan/index.ts";
import type { Handler } from "./service.ts";

export interface Feat023RouteDeps {
  workspace: string;
  model: ModelLoadResult;
  store: Store;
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
    throw e;
  }
}

/** Handlers keyed by FEAT-023 operation id. */
export function feat023Handlers(deps: Feat023RouteDeps): Record<string, Handler> {
  const { workspace, model, store } = deps;
  // Production default is the domain-first classifier. Pass classify to keep the folder fallback.
  const planOptions = { classify: deps.classify ?? classifyNoteForPlan, store };
  return {
    "ingest.scan": (ctx) => run(async () => ({ scan: await scanVault(workspace, { folder: readFolder(ctx.body) }) })),
    "ingest.plan": (ctx) => run(async () => ({ plan: await planVault(workspace, model, { ...planOptions, folder: readFolder(ctx.body) }) })),
    "ingest.apply": (ctx) =>
      run(() =>
        applyVault(workspace, model, store, {
          ...planOptions,
          folder: readFolder(ctx.body),
          dry_run: readDryRun(ctx.body),
          actor: ctx.actor,
        }),
      ),
  };
}
