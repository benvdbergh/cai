// caid handlers for ingest batches (FEAT-026; 01 · Items, batches and undo).
// `ingest.batches` lists `.state/ingest-batches.json`.
// `ingest.revert` reverts one batch commit when no later batch lists the same file.
// Revert does not run the ingest pipeline.
import { ApiError } from "../api/index.ts";
import { INGEST_BATCHES_LIST, INGEST_BATCHES_REVERT } from "../api/feat-026.ts";
import { IngestBatchError, listIngestBatches, revertIngestBatch } from "../ingest/batch/batch.ts";
import type { Handler } from "./service.ts";

export interface IngestBatchRouteContext {
  /** Workspace folder. It is the Git repository root. */
  workspaceDir: string;
}

function api<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof IngestBatchError) throw new ApiError(e.code, e.message);
    throw e;
  }
}

export function ingestBatchHandlers(c: IngestBatchRouteContext): Record<string, Handler> {
  return {
    [INGEST_BATCHES_LIST]: async () => api(() => ({ batches: listIngestBatches(c.workspaceDir) })),
    [INGEST_BATCHES_REVERT]: async (ctx) => api(() => ({ batch: revertIngestBatch(c.workspaceDir, ctx.params.id ?? "") })),
  };
}
