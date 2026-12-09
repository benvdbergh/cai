// Operations the Studio views need beyond the Phase 1 and 2 registry (FEAT-035, FEAT-036, FEAT-040):
// the working-layer list and archive, entity create and retire, folder graduation, and saved viewpoints (FEAT-037).
import type { JsonSchema } from "./schema.ts";
import type { Operation } from "./operations.ts";

const str: JsonSchema = { type: "string" };
const nodeId: JsonSchema = { type: "string", minLength: 1, description: "A node ID, for example a prefixed entity ID or MEM-…" };
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });
const object = (properties: Record<string, JsonSchema>, required: string[] = Object.keys(properties)): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
/** A node in the generic projection (the registry's NODE schema; not imported, to keep the module graph acyclic). */
const node: JsonSchema = { type: "object", description: "A node, as get_node returns it." };

const WORKING_EDGE = object({
  id: str,
  from: str,
  from_title: str,
  to: str,
  to_title: str,
  relation: { ...str, description: "The free-text relation phrase." },
  confidence: { type: ["number", "null"] },
  evidence: list(str),
});

const viewpointId: JsonSchema = { type: "string", minLength: 1, description: "The viewpoint id: its file name in model/viewpoints/ without .yaml." };
/** A viewpoint as 03 · Viewpoint definition describes it. caid validates it against the model on save. */
const VIEWPOINT: JsonSchema = {
  type: "object",
  properties: {
    id: str,
    title: str,
    question: str,
    origin: { type: "string", enum: ["user", "agent"] },
    scope: {
      type: "object",
      properties: {
        domains: list(str),
        types: list(str),
        relations: list(str),
        depth: { type: "integer", minimum: 1, maximum: 5 },
        state: { type: "string", enum: ["baseline", "target", "both"] },
        layer: { type: "string", enum: ["core", "core+working"] },
        where: { type: "object" },
      },
    },
    layout: { type: "string", enum: ["tree", "list", "graph", "diagram", "matrix", "heatmap"] },
    group_by: { type: "string", enum: ["none", "parent", "type", "domain"] },
    measure: str,
    positions: { type: "object", description: "Diagram positions the user moved: node ID to [x, y]." },
  },
};

export const studioOperations: Operation[] = [
  {
    id: "working.list",
    method: "GET",
    path: "/working",
    summary: "List working items by priority, with their working edges and the promotion autonomy level (FEAT-040).",
    query: {
      limit: { type: "integer", minimum: 1, maximum: 500, default: 200 },
      include_archived: { type: "boolean", default: false, description: "Also list archived items." },
    },
    response: object(
      {
        items: list(node),
        edges: list(WORKING_EDGE),
        promotion_level: { type: "string", enum: ["auto", "notify", "propose", "blocked"], description: "The configured level of working.promote." },
        truncated: { type: "boolean" },
      },
      ["items", "edges", "promotion_level"],
    ),
    tool: {
      name: "list_working",
      description:
        "List working memory by priority: free-form items with evidence, last seen and use count, and their free-text relations. Use it for a working-memory digest or to find items worth promoting. Archived items are left out unless include_archived is true.",
      readOnly: true,
    },
  },
  {
    id: "working.archive",
    method: "POST",
    path: "/working/{id}/archive",
    summary: "Archive a working item (03 · Layers: archived by the user, never expired). Users only.",
    pathParams: { id: nodeId },
    body: object({}, []),
    response: object({ id: str, status: { type: "string", enum: ["archived"] } }),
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
    pathParams: { id: nodeId },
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
  {
    id: "ingest.folders.graduate",
    method: "POST",
    path: "/ingest/folders/graduate",
    summary:
      "Graduate a vault folder to enforced validation once its coverage meets ingest.coverage_target (FEAT-030), or undo that. A dry run by default: it answers the validation.enforced_folders diff and writes nothing. Users only.",
    body: object(
      {
        folder: { type: "string", minLength: 1, description: "Vault folder, relative to the vault root." },
        dry_run: { type: "boolean", default: true, description: "Answer the settings diff without writing." },
        undo: { type: "boolean", default: false, description: "Remove the folder from enforced validation instead." },
      },
      ["folder"],
    ),
    response: object(
      {
        folder: str,
        dry_run: { type: "boolean" },
        undo: { type: "boolean" },
        diff: { ...list(str), description: "Lines of the workspace.yaml change to validation.enforced_folders." },
        enforced_folders: { ...list(str), description: "The setting after the change." },
        coverage: { type: ["number", "null"] },
      },
      ["folder", "dry_run", "undo", "diff", "enforced_folders", "coverage"],
    ),
  },
  {
    id: "viewpoints.list",
    method: "GET",
    path: "/viewpoints",
    summary: "List the saved viewpoints in model/viewpoints/ (03 · Viewpoint definition).",
    response: object({ viewpoints: list(VIEWPOINT) }),
    tool: {
      name: "list_viewpoints",
      description: "List saved viewpoints: each answers one stakeholder question with a scope and a layout. Look here first for a viewpoint that fits a stakeholder question before building an answer by hand.",
      readOnly: true,
    },
  },
  {
    id: "viewpoints.get",
    method: "GET",
    path: "/viewpoints/{id}",
    summary: "Read one saved viewpoint.",
    pathParams: { id: viewpointId },
    response: object({ viewpoint: VIEWPOINT }),
    tool: { name: "get_viewpoint", description: "Read one saved viewpoint: its question, scope, layout, grouping and measure.", readOnly: true },
  },
  {
    id: "viewpoints.save",
    method: "PUT",
    path: "/viewpoints/{id}",
    summary: "Create or replace a viewpoint file after validating it against the model. Changes no node, edge or type.",
    pathParams: { id: viewpointId },
    body: object({ viewpoint: VIEWPOINT }),
    response: object({ viewpoint: VIEWPOINT, created: { type: "boolean" }, status: str, decision: { type: "object" } }, []),
    tool: {
      name: "save_viewpoint",
      description:
        "Save a viewpoint that answers a stakeholder question so the next person can reuse it: a title, the question, a scope (domains, types, relations, depth 1-5, state, layer) and a layout (tree, list, graph, diagram, matrix, heatmap). Types and relations must come from get_model. Do not draw: diagram positions are the user's.",
      readOnly: false,
      destructive: false,
    },
    actionClass: "viewpoint.change",
  },
  {
    id: "viewpoints.delete",
    method: "DELETE",
    path: "/viewpoints/{id}",
    summary: "Delete a viewpoint file. Changes no node, edge or type.",
    pathParams: { id: viewpointId },
    response: object({ id: str, deleted: { type: "boolean" }, status: str, decision: { type: "object" } }, []),
    tool: { name: "delete_viewpoint", description: "Delete a saved viewpoint that no longer answers a question. The graph is not changed.", readOnly: false },
    actionClass: "viewpoint.change",
  },
  {
    id: "viewpoints.run",
    method: "POST",
    path: "/viewpoints/{id}/run",
    summary: "Run a viewpoint: the entities in its scope, the nodes its relations reach within depth, and the edges between them.",
    pathParams: { id: viewpointId },
    body: object({}, []),
    response: object(
      {
        nodes: list(object({ id: str, title: str, type: str, type_label: { type: ["string", "null"] }, domain: { type: ["string", "null"] }, state: { type: ["string", "null"] }, layer: str, status: { type: ["string", "null"] }, props: { type: "object" }, in_scope: { type: "boolean" } })),
        edges: list(object({ id: str, type: str, from: str, to: str, state: { type: ["string", "null"] }, layer: str, confidence: { type: ["number", "null"] } })),
        truncated: { type: "boolean" },
      },
      ["nodes", "edges"],
    ),
    tool: {
      name: "run_viewpoint",
      description: "Run a saved viewpoint and get the nodes and edges that answer its question. Cite the node IDs in your answer.",
      readOnly: true,
    },
    readOnly: true,
  },
];
