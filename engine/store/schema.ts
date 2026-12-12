// Schema generation from a loaded model (FEAT-003; tables in blueprint/03-domain-data.md
// § Storage structure and § Columns). Pure: turns a model into DDL statements and a
// fingerprint, with no database access.
import { createHash } from "node:crypto";
import type { EntityType, ModelLoadResult } from "../model/load.ts";
import { EngineError } from "../errors.ts";

export const SCHEMA_VERSION = 2;
export const DEFAULT_DIMENSIONS = 768;

/** Engine tables and relations; a model type or relation may not use these names (case-insensitive). */
export const ENGINE_TABLES = ["Node", "Edge", "Chunk", "Note", "Source", "CaiSchema"] as const;
export const ENGINE_RELATIONS = ["DESCRIBES", "HAS_SOURCE"] as const;

export const INDEX = {
  nodeVector: "node_embedding",
  chunkVector: "chunk_embedding",
  nodeText: "node_text",
  chunkText: "chunk_text",
} as const;

export type ColumnType = "STRING" | "INT64" | "DOUBLE" | "BOOLEAN" | "DATE" | "TIMESTAMP" | "STRING[]" | "INT64[]" | "DOUBLE[]" | "BOOLEAN[]" | "DATE[]" | "TIMESTAMP[]";

export interface Column {
  name: string;
  type: ColumnType;
  /** True when the value is kept as JSON text because its schema has no scalar column type. */
  json?: boolean;
}

/** Common node columns (03 · Columns). `id` is the primary key. */
export const NODE_COLUMNS: Column[] = [
  { name: "id", type: "STRING" },
  { name: "kind", type: "STRING" },
  { name: "layer", type: "STRING" },
  { name: "type", type: "STRING" },
  { name: "type_label", type: "STRING" },
  { name: "domain", type: "STRING" },
  { name: "state", type: "STRING" },
  { name: "title", type: "STRING" },
  { name: "summary", type: "STRING" },
  { name: "aliases", type: "STRING[]" },
  { name: "confidence", type: "DOUBLE" },
  { name: "status", type: "STRING" },
  { name: "evidence", type: "STRING[]" },
  { name: "created_by", type: "STRING" },
  { name: "created_at", type: "TIMESTAMP" },
  { name: "last_modified", type: "TIMESTAMP" },
  { name: "last_seen", type: "TIMESTAMP" },
  { name: "use_count", type: "INT64" },
  { name: "priority", type: "DOUBLE" },
];

export const NOTE_COLUMNS: Column[] = [
  { name: "path", type: "STRING" },
  { name: "content_hash", type: "STRING" },
  { name: "note_kind", type: "STRING" },
  { name: "front_matter", type: "STRING", json: true },
];

export const SOURCE_COLUMNS: Column[] = [
  { name: "source_kind", type: "STRING" },
  { name: "locator", type: "STRING" },
  { name: "content_hash", type: "STRING" },
  { name: "last_synced", type: "TIMESTAMP" },
];

/** Common edge columns (03 · Columns). The endpoints are the relationship's own from and to. */
export const EDGE_COLUMNS: Column[] = [
  { name: "id", type: "STRING" },
  { name: "type", type: "STRING" },
  { name: "layer", type: "STRING" },
  { name: "state", type: "STRING" },
  { name: "confidence", type: "DOUBLE" },
  { name: "status", type: "STRING" },
  { name: "valid_from", type: "TIMESTAMP" },
  { name: "valid_to", type: "TIMESTAMP" },
  { name: "recorded_at", type: "TIMESTAMP" },
  { name: "evidence", type: "STRING[]" },
  { name: "created_by", type: "STRING" },
];

/** Extra columns of the engine relations (03 · Links and ownership). */
export const DESCRIBES_COLUMNS: Column[] = [{ name: "role", type: "STRING" }];
export const HAS_SOURCE_COLUMNS: Column[] = [{ name: "direction", type: "STRING" }];

export interface SchemaPlan {
  /** DDL in execution order: tables, then relationship tables, then indexes. */
  statements: string[];
  /** Property columns per entity type, in declaration order. */
  propertyColumns: Map<string, Column[]>;
  /** Allowed endpoint pairs per relationship table, including DESCRIBES and HAS_SOURCE. */
  pairs: Map<string, [string, string][]>;
  dimensions: number;
  /** Changes whenever the tables or columns would change. */
  fingerprint: string;
}

export class SchemaError extends EngineError<"bad-schema"> {
  readonly problems: string[];
  constructor(problems: string[]) {
    super("bad-schema", `The model cannot be turned into a database schema: ${problems.join(" ")}`);
    this.name = "SchemaError";
    this.problems = problems;
  }
}

/** Quote an identifier for Cypher. */
export function ident(name: string): string {
  return `\`${name.replaceAll("`", "``")}\``;
}

const SCALAR: Record<string, ColumnType> = { string: "STRING", integer: "INT64", number: "DOUBLE", boolean: "BOOLEAN" };

/** Map one property's JSON Schema to a column type (FEAT-003 behaviour 3). */
export function columnFor(name: string, schema: unknown): Column {
  const s = (typeof schema === "object" && schema !== null ? schema : {}) as Record<string, unknown>;
  const scalar = (t: Record<string, unknown>): ColumnType | undefined => {
    if (t.type === "string" && t.format === "date") return "DATE";
    if (t.type === "string" && t.format === "date-time") return "TIMESTAMP";
    return typeof t.type === "string" ? SCALAR[t.type] : undefined;
  };
  const direct = scalar(s);
  if (direct) return { name, type: direct };
  if (s.type === "array" && typeof s.items === "object" && s.items !== null) {
    const item = scalar(s.items as Record<string, unknown>);
    if (item) return { name, type: `${item}[]` as ColumnType };
  }
  return { name, type: "STRING", json: true };
}

/**
 * The declared properties of a type. `properties` may be a JSON Schema object
 * (`{ type: object, properties: {...} }`) or directly a map of property name to schema.
 */
export function declaredProperties(type: EntityType): [string, unknown][] {
  const p = type.properties;
  if (!p) return [];
  const inner = p.type === "object" && typeof p.properties === "object" && p.properties !== null ? (p.properties as Record<string, unknown>) : p;
  return Object.entries(inner);
}

function columnsDdl(columns: Column[], primaryKey?: string): string {
  return columns.map((c) => `${ident(c.name)} ${c.type}${c.name === primaryKey ? " PRIMARY KEY" : ""}`).join(", ");
}

/** Plan the schema for a valid model. Throws SchemaError on name clashes. */
export function planSchema(model: ModelLoadResult, dimensions = DEFAULT_DIMENSIONS): SchemaPlan {
  if (!Number.isInteger(dimensions) || dimensions < 1) throw new SchemaError([`embedding.dimensions must be a positive whole number, not ${dimensions}.`]);
  const problems: string[] = [];
  const engineTables = new Set(ENGINE_TABLES.map((n) => n.toLowerCase()));
  const engineRelations = new Set(ENGINE_RELATIONS.map((n) => n.toLowerCase()));
  const commonNames = new Set(NODE_COLUMNS.map((c) => c.name));
  const tableNames = new Map<string, string>();

  for (const t of model.types) {
    const key = t.name.toLowerCase();
    if (engineTables.has(key) || engineRelations.has(key)) problems.push(`Type "${t.name}" uses the name of an engine table or relation.`);
    tableNames.set(key, `type "${t.name}"`);
  }
  for (const r of model.relations) {
    const key = r.type.toLowerCase();
    if (engineTables.has(key) || engineRelations.has(key)) problems.push(`Relation "${r.type}" uses the name of an engine table or relation.`);
    else if (tableNames.has(key)) problems.push(`Relation "${r.type}" has the same table name as ${tableNames.get(key)}.`);
  }

  const propertyColumns = new Map<string, Column[]>();
  for (const t of model.types) {
    const cols: Column[] = [];
    for (const [name, schema] of declaredProperties(t)) {
      if (commonNames.has(name)) problems.push(`Type "${t.name}" declares property "${name}", which is a common node column.`);
      else cols.push(columnFor(name, schema));
    }
    propertyColumns.set(t.name, cols);
  }
  if (problems.length > 0) throw new SchemaError(problems);

  const statements: string[] = [];
  statements.push(`CREATE NODE TABLE CaiSchema(${columnsDdl([{ name: "key", type: "STRING" }, { name: "value", type: "STRING" }], "key")})`);
  for (const t of model.types) {
    statements.push(`CREATE NODE TABLE ${ident(t.name)}(${columnsDdl([...NODE_COLUMNS, ...propertyColumns.get(t.name)!], "id")})`);
  }
  statements.push(`CREATE NODE TABLE Note(${columnsDdl([...NODE_COLUMNS, ...NOTE_COLUMNS], "id")})`);
  statements.push(`CREATE NODE TABLE Source(${columnsDdl([...NODE_COLUMNS, ...SOURCE_COLUMNS], "id")})`);
  statements.push(
    `CREATE NODE TABLE Node(${columnsDdl(
      [...NODE_COLUMNS, { name: "props", type: "STRING" }, { name: "aliases_text", type: "STRING" }],
      "id",
    )}, embedding FLOAT[${dimensions}])`,
  );
  statements.push(
    `CREATE NODE TABLE Chunk(id STRING PRIMARY KEY, node_id STRING, heading_path STRING[], text_ref STRING, terms STRING, embedding FLOAT[${dimensions}], entity_ids STRING[], entity_types STRING[], domains STRING[])`,
  );

  const pairs = new Map<string, [string, string][]>();
  const relDdl = (name: string, ps: [string, string][], extra: Column[]) =>
    `CREATE REL TABLE ${ident(name)}(${ps.map(([f, t]) => `FROM ${ident(f)} TO ${ident(t)}`).join(", ")}, ${columnsDdl([...EDGE_COLUMNS, ...extra])})`;
  for (const r of model.relations) {
    const ps: [string, string][] = [];
    for (const f of r.from) for (const t of r.to) ps.push([f, t]);
    pairs.set(r.type, ps);
    statements.push(relDdl(r.type, ps, []));
  }
  if (model.types.length > 0) {
    const describes = model.types.map((t): [string, string] => ["Note", t.name]);
    const hasSource = model.types.map((t): [string, string] => [t.name, "Source"]);
    pairs.set("DESCRIBES", describes);
    pairs.set("HAS_SOURCE", hasSource);
    statements.push(relDdl("DESCRIBES", describes, DESCRIBES_COLUMNS));
    statements.push(relDdl("HAS_SOURCE", hasSource, HAS_SOURCE_COLUMNS));
  }
  statements.push(`CREATE REL TABLE Edge(FROM Node TO Node, ${columnsDdl([...EDGE_COLUMNS, { name: "props", type: "STRING" }])})`);
  statements.push(`CALL CREATE_VECTOR_INDEX('Node', '${INDEX.nodeVector}', 'embedding')`);
  statements.push(`CALL CREATE_VECTOR_INDEX('Chunk', '${INDEX.chunkVector}', 'embedding')`);
  statements.push(`CALL CREATE_FTS_INDEX('Node', '${INDEX.nodeText}', ['title', 'summary', 'aliases_text'])`);
  statements.push(`CALL CREATE_FTS_INDEX('Chunk', '${INDEX.chunkText}', ['terms'])`);

  // A JSON property has the same DDL as a plain string, so the hash names it apart. Engine JSON
  // columns are fixed by SCHEMA_VERSION, and a model without JSON properties keeps its old hash.
  const json = model.types.flatMap((t) => propertyColumns.get(t.name)!.filter((c) => c.json).map((c) => `${t.name}.${c.name}`));
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ version: SCHEMA_VERSION, dimensions, statements, ...(json.length > 0 ? { json } : {}) }))
    .digest("hex");
  return { statements, propertyColumns, pairs, dimensions, fingerprint };
}
