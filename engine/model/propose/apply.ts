// Apply a stored model proposal (FEAT-022). A person writes the model files and receives the
// typed schema plan. This module does not open the graph database.
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import { planSchema, SchemaError } from "../../store/schema.ts";
import { loadModel } from "../load.ts";
import { type ModelProposal, ProposalError, type ProposedDomain, type ProposedExpectation, type ProposedRelation, type ProposedType, readModelVersion } from "./propose.ts";

export interface SchemaPlanBody {
  fingerprint: string;
  statements: string[];
}

export interface ApplyResult {
  id: string;
  status: "applied" | "held";
  version?: number;
  affected_nodes?: ModelProposal["affected_nodes"];
  schema?: SchemaPlanBody;
}

function domainDoc(domain: ProposedDomain): Record<string, unknown> {
  return {
    id: domain.id,
    title: domain.title,
    ...(domain.description ? { description: domain.description } : {}),
    root: domain.root,
    ...(domain.hierarchy_relation ? { hierarchy_relation: domain.hierarchy_relation } : {}),
    ...(domain.method ? { method: domain.method } : {}),
    ...(domain.overlay ? { overlay: domain.overlay } : {}),
  };
}

function typeDoc(type: ProposedType): Record<string, unknown> {
  return {
    name: type.name,
    prefix: type.prefix,
    domain: type.domain,
    label: type.label,
    ...(type.label_by ? { label_by: type.label_by } : {}),
    ...(type.description ? { description: type.description } : {}),
    ...(type.properties ? { properties: type.properties } : {}),
    ...(type.template ? { template: type.template } : {}),
    ...(type.placement ? { placement: type.placement } : {}),
  };
}

function relationDoc(relation: ProposedRelation): Record<string, unknown> {
  return {
    type: relation.type,
    from: relation.from,
    to: relation.to,
    cardinality: relation.cardinality,
    ...(relation.vocabulary ? { vocabulary: relation.vocabulary } : {}),
    ...(relation.inverse !== undefined ? { inverse: relation.inverse } : {}),
  };
}

function expectationDoc(item: ProposedExpectation): Record<string, unknown> {
  return { id: item.id, for: item.for, path: item.path, to: item.to, min: item.min };
}

function readExpectations(modelDir: string): Record<string, unknown>[] {
  const file = join(modelDir, "expectations.yaml");
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return [];
  }
  let data: unknown;
  try {
    data = parse(text);
  } catch (e) {
    throw new ProposalError("conflict", `expectations.yaml cannot be parsed: ${(e as Error).message.split("\n")[0]}`);
  }
  if (data == null) return [];
  if (!Array.isArray(data)) throw new ProposalError("conflict", "expectations.yaml must hold a list of entries.");
  return data.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null && !Array.isArray(item));
}

/** The typed schema plan for a loaded model (fingerprint and statements). */
export function migrateTypedSchema(workspaceDir: string): SchemaPlanBody {
  const model = loadModel(workspaceDir);
  if (!model.valid) {
    const message = model.findings.find((finding) => finding.severity === "error")?.message ?? "The model is invalid.";
    throw new ProposalError("conflict", message);
  }
  try {
    const plan = planSchema(model);
    return { fingerprint: plan.fingerprint, statements: plan.statements };
  } catch (e) {
    if (e instanceof SchemaError) throw new ProposalError("conflict", e.message);
    throw e;
  }
}

/**
 * Write the proposal into `model/` and return the typed schema plan.
 * A proposal that lists affected nodes is not written.
 */
export function applyProposal(workspaceDir: string, proposal: ModelProposal): ApplyResult {
  if (proposal.affected_nodes.length > 0) {
    return { id: proposal.id, status: "held", affected_nodes: proposal.affected_nodes };
  }
  const modelDir = join(workspaceDir, "model");
  const kept = readExpectations(modelDir);
  const ids = new Set(proposal.expectations.map((item) => item.id));
  const expectations = [...kept.filter((item) => typeof item.id !== "string" || !ids.has(item.id)), ...proposal.expectations.map(expectationDoc)];
  const files: Record<string, string> = {
    "domains.yaml": stringify(proposal.domains.map(domainDoc)),
    "types.yaml": stringify(proposal.types.map(typeDoc)),
    "relations.yaml": stringify(proposal.relations.map(relationDoc)),
    "expectations.yaml": stringify(expectations),
  };
  const scratch = mkdtempSync(join(tmpdir(), "cai-propose-"));
  try {
    const scratchModel = join(scratch, "model");
    mkdirSync(scratchModel, { recursive: true });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(scratchModel, name), text);
    migrateTypedSchema(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  mkdirSync(modelDir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(modelDir, name), text);
  const version = readModelVersion(workspaceDir) + 1;
  writeFileSync(join(modelDir, "version.yaml"), stringify({ version }));
  return { id: proposal.id, status: "applied", version, schema: migrateTypedSchema(workspaceDir) };
}
