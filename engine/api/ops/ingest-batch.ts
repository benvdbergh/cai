// Ingest batch operations: list applied batches and revert one (FEAT-026; 01 · Items, batches and undo).
import { list, object, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";
import { USER_ASKS } from "./common.ts";

const nonEmpty: JsonSchema = { type: "string", minLength: 1 };

/** One applied batch, as `.state/ingest-batches.json` stores it. `revertedAt` is set only after revert. */
export const INGEST_BATCH: JsonSchema = object(
  {
    id: { ...nonEmpty, description: "The batch id. The commit trailer is CAI-Batch: <id>." },
    files: list({ ...nonEmpty, description: "A workspace path, with forward slashes." }),
    commit: {
      type: ["string", "null"],
      description: "The Git commit of that batch. Null when apply stored the batch and did not commit.",
    },
    createdAt: { ...nonEmpty, description: "When the batch was recorded, as an ISO-8601 time." },
    revertedAt: { ...nonEmpty, description: "When the batch was reverted. Absent until then." },
  },
  ["id", "files", "commit", "createdAt"],
);

export const INGEST_BATCHES_LIST = "ingest.batches";
export const INGEST_BATCHES_REVERT = "ingest.revert";

export const ingestBatchOperations: Operation[] = [
  {
    id: INGEST_BATCHES_LIST,
    method: "GET",
    path: "/ingest/batches",
    summary: "List applied ingest batches from .state/ingest-batches.json (FEAT-026).",
    response: object({ batches: list(INGEST_BATCH) }, ["batches"]),
  },
  {
    id: INGEST_BATCHES_REVERT,
    method: "POST",
    path: "/ingest/batches/{id}/revert",
    summary: "Revert one ingest batch commit when no later batch lists the same file (FEAT-026).",
    pathParams: { id: { ...nonEmpty, description: "The batch id to revert." } },
    body: object({}, []),
    response: object(
      {
        batch: INGEST_BATCH,
        status: { type: "string", enum: ["queued"] },
        decision: object({ class: nonEmpty, level: nonEmpty, reason: nonEmpty }, ["class", "level", "reason"]),
      },
      [],
    ),
    tool: {
      name: "revert_ingest_batch",
      description:
        `Revert one applied ingest batch. The call reverts that commit when no later batch lists the same files. A conflict leaves the vault unchanged. A batch with more files than ingest.bulk_limit waits for a person. ${USER_ASKS}`,
      readOnly: false,
    },
    actionClass: "nodes.organize",
  },
];
