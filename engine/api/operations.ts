// The operation registry: one entry per HTTP endpoint, with its request and response schemas,
// and the MCP tool that mirrors it (FEAT-016; inventory in blueprint/05-interfaces.md § HTTP API
// and MCP tools). caid routes and checks requests from it; cai-mcp lists and calls tools from it.
//
// To add an endpoint: add an Operation here, then its handler in caid (engine/caid/service.ts,
// `handlers`, keyed by the operation's id). A test fails while either side is missing.
import type { ActionClass } from "../autonomy/index.ts";
import { feat022Operations } from "./feat-022.ts";
import { feat023Operations } from "./feat-023.ts";
import { feat026Operations } from "./feat-026.ts";
import { feat027Operations } from "./feat-027.ts";
import { feat029Operations } from "./feat-029.ts";
import { feat049Operations } from "./feat-049.ts";
import { healthOperations } from "./health.ts";
import type { JsonSchema } from "./schema.ts";
import { studioOperations } from "./studio-ops.ts";

/** The API's major version. Additive changes (a new endpoint, an optional field) keep it; anything else raises it. */
export const API_VERSION = 1;
export const VERSION_HEADER = "cai-api-version";
/** `agent` when cai-mcp calls for an agent; absent (a user action) for the Studio and the CLI. */
export const ACTOR_HEADER = "cai-actor";
/** The agent profile the autonomy levels match on (FEAT-006); cai-mcp sends `general` unless configured. */
export const PROFILE_HEADER = "cai-agent-profile";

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

// ---- Shared pieces -------------------------------------------------------------------------

const str: JsonSchema = { type: "string" };
const nullableStr: JsonSchema = { type: ["string", "null"] };
const nullableNum: JsonSchema = { type: ["number", "null"] };
const bool: JsonSchema = { type: "boolean" };
const anyObject: JsonSchema = { type: "object" };
const kind: JsonSchema = { type: "string", enum: ["entity", "note", "source"] };
const layer: JsonSchema = { type: "string", enum: ["core", "working"] };
const state: JsonSchema = { type: ["string", "null"], enum: ["baseline", "target", null] };
const nodeId: JsonSchema = { type: "string", minLength: 1, description: "A node ID, for example a prefixed entity ID or NOTE-…" };
const includeWorking: JsonSchema = { type: "boolean", default: false, description: "Also return working-layer items." };
const includeTarget: JsonSchema = { type: "boolean", default: false, description: "Also return target-state nodes and edges." };

const object = (properties: Record<string, JsonSchema>, required: string[] = Object.keys(properties), extra: Partial<JsonSchema> = {}): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...extra,
});
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });

/** The generic projection of a node (03 · Columns), as every endpoint returns it. */
export const NODE: JsonSchema = object(
  {
    id: str,
    kind,
    layer,
    type: str,
    type_label: nullableStr,
    domain: nullableStr,
    state,
    title: str,
    summary: nullableStr,
    aliases: list(str),
    confidence: nullableNum,
    status: nullableStr,
    evidence: list(str),
    created_by: nullableStr,
    created_at: nullableStr,
    last_modified: nullableStr,
    last_seen: nullableStr,
    use_count: { type: "integer" },
    priority: nullableNum,
    props: anyObject,
  },
  undefined,
);

/** The other end of an edge, as get_node lists it. */
const NODE_REF: JsonSchema = object({ id: str, kind, layer, type: str, title: str, domain: nullableStr });

const SEARCH_HIT: JsonSchema = object(
  {
    id: str,
    kind,
    layer,
    type: str,
    type_label: nullableStr,
    domain: nullableStr,
    state,
    title: str,
    summary: nullableStr,
    confidence: nullableNum,
    flagged: bool,
    path: str,
    matched_by: list({ type: "string", enum: ["text", "vector"] }),
    fused_score: { type: "number" },
    priority: { type: "number" },
    rank: { type: "number" },
  },
  ["id", "kind", "layer", "type", "type_label", "domain", "state", "title", "summary", "confidence", "flagged", "matched_by", "fused_score", "priority", "rank"],
);

const FINDING: JsonSchema = { type: "object", required: ["severity", "file", "item", "rule", "message"] };

/** A passage: one heading section of a note (FEAT-013). */
const CHUNK_HIT: JsonSchema = object(
  {
    id: str,
    node_id: str,
    path: str,
    title: str,
    heading_path: list(str),
    text_ref: str,
    entity_ids: list(str),
    matched_by: list({ type: "string", enum: ["text", "vector"] }),
    fused_score: { type: "number" },
    priority: { type: "number" },
    rank: { type: "number" },
  },
  ["id", "node_id", "title", "heading_path", "text_ref", "entity_ids", "matched_by", "fused_score", "priority", "rank"],
);

/** The report of one ingestion run (FEAT-013). */
const INGEST_REPORT: JsonSchema = {
  type: "object",
  required: ["mode", "full", "added", "updated", "renamed", "archived", "needs_text", "relinked", "unlinked", "entities_created", "edges_added", "edges_closed", "chunks", "embedded", "findings"],
  properties: {
    mode: { type: "string", enum: ["git", "hash"] },
    full: bool,
    added: list(str),
    updated: list(str),
    renamed: list(object({ from: str, to: str })),
    archived: list(str),
    needs_text: list(str),
    relinked: list(str),
    unlinked: list(str),
    entities_created: list(str),
    edges_added: { type: "integer" },
    edges_closed: { type: "integer" },
    chunks: { type: "integer" },
    embedded: bool,
    findings: list(object({ path: str, severity: { type: "string", enum: ["error", "warning"] }, rule: str, message: str })),
  },
};

const confidence: JsonSchema = { type: "number", minimum: 0, maximum: 1 };
const evidence: JsonSchema = { ...list({ type: "string", minLength: 1 }), description: "References that justify it: vault file paths, source locators or session IDs." };

/** An autonomy decision that held a write back (FEAT-006): the write waits for a person. */
const QUEUED_FIELDS: Record<string, JsonSchema> = {
  status: { type: "string", enum: ["queued"] },
  decision: object({ class: str, level: str, reason: str }),
};

/** The outcome of one reconciled edge (FEAT-010), or a queued decision. */
const EDGE_RESULT: JsonSchema = object(
  {
    outcome: { type: "string", enum: ["add", "update", "supersede", "ignore", "dropped", "refused"] },
    edge_id: str,
    queued: bool,
    superseded: list(str),
    pending_supersede: str,
    finding: object({ severity: { type: "string", enum: ["warning", "error"] }, rule: str, message: str }),
    reason: str,
    ...QUEUED_FIELDS,
  },
  [],
);

const NOTIFICATION_TARGET: JsonSchema = object(
  {
    kind: { type: "string", enum: ["node", "note", "file"] },
    id: str,
    path: str,
  },
  ["kind"],
);

const NOTIFICATION_ITEM: JsonSchema = object({
  id: str,
  title: str,
  detail: str,
  kind: { type: "string", enum: ["notify", "result"] },
  at: str,
  targets: list(NOTIFICATION_TARGET),
});

// ---- The operations ------------------------------------------------------------------------

export const OPERATIONS: Operation[] = [
  {
    id: "workspace.get",
    method: "GET",
    path: "/workspace",
    summary: "The active workspace, caid's start time, the API version and the model's counts.",
    response: object({
      name: str,
      path: str,
      started_at: str,
      api_version: { type: "integer" },
      model: object({ domains: { type: "integer" }, types: { type: "integer" }, relations: { type: "integer" }, warnings: { type: "integer" } }),
    }),
  },
  {
    id: "model.get",
    method: "GET",
    path: "/model",
    summary: "The loaded model: domains, entity types, relations, unmapped relations and findings.",
    response: object({
      domains: list({ type: "object", required: ["id", "root"] }),
      types: list({ type: "object", required: ["name", "prefix", "domain", "label"] }),
      relations: list({ type: "object", required: ["type", "from", "to", "cardinality"] }),
      unmapped: list(str),
      vocabulary: list({ type: "object", required: ["term", "reads_as", "impact", "relations"] }),
      findings: list(FINDING),
    }),
    tool: {
      name: "get_model",
      description:
        "Get the workspace model: its domains (each with a folder root and optional hierarchy relation), entity types with their domain, ID prefix and label, relations with their vocabulary term, and model findings. Read it before creating or classifying anything.",
      readOnly: true,
    },
  },
  {
    id: "search",
    method: "POST",
    path: "/search",
    summary: "Hybrid search over nodes and passages, ranked by fused score, layer weight and priority (FEAT-008, FEAT-013).",
    body: object(
      {
        text: { type: "string", minLength: 1, description: "What to search for, in plain words." },
        kind,
        layer,
        type: { type: "string", description: "Only nodes of this entity type." },
        domain: { type: "string", description: "Only nodes of this domain." },
        folder: { type: "string", description: "Only notes under this vault folder." },
        min_confidence: { type: "number", minimum: 0, maximum: 1 },
        include_working: includeWorking,
        include_target: includeTarget,
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10 },
      },
      ["text"],
    ),
    response: object({ nodes: list(SEARCH_HIT), chunks: list(CHUNK_HIT) }),
    tool: {
      name: "search_context",
      description:
        "Search the company knowledge graph. Returns the best-matching nodes (entities, notes, sources) with their IDs, type, domain and rank, and the best-matching passages (heading sections of notes) with their note's ID, vault path and line range; cite the IDs in answers. By default only typed core knowledge in its current (baseline) state is searched; set include_working for free-form working memory and include_target for planned state. Filter by domain, type, kind, layer, vault folder or minimum confidence.",
      readOnly: true,
    },
  },
  {
    id: "node.get",
    method: "GET",
    path: "/node/{id}",
    summary: "One node with the notes that describe it, its sources and its other edges.",
    pathParams: { id: nodeId },
    query: { include_working: includeWorking, include_target: includeTarget },
    response: object({
      node: NODE,
      notes: list(object({ id: str, title: str, path: nullableStr, role: nullableStr })),
      sources: list(object({ id: str, title: str, source_kind: nullableStr, locator: nullableStr, direction: nullableStr })),
      edges: list(
        object({
          id: str,
          type: str,
          direction: { type: "string", enum: ["out", "in"] },
          layer,
          state,
          confidence: nullableNum,
          flagged: bool,
          status: nullableStr,
          node: NODE_REF,
        }),
      ),
    }),
    tool: {
      name: "get_node",
      description:
        "Get one node by ID: its columns (type, domain, layer, state, confidence, priority, properties), the notes that describe it with their vault paths, its source links, and its edges to other nodes with the relation type and direction. Use it to follow a search hit or a cited ID.",
      readOnly: true,
    },
  },
  {
    id: "graph.query",
    method: "POST",
    path: "/graph/query",
    summary: "Run a read-only named query from the catalog (FEAT-004).",
    body: object({ name: { type: "string", minLength: 1 }, params: anyObject }, ["name"]),
    response: object({ rows: list(anyObject), truncated: { ...bool, description: "True when the query had more rows than its bound: 500 rows for most queries; explorer-graph keeps at most 5000 nodes and 20000 edges." } }, ["rows"]),
    readOnly: true,
  },
  {
    id: "edges.set",
    method: "PUT",
    path: "/nodes/{id}/edges",
    summary: "Propose edges from a node; each is reconciled as add, update, supersede or ignore (FEAT-010).",
    pathParams: { id: nodeId },
    body: object({
      edges: list(
        object(
          {
            type: { type: "string", minLength: 1, description: "A catalog relation (or DESCRIBES, HAS_SOURCE) for a core edge; a free-text phrase for a working edge." },
            to: nodeId,
            confidence,
            state: { type: "string", enum: ["baseline", "target"], description: "Core edges only; default baseline." },
            layer: { ...layer, description: "Default core." },
            evidence,
          },
          ["type", "to", "confidence"],
        ),
      ),
    }),
    response: object({ results: list(EDGE_RESULT) }),
    tool: {
      name: "set_edges",
      description:
        "Add typed relations from a node to other nodes. Use a catalog relation from get_model between types it allows, with a confidence from 0 to 1 and evidence. Below the trusted threshold an edge waits in the review queue; for a one-per-node relation a confident new edge supersedes the current one. Each edge answers its outcome. Free-text relations belong in remember, not here.",
      readOnly: false,
    },
    actionClass: "core.write",
    gatesItems: true,
  },
  {
    id: "working.remember",
    method: "POST",
    path: "/working",
    summary: "Record free-form knowledge in the working layer, resolved against the core first (FEAT-012).",
    body: object(
      {
        title: { type: "string", minLength: 1 },
        label: { type: "string", description: "A free-form label; preference for agent and user preferences." },
        summary: str,
        evidence,
        relations: list(object({ relation: { type: "string", minLength: 1 }, to: nodeId, confidence }, ["relation", "to"])),
        domain_hint: str,
        created_by: str,
      },
      ["title"],
    ),
    response: object(
      {
        outcome: { type: "string", enum: ["core", "working", "created"] },
        node_id: str,
        merge_proposal: object({ into: str, similarity: { type: "number" } }),
        edges: list(EDGE_RESULT),
        ...QUEUED_FIELDS,
      },
      [],
    ),
    tool: {
      name: "remember",
      description:
        "Remember something that is not (yet) typed company knowledge: an observation, a loose fact, a preference (label preference), with evidence and optional free-text relations to other node IDs. An exact title or alias match reuses the existing node instead of creating a duplicate. Working memory stays out of default search.",
      readOnly: false,
      destructive: false,
    },
    actionClass: "working.write",
  },
  {
    id: "working.promote",
    method: "POST",
    path: "/working/{id}/promote",
    summary: "Promote a working item to a new core node of a type, or merge it into a core node (FEAT-012).",
    pathParams: { id: nodeId },
    body: object(
      {
        type: { type: "string", minLength: 1, description: "The entity type the item becomes." },
        confidence,
        props: { ...anyObject, description: "Typed properties of the new node." },
        merge_into: { ...nodeId, description: "Merge into this core node instead of creating one." },
        created_by: str,
      },
      [],
    ),
    response: object({ node_id: str, edges: list(EDGE_RESULT), ...QUEUED_FIELDS }, []),
    tool: {
      name: "promote",
      description:
        "Propose that a working item is a real entity: give its type and your confidence, or merge_into an existing core node it duplicates. By default this waits for the user's review and answers queued.",
      readOnly: false,
    },
    actionClass: "working.promote",
    gatesItems: true,
  },
  {
    id: "graph.backup",
    method: "POST",
    path: "/graph/backup",
    summary: "Take a manual graph backup (FEAT-009).",
    body: object({}, []),
    response: object({
      backup: object({ name: str, path: str, created_at: str, trigger: { type: "string", enum: ["daily", "manual"] }, nodes: { type: "integer" }, edges: { type: "integer" }, chunks: { type: "integer" } }),
    }),
  },
  {
    id: "ingest.run",
    method: "POST",
    path: "/ingest/run",
    summary: "Run the vault change check and ingest what changed; full re-reads every file (FEAT-013).",
    body: object({ full: { type: "boolean", default: false, description: "Re-read every file instead of only the changes." } }, []),
    response: object({ ingest: INGEST_REPORT }),
  },
  {
    id: "ingest.last",
    method: "GET",
    path: "/ingest/run",
    summary: "The last ingestion run: its report or its error, and when it finished (FEAT-013).",
    response: object({ ingest: { type: ["object", "null"], required: ["finished_at"] } }),
  },
  {
    id: "ingest.decide",
    method: "POST",
    path: "/ingest/items/{id}/decide",
    summary: "Ignore one ingest item. A user call sets props.ignored on the generic note. An agent call is queued (FEAT-021).",
    pathParams: { id: nodeId },
    body: object(
      {
        decision: {
          type: "string",
          enum: ["ignore"],
          description: "Ignore this note. Confirm, reject, merge and reassign are not accepted yet.",
        },
      },
      ["decision"],
    ),
    response: object({ id: str, ignored: bool, ...QUEUED_FIELDS }, []),
    tool: {
      name: "decide_ingest_item",
      description:
        "Ignore one note. A user call sets props.ignored to true on the generic note. An agent call is queued and leaves that mark unchanged. Confirm, reject, merge and reassign are not accepted yet.",
      readOnly: false,
    },
    actionClass: "review.decide",
    agentHold: "An agent ignore waits until 01 names a class for it.",
  },
  {
    id: "notifications.list",
    method: "GET",
    path: "/notifications",
    summary: "List notifications: results of work done after a decision and notify-level actions.",
    response: object({ items: list(NOTIFICATION_ITEM) }),
  },
  ...feat022Operations,
  ...feat023Operations,
  ...feat026Operations,
  ...feat027Operations,
  ...feat029Operations,
  ...feat049Operations,
  ...healthOperations,
  ...studioOperations,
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
      "What depends on a node, so what is affected if it changes or is retired (direction dependents), or what the node depends on (direction dependencies). Follows the dependency-bearing relation kinds over current, trusted edges; one row per reached node with its distance, the node it was reached from, the relation and the vocabulary term. Add terms [\"assignment\"] for ownership questions.",
    readOnly: true,
    input: {
      type: "object",
      properties: {
        node_id: nodeId,
        direction: { type: "string", enum: ["dependents", "dependencies"], default: "dependents" },
        depth: { type: "integer", minimum: 1, maximum: 5, default: 3 },
        include_target: includeTarget,
        min_confidence: { type: "number", minimum: 0, maximum: 1 },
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
