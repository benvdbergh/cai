// Graph operations: search, node reads, named queries, edges, entity create and retire, and
// backups (FEAT-004, FEAT-008 to FEAT-010, FEAT-013, FEAT-035; 05 · HTTP API and MCP tools).
import { anyObject, bool, list, nullableNum, nullableStr, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";
import { confidence, EDGE_RESULT, evidence, includeTarget, includeWorking, kind, layer, nodeId, state, studioNodeId } from "./common.ts";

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

export const graphOperations: Operation[] = [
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
    id: "nodes.create",
    method: "POST",
    path: "/nodes",
    summary: "Create a core entity of a declared type, without a note (02 · Domains).",
    body: object(
      {
        type: { type: "string", minLength: 1, description: "An entity type from get_model." },
        title: { type: "string", minLength: 1 },
        summary: str,
        state: { type: "string", enum: ["baseline", "target"], default: "baseline" },
        confidence: { type: "number", minimum: 0, maximum: 1, default: 1 },
        evidence: list({ type: "string", minLength: 1 }),
        props: { type: "object", description: "Typed properties of the new node." },
        created_by: str,
      },
      ["type", "title"],
    ),
    response: object({ node_id: str, status: str, decision: { type: "object" } }, []),
    tool: {
      name: "create_node",
      description:
        "Create a typed core entity with a title, for example a stub an expectation needs. Use a type from get_model and give evidence and an honest confidence. Search first so you do not duplicate a node; free-form knowledge belongs in remember.",
      readOnly: false,
      destructive: false,
    },
    actionClass: "core.write",
  },
  {
    id: "nodes.retire",
    method: "POST",
    path: "/nodes/{id}/retire",
    summary: "Retire a core entity: status deprecated or archived, current edges closed (03 · Retire versus delete).",
    pathParams: { id: studioNodeId },
    body: object({ status: { type: "string", enum: ["deprecated", "archived"], default: "deprecated" } }, []),
    response: object({ id: str, status: str, closed_edges: list(str), decision: { type: "object" } }, []),
    tool: {
      name: "retire_node",
      description:
        "Retire a core entity that no longer exists or applies: its status becomes deprecated (default) or archived and its current edges are closed. Nothing is deleted. Run impact first to see what depends on it.",
      readOnly: false,
    },
    actionClass: "node.retire",
  },
];
