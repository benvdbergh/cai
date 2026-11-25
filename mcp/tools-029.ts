// MCP tools for inbox classification (FEAT-029). cai-mcp does not list them until they join the registry.
import { feat029Operations } from "../engine/api/feat-029.ts";
import { toolInputSchema } from "../engine/api/index.ts";
import type { McpTool } from "./server.ts";

/** Tools this feature adds. Today that is `list_ingest_items` for `GET /ingest/items`. */
export function listInboxTools(): McpTool[] {
  const tools: McpTool[] = [];
  for (const op of feat029Operations) {
    if (!op.tool) continue;
    tools.push({
      name: op.tool.name,
      description: op.tool.description,
      inputSchema: toolInputSchema(op),
      outputSchema: op.response,
      annotations: { readOnlyHint: op.tool.readOnly, destructiveHint: !op.tool.readOnly, openWorldHint: false },
    });
  }
  return tools;
}
