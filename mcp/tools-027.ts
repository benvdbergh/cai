// MCP tools for the review queue (FEAT-027). cai-mcp lists these when the integrator
// registers feat027Operations. This file does not edit the MCP server.
import { feat027Operations } from "../engine/api/feat-027.ts";
import { toolInputSchema } from "../engine/api/index.ts";
import type { McpTool } from "./server.ts";

/** `list_review_items` and `resolve_review_item`, one per feat027Operations tool. */
export function reviewTools(): McpTool[] {
  return feat027Operations.flatMap((op) => {
    if (!op.tool) return [];
    const tool: McpTool = {
      name: op.tool.name,
      description: op.tool.description,
      inputSchema: toolInputSchema(op),
      outputSchema: op.response,
      annotations: { readOnlyHint: op.tool.readOnly, destructiveHint: !op.tool.readOnly, openWorldHint: false },
    };
    return [tool];
  });
}
