// Append one ingest batch record (FEAT-023). Revert is another task.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mintId } from "../../graph/ids.ts";
import type { IngestBatchRecord } from "./types.ts";

export function ingestBatchPath(workspace: string): string {
  return join(workspace, ".state", "ingest-batches.json");
}

/** Append `{ id, files, commit: null, createdAt }` to `.state/ingest-batches.json`. Create the file when it is missing. */
export async function appendIngestBatch(workspace: string, files: string[], now = new Date()): Promise<IngestBatchRecord> {
  const record: IngestBatchRecord = {
    id: mintId("BATCH"),
    files: [...files],
    commit: null,
    createdAt: now.toISOString(),
  };
  const path = ingestBatchPath(workspace);
  await mkdir(join(workspace, ".state"), { recursive: true });
  let records: IngestBatchRecord[] = [];
  try {
    const parsed = JSON.parse(await readFile(path, "utf8")) as unknown;
    if (!Array.isArray(parsed)) throw new Error(".state/ingest-batches.json must be a list.");
    records = parsed as IngestBatchRecord[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  records.push(record);
  await writeFile(path, `${JSON.stringify(records, null, 2)}\n`, "utf8");
  return record;
}
