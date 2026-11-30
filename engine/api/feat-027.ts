// Review queue operations (FEAT-027). Register these on the operation registry.
// This file does not edit operations.ts. The integrator adds `feat027Operations` there.
import type { Operation } from "./operations.ts";
import type { JsonSchema } from "./schema.ts";

const str: JsonSchema = { type: "string" };
const nullableStr: JsonSchema = { type: ["string", "null"] };
const nullableNum: JsonSchema = { type: ["number", "null"] };
const bool: JsonSchema = { type: "boolean" };
const confidence: JsonSchema = { type: "number", minimum: 0, maximum: 1 };
const kind: JsonSchema = {
  type: "string",
  enum: ["edge", "unlinked_note", "unclassified", "ambiguous", "promotion", "merge", "model_proposal", "realization"],
};
const decision: JsonSchema = { type: "string", enum: ["confirm", "reject", "merge", "reassign"] };

const object = (properties: Record<string, JsonSchema>, required: string[] = Object.keys(properties)): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const REVIEW_ITEM: JsonSchema = object({
  id: str,
  kind,
  target_id: str,
  confidence: nullableNum,
  evidence: { type: "array", items: str },
  cross_domain: bool,
  title: nullableStr,
  path: nullableStr,
  proposal: { type: ["object", "null"] },
});

/** `GET /review` and `POST /review/{id}/decide`. Spread into `OPERATIONS` when you wire the route. */
export const feat027Operations: Operation[] = [
  {
    id: "review.list",
    method: "GET",
    path: "/review",
    summary: "List the review queue. The list is a query over the graph (FEAT-027).",
    query: {
      kind: { ...kind, description: "Return only this kind of item." },
      min_confidence: { ...confidence, description: "Return items whose confidence is a number at or above this value." },
    },
    response: object({ items: { type: "array", items: REVIEW_ITEM } }),
    tool: {
      name: "list_review_items",
      description:
        "List items that wait for a person. The list is a query over the graph. It includes edges, unlinked notes, unclassified notes, ambiguous classifications, promotions, merges, model proposals, and realization candidates that are stored.",
      readOnly: true,
    },
  },
  {
    id: "review.decide",
    method: "POST",
    path: "/review/{id}/decide",
    summary: "Confirm, reject, or merge one review item. Id bulk confirms every item at or above min_confidence (FEAT-027).",
    pathParams: {
        id: {
        type: "string",
        minLength: 1,
        description: "A queue id or bulk.",
      },
    },
    body: object(
      {
        decision: { ...decision, description: "confirm, reject, merge, or reassign. ignore is not this endpoint." },
        min_confidence: { ...confidence, description: "Required when id is bulk. Confirms items at or above this confidence." },
        domain: { ...str, description: "Domain id. Required when decision is reassign." },
      },
      ["decision"],
    ),
    response: {
      type: "object",
      additionalProperties: false,
      required: [],
      properties: {
        id: str,
        // Success sends the review decision. A queued call sends {class, level, reason} instead.
        decision: { description: "confirm, reject, or merge. When status is queued, this is the autonomy decision." },
        applied: bool,
        results: {
          type: "array",
          items: object({ id: str, kind, outcome: { type: "string", enum: ["confirmed", "rejected", "merged", "reassigned", "realized"] } }),
        },
        status: { type: "string", enum: ["queued"] },
      },
    },
    tool: {
      name: "resolve_review_item",
      description:
        "Decide one review item. confirm of an edge sets its confidence to 1. reject of an edge keeps it rejected. confirm of a promotion checks working.promote and then promotes. confirm or merge of a merge proposal checks working.merge and then merges. reassign writes the domain on a note. ignore is not this tool.",
      readOnly: false,
    },
    actionClass: "review.decide",
    gatesItems: true,
  },
];
