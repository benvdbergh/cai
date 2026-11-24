// MCP tools for the cold-start plan (FEAT-023).
// cai-mcp lists a tool when its operation is in the registry. These bindings match feat023Operations.
import { type JsonSchema, type Operation, toolInputSchema } from "../engine/api/index.ts";
import { feat023Operations } from "../engine/api/feat-023.ts";

export interface Feat023Tool {
  name: string;
  description: string;
  readOnly: boolean;
  inputSchema: JsonSchema;
  op: Operation;
}

/** `ingest_plan` and `ingest_apply`. Scan has no MCP tool (05). */
export function feat023Tools(): Feat023Tool[] {
  const tools: Feat023Tool[] = [];
  for (const op of feat023Operations) {
    if (!op.tool) continue;
    tools.push({
      name: op.tool.name,
      description: op.tool.description,
      readOnly: op.tool.readOnly,
      inputSchema: toolInputSchema(op),
      op,
    });
  }
  return tools;
}
