// The operation registry: one entry per HTTP endpoint, with its request and response schemas,
// and the MCP tool that mirrors it (FEAT-016; inventory in blueprint/05-interfaces.md § HTTP API
// and MCP tools). caid routes and checks requests from it; cai-mcp lists and calls tools from it.
//
// To add an endpoint: add an Operation to its component's file in engine/api/ops/, then its handler
// in caid (engine/caid/routes/, keyed by the operation's id). A test fails while either side is missing.
import { VOCABULARY } from "../model/load.ts";
import { list, type JsonSchema } from "./schema.ts";
import { includeTarget, nodeId } from "./ops/common.ts";
import { graphOperations } from "./ops/graph.ts";
import { healthOperations } from "./ops/health.ts";
import { ingestOperations } from "./ops/ingest.ts";
import { ingestBatchOperations } from "./ops/ingest-batch.ts";
import { ingestExtractOperations } from "./ops/ingest-extract.ts";
import { ingestInboxOperations } from "./ops/ingest-inbox.ts";
import { modelOperations } from "./ops/model.ts";
import { reviewOperations } from "./ops/review.ts";
import { viewpointOperations } from "./ops/viewpoints.ts";
import { workingOperations } from "./ops/working.ts";
import { workspaceOperations } from "./ops/workspace.ts";
import type { Operation, ToolSpec } from "./types.ts";

export { NODE } from "./ops/graph.ts";
export { isWrite, type Method, type Operation, type ToolSpec } from "./types.ts";

/** The API's major version. Additive changes (a new endpoint, an optional field) keep it; anything else raises it. */
export const API_VERSION = 1;
export const VERSION_HEADER = "cai-api-version";
/** `agent` when cai-mcp calls for an agent; absent (a user action) for the Studio and the CLI. */
export const ACTOR_HEADER = "cai-actor";
/** The agent profile the autonomy levels match on (FEAT-006); cai-mcp sends `general` unless configured. */
export const PROFILE_HEADER = "cai-agent-profile";


export const OPERATIONS: Operation[] = [
  ...workspaceOperations,
  ...graphOperations,
  ...modelOperations,
  ...workingOperations,
  ...ingestOperations,
  ...ingestBatchOperations,
  ...ingestInboxOperations,
  ...ingestExtractOperations,
  ...reviewOperations,
  ...viewpointOperations,
  ...healthOperations,
];

/**
 * Tools that mirror one named query of `POST /graph/query` (05: `impact`; others go through
 * viewpoints). The task that adds the query to the catalog adds its tool here; cai-mcp calls
 * `POST /graph/query` with `{name: query, params: <the tool's arguments>}`.
 */
export interface QueryTool extends ToolSpec {
  query: string;
  input: JsonSchema;
}

export const QUERY_TOOLS: QueryTool[] = [
  {
    name: "impact",
    query: "impact",
    description:
      "What depends on a node, so what is affected if it changes or is retired (direction dependents), or what the node depends on (direction dependencies). Follows the dependency-bearing relation kinds over current edges at or above min_confidence (default: the workspace's minimum_confidence.impact; above 0 unrated edges are left out, at 0 every edge is followed); one row per reached node with its distance, the node it was reached from, the relation and the vocabulary term. Add terms [\"assignment\"] for ownership questions.",
    readOnly: true,
    input: {
      type: "object",
      properties: {
        node_id: nodeId,
        direction: { type: "string", enum: ["dependents", "dependencies"], default: "dependents" },
        depth: { type: "integer", minimum: 1, maximum: 5, default: 3 },
        include_target: includeTarget,
        min_confidence: { type: "number", minimum: 0, maximum: 1, description: "The minimum edge strength to follow. Default: the workspace's minimum_confidence.impact." },
        terms: list({ type: "string", enum: ["serving", "realization", "flow", "triggering", "access", "composition", "aggregation", "assignment"] }),
      },
      required: ["node_id"],
      additionalProperties: false,
    },
  },
  {
    name: "gap",
    query: "gap",
    description:
      "The baseline-versus-target gap: every target entity is still to build; a baseline entity that a current target-state edge touches is unchanged (carried forward); one that no target edge touches, in a domain that has target elements, is a retirement candidate. One row per entity with its gap kind. Give domain to cut by domain.",
    readOnly: true,
    input: {
      type: "object",
      properties: { domain: { type: "string", minLength: 1, description: "Only this domain." } },
      additionalProperties: false,
    },
  },
  // FEAT-075: graph traversal in one call each, over current edges in effect.
  {
    name: "neighborhood",
    query: "neighborhood",
    description:
      "The nodes one edge away from a node, in both directions: one row per edge with the neighbour's ID, title, kind, type, domain and layer, and the edge's ID, relation, confidence and direction (out or in). Reads current edges in effect only; closed edges and proposals are left out. Working-memory nodes and edges are left out unless include_working is true. Use it to walk the graph instead of many get_node calls.",
    readOnly: true,
    input: {
      type: "object",
      properties: {
        node_id: nodeId,
        include_working: { type: "boolean", default: false, description: "Also return working-memory neighbours and edges." },
      },
      required: ["node_id"],
      additionalProperties: false,
    },
  },
  {
    name: "related",
    query: "related",
    description:
      "The nodes a node reaches over current edges of one relation vocabulary term, read from source to target (for example term assignment from a team gives what it is assigned to). One row per edge with the node's ID, title, type and domain, and the edge's ID, relation and confidence. Closed edges and proposals are left out. Call it again from the other node to read the other direction.",
    readOnly: true,
    input: {
      type: "object",
      properties: {
        node_id: nodeId,
        term: { type: "string", enum: VOCABULARY, description: "The relation vocabulary term to follow." },
      },
      required: ["node_id", "term"],
      additionalProperties: false,
    },
  },
  {
    name: "domain_tree",
    query: "domain-tree",
    description:
      "Every entity of one domain with its parent over current edges of the domain's hierarchy relation (child to parent). A top-level entity has no parent. Proposals are left out. Use the domain IDs that get_model lists.",
    readOnly: true,
    input: {
      type: "object",
      properties: { domain: { type: "string", minLength: 1, description: "The domain ID." } },
      required: ["domain"],
      additionalProperties: false,
    },
  },
];

export function operation(id: string): Operation {
  const op = OPERATIONS.find((o) => o.id === id);
  if (!op) throw new Error(`No operation ${id}.`);
  return op;
}

/** The MCP input schema of an operation's tool: path parameters, query parameters and body properties in one object. */
export function toolInputSchema(op: Operation): JsonSchema {
  const properties: Record<string, JsonSchema> = { ...op.pathParams, ...op.query, ...op.body?.properties };
  const required = [...Object.keys(op.pathParams ?? {}), ...(op.body?.required ?? [])];
  return { type: "object", properties, required, additionalProperties: false };
}

/** Match a request path against an operation path; returns the decoded path parameters, or undefined. */
export function matchPath(pattern: string, path: string): Record<string, string> | undefined {
  const want = pattern.split("/");
  const got = path.split("/");
  if (want.length !== got.length) return undefined;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    const w = want[i]!;
    if (w.startsWith("{") && w.endsWith("}")) {
      if (got[i] === "") return undefined;
      try {
        params[w.slice(1, -1)] = decodeURIComponent(got[i]!);
      } catch {
        return undefined;
      }
    } else if (w !== got[i]) return undefined;
  }
  return params;
}

/** Fill an operation path with its parameters, encoded. */
export function fillPath(pattern: string, params: Record<string, unknown>): string {
  return pattern.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(String(params[name] ?? "")));
}
