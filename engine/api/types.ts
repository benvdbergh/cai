// The operation type every registry entry has (FEAT-016). The entries live in engine/api/ops/,
// one file per component; engine/api/operations.ts puts them together as OPERATIONS.
import type { ActionClass } from "../autonomy/index.ts";
import type { JsonSchema } from "./schema.ts";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ToolSpec {
  name: string;
  /** What the tool does, written for an agent choosing a tool. */
  description: string;
  /** True for a tool that changes nothing (MCP `readOnlyHint`). */
  readOnly: boolean;
  /** False for a write tool that only adds data (MCP `destructiveHint`). A write tool is destructive by default. */
  destructive?: boolean;
}

export interface Operation {
  /** Stable name; caid's handler for it has the same key. */
  id: string;
  method: Method;
  /** Path with `{name}` segments for path parameters, for example `/node/{id}`. */
  path: string;
  summary: string;
  /** Path parameters, each a string. */
  pathParams?: Record<string, JsonSchema>;
  /** Query-string parameters of a GET; each value arrives as text and is converted to the schema's type. */
  query?: Record<string, JsonSchema>;
  /** The JSON body of a POST, PUT or PATCH. Always an object schema. */
  body?: JsonSchema;
  /** The JSON body of a 200 answer. */
  response: JsonSchema;
  /** The MCP tool that mirrors this endpoint; none for the Studio-only and CLI-only endpoints (05). */
  tool?: ToolSpec;
  /**
   * The autonomy action class an agent call is checked against (01 · Autonomy levels); none for reads.
   * caid checks it before the handler runs. A write without a class is for users only (FEAT-016 behaviour 3).
   */
  actionClass?: ActionClass;
  /** True for a POST that changes nothing and has no read-only tool. */
  readOnly?: true;
  /** True when the handler checks each item against the autonomy levels, so caid does not check the call first. */
  gatesItems?: true;
  /** An agent call never executes. Unless its level refuses it, caid queues it with this reason. */
  agentHold?: string;
}

/** True for an operation that changes the workspace. */
export function isWrite(op: Operation): boolean {
  return op.method !== "GET" && op.readOnly !== true && op.tool?.readOnly !== true;
}
