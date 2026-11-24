// MCP tool for a model proposal (FEAT-022). The integrator registers this next to the other tools.
// `POST /model/apply` has no tool. A person applies a proposal.
import { feat022Operations } from "../engine/api/feat-022.ts";
import { toolInputSchema, type Operation } from "../engine/api/operations.ts";
import type { JsonSchema } from "../engine/api/schema.ts";

export interface ModelChangeTool {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  operationId: string;
  readOnly: boolean;
}

/** The MCP tools this feature adds. Apply is not a tool. */
export function modelChangeTools(operations: readonly Operation[] = feat022Operations): ModelChangeTool[] {
  return operations.flatMap((op) =>
    op.tool
      ? [
          {
            name: op.tool.name,
            description: op.tool.description,
            inputSchema: toolInputSchema(op),
            outputSchema: op.response,
            operationId: op.id,
            readOnly: op.tool.readOnly,
          },
        ]
      : [],
  );
}

/** Map a tool call onto its operation. The arguments are the propose body. */
export function callModelChangeTool(name: string, args: Record<string, unknown>, operations: readonly Operation[] = feat022Operations): { operationId: string; args: Record<string, unknown> } {
  const op = operations.find((item) => item.tool?.name === name);
  if (!op) throw new Error(`Unknown tool ${name}.`);
  return { operationId: op.id, args };
}
