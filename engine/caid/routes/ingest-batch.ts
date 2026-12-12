// caid handlers for ingest batches (FEAT-026; 01 · Items, batches and undo).
// `ingest.batches` lists `.state/ingest-batches.json`.
// `ingest.revert` reverts one batch commit when no later batch lists the same file.
// caid checks a revert as `nodes.organize` with the number of files in the batch (behaviour 10).
// Revert does not run the ingest pipeline.
import { ApiError } from "../../api/index.ts";
import { INGEST_BATCHES_LIST, INGEST_BATCHES_REVERT } from "../../api/ops/ingest-batch.ts";
import { IngestBatchError, listIngestBatches, revertIngestBatch } from "../../ingest/batch/batch.ts";
import type { Route } from "../dispatch.ts";

export interface IngestBatchRouteContext {
  /** Workspace folder. It is the Git repository root. */
  workspaceDir: string;
}

function api<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    throw mapped(e);
  }
}

async function apiAsync<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw mapped(e);
  }
}

function mapped(e: unknown): unknown {
  return e instanceof IngestBatchError ? new ApiError(e.code, e.message) : e;
}

export function ingestBatchHandlers(c: IngestBatchRouteContext): Record<string, Route> {
  return {
    [INGEST_BATCHES_LIST]: async () => api(() => ({ batches: listIngestBatches(c.workspaceDir) })),
    [INGEST_BATCHES_REVERT]: {
      facts: (ctx) => {
        const id = ctx.params.id ?? "";
        const batch = api(() => listIngestBatches(c.workspaceDir)).find((record) => record.id === id);
        if (!batch) throw new ApiError("not-found", `Batch ${id} does not exist.`);
        return { files: batch.files.length, targets: [id], summary: `revert ingest batch ${id}` };
      },
      run: async (ctx) => apiAsync(async () => ({ batch: await revertIngestBatch(c.workspaceDir, ctx.params.id ?? "") })),
    },
  };
}
