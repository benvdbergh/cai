// covers: AC-026.6
import { describe, expect, it } from "vitest";
import { validate } from "../engine/api/schema.ts";
import { revertIngestBatchTool } from "./tools-026.ts";

describe("revert_ingest_batch (FEAT-026)", () => {
  it("maps the tool to POST /ingest/batches/{id}/revert", () => {
    // covers: AC-026.6
    const { name, tool, operation } = revertIngestBatchTool();
    expect(name).toBe("revert_ingest_batch");
    expect(tool.name).toBe("revert_ingest_batch");
    expect(tool.annotations.readOnlyHint).toBe(false);
    expect(tool.annotations.destructiveHint).toBe(true);
    expect(operation.method).toBe("POST");
    expect(operation.path).toBe("/ingest/batches/{id}/revert");
    expect(operation.id).toBe("ingest.revert");
    expect(validate(tool.inputSchema, { id: "batch-harbor" })).toEqual([]);
    expect(validate(tool.inputSchema, {})).not.toEqual([]);
  });
});
