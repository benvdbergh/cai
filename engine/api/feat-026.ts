// Ingest batch operations (FEAT-026). Not registered in OPERATIONS yet.
// The integrator adds these entries, the handlers in engine/caid/routes-026.ts,
// and the tool binding in mcp/tools-026.ts.
import type { JsonSchema } from "./schema.ts";
import type { Operation } from "./operations.ts";

const str: JsonSchema = { type: "string", minLength: 1 };
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });
const object = (properties: Record<string, JsonSchema>, required: string[]): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

/** One applied batch, as `.state/ingest-batches.json` stores it. `revertedAt` is set only after revert. */
export const INGEST_BATCH: JsonSchema = object(
  {
    id: { ...str, description: "The batch id. The commit trailer is CAI-Batch: <id>." },
    files: list({ ...str, description: "A workspace path, with forward slashes." }),
    commit: {
      type: ["string", "null"],
      description: "The Git commit of that batch. Null when apply stored the batch and did not commit.",
    },
    createdAt: { ...str, description: "When the batch was recorded, as an ISO-8601 time." },
    revertedAt: { ...str, description: "When the batch was reverted. Absent until then." },
  },
  ["id", "files", "commit", "createdAt"],
);

export const INGEST_BATCHES_LIST = "ingest.batches";
export const INGEST_BATCHES_REVERT = "ingest.revert";

export const feat026Operations: Operation[] = [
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
    pathParams: { id: { ...str, description: "The batch id to revert." } },
    body: object({}, []),
    response: object(
      {
        batch: INGEST_BATCH,
        status: { type: "string", enum: ["queued"] },
        decision: object({ class: str, level: str, reason: str }, ["class", "level", "reason"]),
      },
      [],
    ),
    tool: {
      name: "revert_ingest_batch",
      description:
        "Revert one applied ingest batch. The call reverts that commit when no later batch lists the same files. A conflict leaves the vault unchanged. A batch with more files than ingest.bulk_limit waits for a person.",
      readOnly: false,
    },
    actionClass: "nodes.organize",
  },
];
