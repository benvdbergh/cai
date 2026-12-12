// Model operations: read the model, propose a model change and apply it (FEAT-022).
import { VOCABULARY } from "../../model/load.ts";
import { list, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";

const FINDING: JsonSchema = { type: "object", required: ["severity", "file", "item", "rule", "message"] };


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
    migration: {
      ...object(
        {
          from_fingerprint: str,
          to_fingerprint: str,
          backup: str,
          added_tables: list(str),
          removed_tables: list(str),
          added_columns: list(str),
          removed_columns: list(str),
          added_pairs: list(str),
          removed_pairs: list(str),
          nodes: { type: "integer" },
          edges: { type: "integer" },
          chunks: { type: "integer" },
        },
        ["from_fingerprint", "to_fingerprint", "added_tables", "removed_tables", "added_columns", "removed_columns", "added_pairs", "removed_pairs", "nodes", "edges", "chunks"],
      ),
      type: ["object", "null"],
      description: "How caid migrated the live database to the applied model; null when its schema already matched.",
    },
  },
  ["status"],
);

const proposeBody: JsonSchema = object(
  {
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
  },
  [],
);

export const modelOperations: Operation[] = [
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
    summary: "Apply a stored model proposal. A person decides. The call writes the model, migrates the live database after a backup, and returns the typed schema plan. A migration that would lose data is refused and the model files stay as they were.",
    body: object({ id: { type: "string", minLength: 1, description: "The proposal id returned by POST /model/propose." } }, ["id"]),
    response: proposalResponse,
    actionClass: "model.change",
    agentHold: "A person applies a model change.",
  },
];
