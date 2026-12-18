// Working-layer operations: remember, promote, list and archive (FEAT-012, FEAT-040).
import { anyObject, list, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";
import { confidence, EDGE_RESULT, evidence, nodeId, QUEUED_FIELDS, studioNodeId, USER_ASKS } from "./common.ts";

/** A node in the generic projection (NODE in ./graph.ts), described loosely. */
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

export const workingOperations: Operation[] = [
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
        confidence: { ...confidence, description: "The new entity's relevance to the organization. Leave it out when you cannot judge it: the entity is then unrated." },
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
        `Propose that a working item is a real entity: give its type, and its relevance as confidence when you can judge it, or merge_into an existing core node it duplicates. By default this waits for the user's review and answers queued; at a higher working.promote or working.merge level it writes the core directly. ${USER_ASKS}`,
      readOnly: false,
    },
    actionClass: "working.promote",
    gatesItems: true,
  },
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
    pathParams: { id: studioNodeId },
    body: object({}, []),
    response: object({ id: str, status: { type: "string", enum: ["archived"] } }),
  },
];
