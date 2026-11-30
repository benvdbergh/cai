// Operation entries for model proposal (FEAT-022). The integrator adds these to OPERATIONS
// and wires the handlers. This file does not change the registry.
import { VOCABULARY } from "../model/load.ts";
import type { JsonSchema } from "./schema.ts";
import type { Operation } from "./operations.ts";

const str: JsonSchema = { type: "string" };
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });
const object = (properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const vocabulary: JsonSchema = { type: "string", enum: VOCABULARY };
const domain: JsonSchema = object(
  {
    action: { type: "string", enum: ["add", "keep"] },
    id: str,
    title: str,
    root: str,
    description: str,
    hierarchy_relation: str,
    method: str,
    overlay: str,
  },
  ["action", "id", "title", "root"],
);
const entityType: JsonSchema = object(
  {
    action: { type: "string", enum: ["add", "keep"] },
    name: str,
    prefix: str,
    domain: str,
    label: str,
    label_by: { type: "object" },
    description: str,
    properties: { type: "object" },
    template: str,
    placement: str,
  },
  ["action", "name", "prefix", "domain", "label"],
);
const relation: JsonSchema = object(
  {
    action: { type: "string", enum: ["add", "keep"] },
    type: str,
    from: list(str),
    to: list(str),
    cardinality: { type: "string", enum: ["one", "many"] },
    vocabulary,
    inverse: { type: "boolean" },
    hierarchy: { type: "boolean" },
    hierarchy_domain: str,
    cross_domain: { type: "boolean" },
  },
  ["action", "type", "from", "to", "cardinality", "hierarchy", "cross_domain"],
);
const expectation: JsonSchema = object({ id: str, for: str, path: list(str), to: str, min: { type: "integer" } }, ["id", "for", "path", "to", "min"]);
const affected: JsonSchema = object(
  { change: { type: "string", enum: ["remove", "retype"] }, type: str, nodes: list(str) },
  ["change", "type", "nodes"],
);
const held: JsonSchema = object({ change: { type: "string", enum: ["remove", "retype"] }, type: str, name: str, domain: str }, ["change", "type"]);

const proposalResponse: JsonSchema = object(
  {
    id: str,
    status: { type: "string", enum: ["proposed", "applied", "held", "queued"] },
    version: { type: "integer" },
    order: { type: "array", items: { type: "string", enum: ["domains", "types", "relations", "expectations"] } },
    affected_nodes: list(affected),
    held_changes: list(held),
    domains: list(domain),
    types: list(entityType),
    relations: list(relation),
    expectations: list(expectation),
    decision: object({ class: str, level: str, reason: str }, ["class", "level", "reason"]),
    schema: object({ fingerprint: str, statements: list(str) }, ["fingerprint", "statements"]),
  },
  ["status"],
);

const proposeBody: JsonSchema = object({
  remove_types: list({ type: "string", minLength: 1 }),
  retype: list(object({ type: { type: "string", minLength: 1 }, name: str, domain: str }, ["type"])),
  relation: object(
    {
      type: { type: "string", minLength: 1 },
      from: list({ type: "string", minLength: 1 }),
      to: list({ type: "string", minLength: 1 }),
      cardinality: { type: "string", enum: ["one", "many"] },
      vocabulary,
      inverse: { type: "boolean" },
    },
    ["type", "from", "to", "cardinality", "vocabulary"],
  ),
});

/** Registry entries for `POST /model/propose` and `POST /model/apply`. */
export const feat022Operations: Operation[] = [
  {
    id: "model.propose",
    method: "POST",
    path: "/model/propose",
    summary: "Propose a model from existing notes. The call does not write the model files.",
    body: proposeBody,
    response: proposalResponse,
    tool: {
      name: "propose_model_change",
      description: "Propose a model from the notes already in the workspace. The answer lists domains, then types, then relations, then expectations. The call does not write the model files and does not apply the proposal.",
      readOnly: false,
      destructive: false,
    },
    actionClass: "proposals.queue",
  },
  {
    id: "model.apply",
    method: "POST",
    path: "/model/apply",
    summary: "Apply a stored model proposal. A person decides. The call then writes the model and returns the typed schema plan.",
    body: object({ id: { type: "string", minLength: 1, description: "The proposal id returned by POST /model/propose." } }, ["id"]),
    response: proposalResponse,
    actionClass: "model.change",
    agentHold: "A person applies a model change.",
  },
];
