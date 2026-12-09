// Operations the Studio views need beyond the Phase 1 and 2 registry (FEAT-035, FEAT-036, FEAT-040):
// the working-layer list and archive, entity create and retire, and folder graduation.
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
    summary: "Graduate a vault folder to enforced validation once its coverage meets ingest.coverage_target (FEAT-030). Users only.",
    body: object({ folder: { type: "string", minLength: 1, description: "Vault folder, relative to the vault root." } }),
    response: object({ folder: str, graduated_at: str, coverage: { type: "number" }, note_ids: list(str) }),
  },
];
