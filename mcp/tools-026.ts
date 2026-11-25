// MCP tool for FEAT-026. cai-mcp does not list it until the server loads this binding.
import { feat026Operations } from "../engine/api/feat-026.ts";
import { type Operation, toolInputSchema } from "../engine/api/index.ts";
import type { McpTool } from "./server.ts";

export function revertIngestBatchTool(): { name: "revert_ingest_batch"; tool: McpTool; operation: Operation } {
  const operation = feat026Operations.find((op) => op.tool?.name === "revert_ingest_batch");
  if (!operation?.tool) throw new Error("FEAT-026 has no revert_ingest_batch tool.");
  return {
    name: "revert_ingest_batch",
    operation,
    tool: {
      name: operation.tool.name,
      description: operation.tool.description,
      inputSchema: toolInputSchema(operation),
      outputSchema: operation.response,
      annotations: { readOnlyHint: operation.tool.readOnly, destructiveHint: !operation.tool.readOnly, openWorldHint: false },
    },
  };
}
