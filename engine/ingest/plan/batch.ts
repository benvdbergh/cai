// Append one ingest batch record (FEAT-023). FEAT-026 owns the batch file.
import { join } from "node:path";
import { appendPendingBatch } from "../batch/batch.ts";
import type { IngestBatchRecord } from "./types.ts";

export function ingestBatchPath(workspace: string): string {
  return join(workspace, ".state", "ingest-batches.json");
}

/** Append `{ id, files, commit: null, createdAt }`. Do not commit Git. Do not move files. */
export async function appendIngestBatch(workspace: string, files: string[], now = new Date()): Promise<IngestBatchRecord> {
  const record = appendPendingBatch(workspace, files, now);
  return { id: record.id, files: [...record.files], commit: null, createdAt: record.createdAt };
}
