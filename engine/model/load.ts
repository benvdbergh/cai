// Model loader and validation (FEAT-002; rules in blueprint/03-domain-data.md).
// Reads a workspace's model files, checks the rules that the model files alone
// can show, and returns the loaded model with a sorted list of findings.
// The engine holds no company or type names of its own (00 · Boundaries).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LineCounter, parseDocument } from "yaml";
import domainsSchema from "../../schema/model/domains.schema.json" with { type: "json" };
import relationsSchema from "../../schema/model/relations.schema.json" with { type: "json" };
import typesSchema from "../../schema/model/types.schema.json" with { type: "json" };
import { engineAsset } from "../assets.ts";
import { normalizeRoot } from "../paths.ts";

export type Severity = "error" | "warning";
export type ModelFile = "domains.yaml" | "types.yaml" | "relations.yaml" | "expectations.yaml";

export interface Finding {
  severity: Severity;
  file: ModelFile;
  /** The domain id, type name or relation type the finding concerns; empty for a whole file. */
  item: string;
  rule: string;
  message: string;
  line?: number;
}

export interface Domain {
  id: string;
  title?: string;
  description?: string;
  root: string;
  hierarchy_relation?: string;
  method?: string;
  overlay?: string;
}

export interface EntityType {
  name: string;
  prefix: string;
  domain: string;
  /** The declared label, or the type name when none is declared. */
  label: string;
  label_by?: Record<string, unknown>;
  description?: string;
  properties?: Record<string, unknown>;
  template?: string;
  placement?: string;
}

export type Cardinality = "one" | "many";

export interface Relation {
  type: string;
  from: string[];
  to: string[];
  cardinality: Cardinality;
  vocabulary?: VocabularyTerm;
  inverse?: boolean;
}

export interface ModelLoadResult {
  /** True when there are no error findings. */
  valid: boolean;
  domains: Domain[];
  types: EntityType[];
  relations: Relation[];
  /** Relation types without a vocabulary term (03 · Relation vocabulary). */
  unmapped: string[];
  findings: Finding[];
}

/** Reserved engine ID prefixes (03 · IDs). */
export const RESERVED_PREFIXES = ["NOTE", "SRC", "MEM", "EDG"] as const;

/** The standard relation vocabulary (03 · Relations and the relation vocabulary). */
export const VOCABULARY = [
  "composition",
  "aggregation",
  "assignment",
  "realization",
  "serving",
  "access",
  "flow",
  "triggering",
  "influence",
  "specialization",
  "association",
] as const;
export type VocabularyTerm = (typeof VOCABULARY)[number];

interface ItemsSchema {
  items: { properties: Record<string, unknown> };
}

function knownKeys(schema: ItemsSchema): Set<string> {
  return new Set(Object.keys(schema.items.properties));
}

const KEYS = {
  "domains.yaml": knownKeys(domainsSchema),
  "types.yaml": knownKeys(typesSchema),
  "relations.yaml": knownKeys(relationsSchema),
} as const;

interface Entry {
  value: Record<string, unknown>;
  line?: number;
}

interface ReadFile {
  entries: Entry[];
  ok: boolean;
}

class Collector {
  readonly findings: Finding[] = [];
  error(file: ModelFile, item: string, rule: string, message: string, line?: number): void {
    this.findings.push({ severity: "error", file, item, rule, message, ...(line === undefined ? {} : { line }) });
  }
  warning(file: ModelFile, item: string, rule: string, message: string, line?: number): void {
    this.findings.push({ severity: "warning", file, item, rule, message, ...(line === undefined ? {} : { line }) });
  }
}

function readModelFile(modelDir: string, file: ModelFile, out: Collector): ReadFile {
  const path = join(modelDir, file);
  if (!existsSync(path)) return { entries: [], ok: true };
  const lineCounter = new LineCounter();
  const doc = parseDocument(readFileSync(path, "utf8"), { lineCounter, prettyErrors: false });
  if (doc.errors.length > 0) {
    for (const err of doc.errors) {
      const line = lineCounter.linePos(err.pos[0]).line;
      out.error(file, "", "file.yaml-syntax", `YAML syntax error: ${err.message.split("\n")[0]}`, line);
    }
    return { entries: [], ok: false };
  }
  const data: unknown = doc.toJS();
  if (data === null || data === undefined) return { entries: [], ok: true };
  if (!Array.isArray(data)) {
    out.error(file, "", "file.not-a-list", "The file must hold a list of entries.");
    return { entries: [], ok: false };
  }
  const items = (doc.contents as { items?: { range?: [number, number, number] }[] } | null)?.items ?? [];
  const entries: Entry[] = [];
  data.forEach((value: unknown, i: number) => {
    const start = items[i]?.range?.[0];
    const line = start === undefined ? undefined : lineCounter.linePos(start).line;
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      out.error(file, `#${i + 1}`, "entry.not-an-object", `Entry ${i + 1} must be a mapping of keys to values.`, line);
      return;
    }
    entries.push({ value: value as Record<string, unknown>, ...(line === undefined ? {} : { line }) });
  });
  return { entries, ok: true };
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v.trim() : undefined);
const strList = (v: unknown): string[] | undefined =>
  Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string") ? (v as string[]) : typeof v === "string" ? [v] : undefined;

function checkUnknownKeys(file: keyof typeof KEYS, item: string, entry: Entry, out: Collector): void {
  for (const key of Object.keys(entry.value)) {
    if (!KEYS[file].has(key)) out.warning(file, item, "entry.unknown-key", `Unknown key "${key}".`, entry.line);
  }
}

export { normalizeRoot } from "../paths.ts";

/** Engine node kinds a catalog relation may name as an end beside entity types (FEAT-071). */
export const NOTE_SOURCE_ENDS: ReadonlySet<string> = new Set(["Note", "Source"]);

function loadDomains(read: ReadFile, out: Collector): Domain[] {
  const domains: Domain[] = [];
  const seen = new Set<string>();
  read.entries.forEach((entry, i) => {
    const v = entry.value;
    const id = str(v.id);
    const item = id ?? `#${i + 1}`;
    checkUnknownKeys("domains.yaml", item, entry, out);
    if (!id) {
      out.error("domains.yaml", item, "domain.id-missing", "A domain needs an id.", entry.line);
      return;
    }
    if (seen.has(id)) {
      out.error("domains.yaml", id, "domain.id-duplicate", `Domain id "${id}" is declared more than once.`, entry.line);
      return;
    }
    seen.add(id);
    const root = str(v.root);
    if (!root) {
      out.error("domains.yaml", id, "domain.root-missing", `Domain "${id}" needs a folder root.`, entry.line);
      return;
    }
    const domain: Domain = { id, root: normalizeRoot(root) };
    for (const key of ["title", "description", "hierarchy_relation", "method", "overlay"] as const) {
      const s = str(v[key]);
      if (s) domain[key] = s;
    }
    domains.push(domain);
  });

  for (let a = 0; a < domains.length; a++) {
    for (let b = a + 1; b < domains.length; b++) {
      const da = domains[a]!;
      const db = domains[b]!;
      const ra = da.root;
      const rb = db.root;
      const overlap = ra === rb ? "equal" : rb.startsWith(`${ra}/`) || ra.startsWith(`${rb}/`) ? "nested" : undefined;
      if (overlap) {
        const [first, second] = [da.id, db.id].sort();
        out.error(
          "domains.yaml",
          first!,
          "domain.root-overlap",
          `Domains "${first}" and "${second}" have ${overlap} roots ("${ra}", "${rb}"); roots never nest or overlap.`,
        );
      }
    }
  }
  return domains;
}

function loadTypes(read: ReadFile, domainIds: Set<string>, domainsOk: boolean, out: Collector): EntityType[] {
  const types: EntityType[] = [];
  const names = new Set<string>();
  const prefixes = new Map<string, string>();
  read.entries.forEach((entry, i) => {
    const v = entry.value;
    const name = str(v.name);
    const item = name ?? `#${i + 1}`;
    checkUnknownKeys("types.yaml", item, entry, out);
    if (!name) {
      out.error("types.yaml", item, "type.name-missing", "A type needs a name.", entry.line);
      return;
    }
    if (names.has(name)) {
      out.error("types.yaml", name, "type.name-duplicate", `Type "${name}" is declared more than once.`, entry.line);
      return;
    }
    names.add(name);

    const domain = str(v.domain);
    if (!domain) {
      out.error("types.yaml", name, "type.domain-missing", `Type "${name}" declares no domain; every type declares exactly one.`, entry.line);
    } else if (domainsOk && !domainIds.has(domain)) {
      out.error("types.yaml", name, "type.domain-unknown", `Type "${name}" declares domain "${domain}", which domains.yaml does not list.`, entry.line);
    }

    const prefix = str(v.prefix);
    if (!prefix) {
      out.error("types.yaml", name, "type.prefix-missing", `Type "${name}" needs an ID prefix.`, entry.line);
    } else if ((RESERVED_PREFIXES as readonly string[]).includes(prefix.toUpperCase())) {
      out.error("types.yaml", name, "type.prefix-reserved", `Type "${name}" uses prefix "${prefix}", which is reserved by the engine.`, entry.line);
    } else if (prefixes.has(prefix)) {
      out.error("types.yaml", name, "type.prefix-duplicate", `Type "${name}" uses prefix "${prefix}", already used by type "${prefixes.get(prefix)}".`, entry.line);
    } else {
      prefixes.set(prefix, name);
    }

    let label = str(v.label);
    if (!label) {
      out.warning("types.yaml", name, "type.label-missing", `Type "${name}" declares no label; its name is used instead.`, entry.line);
      label = name;
    }

    const type: EntityType = { name, prefix: prefix ?? "", domain: domain ?? "", label };
    for (const key of ["description", "template", "placement"] as const) {
      const s = str(v[key]);
      if (s) type[key] = s;
    }
    for (const key of ["label_by", "properties"] as const) {
      const o = v[key];
      if (typeof o === "object" && o !== null && !Array.isArray(o)) type[key] = o as Record<string, unknown>;
    }
    types.push(type);
  });
  return types;
}

function loadRelations(read: ReadFile, typeNames: Set<string>, typesOk: boolean, out: Collector): { relations: Relation[]; unmapped: string[] } {
  const relations: Relation[] = [];
  const unmapped: string[] = [];
  const seen = new Set<string>();
  read.entries.forEach((entry, i) => {
    const v = entry.value;
    const type = str(v.type);
    const item = type ?? `#${i + 1}`;
    checkUnknownKeys("relations.yaml", item, entry, out);
    if (!type) {
      out.error("relations.yaml", item, "relation.type-missing", "A relation needs a type name.", entry.line);
      return;
    }
    if (seen.has(type)) {
      out.error("relations.yaml", type, "relation.type-duplicate", `Relation "${type}" is declared more than once.`, entry.line);
      return;
    }
    seen.add(type);

    const ends: Record<"from" | "to", string[]> = { from: [], to: [] };
    for (const end of ["from", "to"] as const) {
      const list = strList(v[end]);
      if (!list) {
        out.error("relations.yaml", type, `relation.${end}-missing`, `Relation "${type}" needs a "${end}" list of types.`, entry.line);
        continue;
      }
      ends[end] = list;
      if (!typesOk) continue;
      for (const t of list) {
        if (!typeNames.has(t) && !NOTE_SOURCE_ENDS.has(t)) {
          out.error("relations.yaml", type, "relation.type-unknown", `Relation "${type}" names type "${t}" in "${end}", which types.yaml does not list.`, entry.line);
        }
      }
    }

    const cardinality = v.cardinality;
    if (cardinality !== "one" && cardinality !== "many") {
      out.error("relations.yaml", type, "relation.cardinality", `Relation "${type}" has cardinality ${JSON.stringify(cardinality ?? null)}; it must be "one" or "many".`, entry.line);
    }

    const relation: Relation = { type, from: ends.from, to: ends.to, cardinality: cardinality === "one" ? "one" : "many" };
    const vocabulary = v.vocabulary;
    if (vocabulary === undefined || vocabulary === null) {
      unmapped.push(type);
      out.warning("relations.yaml", type, "relation.unmapped", `Relation "${type}" has no vocabulary term and is listed as unmapped.`, entry.line);
    } else if (typeof vocabulary !== "string" || !(VOCABULARY as readonly string[]).includes(vocabulary)) {
      out.error("relations.yaml", type, "relation.vocabulary-unknown", `Relation "${type}" uses vocabulary term ${JSON.stringify(vocabulary)}, which is not a standard term.`, entry.line);
    } else {
      relation.vocabulary = vocabulary as VocabularyTerm;
    }
    if (typeof v.inverse === "boolean") relation.inverse = v.inverse;
    relations.push(relation);
  });
  return { relations, unmapped };
}

function checkDomainReferences(workspaceDir: string, domains: Domain[], types: EntityType[], relations: Relation[], relationsOk: boolean, out: Collector): void {
  const typeDomain = new Map(types.map((t) => [t.name, t.domain]));
  const relationByType = new Map(relations.map((r) => [r.type, r]));
  for (const d of domains) {
    if (d.hierarchy_relation && relationsOk) {
      const rel = relationByType.get(d.hierarchy_relation);
      if (!rel) {
        out.error("domains.yaml", d.id, "domain.hierarchy-unknown", `Domain "${d.id}" names hierarchy relation "${d.hierarchy_relation}", which relations.yaml does not list.`);
      } else {
        const outside = [...new Set([...rel.from, ...rel.to])].filter((t) => typeDomain.get(t) !== d.id).sort();
        if (outside.length > 0) {
          out.error(
            "domains.yaml",
            d.id,
            "domain.hierarchy-outside",
            `Hierarchy relation "${rel.type}" of domain "${d.id}" allows types outside that domain: ${outside.join(", ")}.`,
          );
        }
      }
    }
    if (d.overlay && !existsSync(join(workspaceDir, d.overlay))) {
      out.warning("domains.yaml", d.id, "domain.overlay-missing", `Domain "${d.id}" names overlay "${d.overlay}", which does not exist.`);
    }
    if (d.method && !existsSync(engineAsset(`methods/domains/${d.method}.md`))) {
      out.warning("domains.yaml", d.id, "domain.method-missing", `Domain "${d.id}" names method "${d.method}", which methods/domains/ does not have.`);
    }
  }
}

const FILE_ORDER: ModelFile[] = ["domains.yaml", "types.yaml", "relations.yaml", "expectations.yaml"];

function compareFindings(a: Finding, b: Finding): number {
  return (
    FILE_ORDER.indexOf(a.file) - FILE_ORDER.indexOf(b.file) ||
    (a.item < b.item ? -1 : a.item > b.item ? 1 : 0) ||
    (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0) ||
    (a.line ?? 0) - (b.line ?? 0) ||
    (a.message < b.message ? -1 : a.message > b.message ? 1 : 0)
  );
}

/** Load and validate the model of the workspace in `workspaceDir` (its `model/` folder). */
export function loadModel(workspaceDir: string): ModelLoadResult {
  const out = new Collector();
  const modelDir = join(workspaceDir, "model");
  const domainsFile = readModelFile(modelDir, "domains.yaml", out);
  const typesFile = readModelFile(modelDir, "types.yaml", out);
  const relationsFile = readModelFile(modelDir, "relations.yaml", out);
  readModelFile(modelDir, "expectations.yaml", out); // only checked for parsing (FEAT-002 scope)

  const domains = loadDomains(domainsFile, out);
  const types = loadTypes(typesFile, new Set(domains.map((d) => d.id)), domainsFile.ok, out);
  const { relations, unmapped } = loadRelations(relationsFile, new Set(types.map((t) => t.name)), typesFile.ok, out);
  checkDomainReferences(workspaceDir, domains, types, relations, relationsFile.ok && typesFile.ok, out);

  const findings = out.findings.sort(compareFindings);
  return { valid: !findings.some((f) => f.severity === "error"), domains, types, relations, unmapped, findings };
}
