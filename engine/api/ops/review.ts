// Review queue operations (FEAT-027): `GET /review` and `POST /review/{id}/decide`.
import { bool, nullableNum, nullableStr, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";
import { confidence, FRONT_MATTER_WRITES, USER_ASKS_DECIDE } from "./common.ts";

const kind: JsonSchema = {
  type: "string",
  enum: ["edge", "node", "unlinked_note", "unclassified", "ambiguous", "promotion", "merge", "model_proposal", "realization"],
};
const decision: JsonSchema = { type: "string", enum: ["confirm", "reject", "merge", "reassign"] };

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
  proposed_by: { ...nullableStr, description: "Who stored the item: created_by of the edge or node." },
  recorded_at: { ...nullableStr, description: "When the edge was recorded or the node was created." },
  nodes: {
    type: "array",
    description: "Every node the item names: edge ends, the retired edge's ends, the merge target and the item's own node.",
    items: object({ id: str, kind: str, layer: str, type: str, domain: nullableStr, state: nullableStr, title: str, source_kind: { type: "string", description: "A source's kind (FEAT-071)." } }, ["id", "kind", "layer", "type", "domain", "state", "title"]),
  },
  previous_confidence: { ...nullableNum, description: "Proposals that change a current item: its confidence now. Same as original.confidence." },
  original: { type: ["object", "null"], description: "Proposals that change a current item: the item as it is now. Null for a new item and other kinds." },
  replaces: { ...object({ id: str, type: str, from: str, to: str }), type: ["object", "null"], description: "Successor edges: the current edge that accept retires." },
  follows: {
    type: "array",
    description: "Merge items: the working edges that move to the merge target.",
    items: object({ id: str, relation: str, direction: { type: "string", enum: ["out", "in"] }, other: str }),
  },
  batch: { ...nullableStr, description: "The review batch that holds the item: the ingest run or agent change set that proposed it, split by review.max_batch_size. Null when no run proposed it (FEAT-069, FEAT-073)." },
});

const REVIEW_BATCH: JsonSchema = object({
  id: str,
  run_id: str,
  part: { type: "integer", minimum: 1 },
  parts: { type: "integer", minimum: 1 },
  title: str,
  source_kind: { type: "string", enum: ["note", "folder_plan", "inbox", "agent", "agent_ingest"], description: "What made the batch: a note, a folder plan, the inbox, an agent change set (FEAT-073), or an agent's ingest run (FEAT-075)." },
  source: str,
  created_by: nullableStr,
  created_at: str,
  rationale: { ...str, description: "An agent change set's rationale." },
  items: { type: "array", items: str, description: "Queue ids of its open items." },
}, ["id", "run_id", "part", "parts", "title", "source_kind", "source", "created_by", "created_at", "items"]);

export const reviewOperations: Operation[] = [
  {
    id: "review.list",
    method: "GET",
    path: "/review",
    summary: "List the review queue. The list is a query over the graph (FEAT-027); filter by node, proposer and batch (FEAT-073).",
    query: {
      kind: { ...kind, description: "Return only this kind of item." },
      min_confidence: { ...confidence, description: "Return items whose confidence is a number at or above this value." },
      node: { type: "string", minLength: 1, description: "Return only items that name this node: as the item's target, an edge end or the node a proposal changes." },
      proposer: { type: "string", minLength: 1, description: "Return only items that this proposer stored (proposed_by), for example agent." },
      batch: { type: "string", minLength: 1, description: "Return only the items of this batch. A run id returns every part of the run." },
    },
    response: object({
      items: { type: "array", items: REVIEW_ITEM },
      batches: { type: "array", items: REVIEW_BATCH, description: "Batches that hold open items, newest first (FEAT-069). With a filter, only the batches that hold a matching item; each still lists all its items." },
      max_batch_size: { type: "integer", minimum: 1, description: "review.max_batch_size, default 15." },
    }, ["items"]),
    tool: {
      name: "list_review_items",
      description:
        "List items that wait for a person. The list is a query over the graph. It includes proposed edges and nodes (new ones, and changes to current ones with the original beside them), unlinked notes, unclassified notes, ambiguous classifications, promotions, merges, model proposals, and realization candidates that are stored. Items that one ingest run or one agent change set made come in batches: each item names its batch, and batches lists each batch with its title, source kind, rationale and item ids. Filter by node (items that name a node), proposer (for example your own proposals) or batch.",
      readOnly: true,
    },
  },
  {
    id: "review.decide",
    method: "POST",
    path: "/review/{id}/decide",
    summary: "Confirm, reject, or merge one review item. Id bulk confirms every item at or above min_confidence (FEAT-027), or confirms or rejects the listed ids whatever their confidence (FEAT-069).",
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
        min_confidence: { ...confidence, description: "When id is bulk and ids is absent: confirms items at or above this confidence." },
        ids: { type: "array", items: { type: "string", minLength: 1 }, description: "When id is bulk: the queue ids to confirm or reject, whatever their confidence. Kinds that need a decision of their own are skipped (FEAT-069)." },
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
        skipped: { type: "array", items: str, description: "Bulk with ids: ids that were not decided." },
        status: { type: "string", enum: ["queued"] },
        front_matter: FRONT_MATTER_WRITES,
      },
    },
    tool: {
      name: "resolve_review_item",
      description:
        `Decide one review item, or many in one transaction. confirm of an edge or node proposal applies its proposed values, confidence included. reject of a proposal keeps it as rejected, out of the queue and default reads; rejecting a new node also rejects the open edges of its batch that name it. confirm of a promotion checks working.promote and then promotes. confirm or merge of a merge proposal checks working.merge and then merges. reassign writes the domain on a note. ignore is not this tool. To decide a batch or a filtered set, send id bulk with decision confirm or reject and ids: the queue ids from list_review_items (a batch's items). New nodes are accepted before the edges that name them. The call follows your review.decide level: at propose it answers queued. ${USER_ASKS_DECIDE}`,
      readOnly: false,
    },
    actionClass: "review.decide",
    gatesItems: true,
  },
];
