// Schema migration of a live graph database (04 · Schema follows the model). The engine builds a
// new database from the new model's schema, copies every row across, and swaps it in. It never
// deletes data: a table, a relation's endpoint pair or a column that still holds data and has no
// place in the new schema stops the migration. A backup of the old database is taken first.
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import lbug from "@ladybugdb/core";
import { exportGraph } from "./backup.ts";
import { closeAll, loadExtensions, type OpenOptions, runRaw } from "./ladybug.ts";
import { ident, type SchemaPlan } from "./schema.ts";
import { StoreError } from "./types.ts";

type Row = Record<string, unknown>;
type Run = (cypher: string) => Promise<Row[]>;

/** What a migration changed (FEAT-022 · live database). Names are `Table.column` or `REL (From to To)`. */
export interface MigrationReport {
  from_fingerprint: string;
  to_fingerprint: string;
  /** The backup of the database as it was before the migration. */
  backup?: string;
  added_tables: string[];
  /** Tables that had no rows. */
  removed_tables: string[];
  added_columns: string[];
  /** Columns that had no values in a typed table; a typed property's value stays in the generic `props`. */
  removed_columns: string[];
  added_pairs: string[];
  removed_pairs: string[];
  /** Rows copied into the new database. */
  nodes: number;
  edges: number;
  chunks: number;
}

export interface MigrateOptions extends OpenOptions {
  /** A new folder for the backup taken before the migration. No backup when omitted. */
  backupDir?: string;
}

interface Table {
  name: string;
  kind: "node" | "rel";
  columns: Map<string, string>;
  /** Endpoint pairs of a relationship table, as `from\u0000to`. */
  pairs: Set<string>;
}

const quote = (p: string) => `'${p.replaceAll("\\", "/").replaceAll("'", "\\'")}'`;
const num = (v: unknown) => (typeof v === "bigint" ? Number(v) : Number(v ?? 0));
const pairName = (table: string, pair: string) => {
  const [from, to] = pair.split("\u0000");
  return `${table} (${from} to ${to})`;
};
const nodeMatch = (t: string) => `MATCH (n:${ident(t)})`;
const relMatch = (r: string, pair: string) => {
  const [from, to] = pair.split("\u0000");
  return `MATCH (a:${ident(from!)})-[n:${ident(r)}]->(b:${ident(to!)})`;
};
const isIndex = (s: string) => s.startsWith("CALL CREATE_");

async function count(run: Run, match: string, where = ""): Promise<number> {
  return num((await run(`${match}${where} RETURN count(*) AS n`))[0]?.n);
}

/** Tables, their columns and, for relationship tables, their endpoint pairs. */
export async function readSchema(run: Run): Promise<Map<string, Table>> {
  const out = new Map<string, Table>();
  for (const t of await run("CALL show_tables() RETURN name, type")) {
    const name = t.name as string;
    const kind = t.type === "REL" ? "rel" : t.type === "NODE" ? "node" : undefined;
    if (!kind) continue;
    const columns = new Map((await run(`CALL table_info(${quote(name)}) RETURN *`)).map((c) => [c.name as string, c.type as string]));
    const pairs = new Set<string>();
    if (kind === "rel") {
      for (const p of await run(`CALL show_connection(${quote(name)}) RETURN *`)) pairs.add(`${p["source table name"]}\u0000${p["destination table name"]}`);
    }
    out.set(name, { name, kind, columns, pairs });
  }
  return out;
}

/**
 * Build the schema in `statements` on the empty database behind `to` and copy every row of the
 * database behind `from` into it, through Parquet files in `scratch`. Throws
 * StoreError("migration-refused") naming each table, pair or column whose data would be lost.
 */
export async function copyIntoSchema(
  from: Run,
  to: Run,
  plan: Pick<SchemaPlan, "statements" | "fingerprint" | "propertyColumns">,
  scratch: string,
  /** `Table.column` of the old database's JSON properties; undefined when the database does not say. */
  jsonBefore?: Set<string>,
): Promise<Omit<MigrationReport, "from_fingerprint" | "backup">> {
  const { statements, fingerprint } = plan;
  const jsonAfter = jsonColumns(plan);
  for (const s of statements.filter((x) => !isIndex(x))) await to(s);
  const before = await readSchema(from);
  const after = await readSchema(to);
  const report: Omit<MigrationReport, "from_fingerprint" | "backup"> = {
    to_fingerprint: fingerprint,
    added_tables: [],
    removed_tables: [],
    added_columns: [],
    removed_columns: [],
    added_pairs: [],
    removed_pairs: [],
    nodes: 0,
    edges: 0,
    chunks: 0,
  };
  const problems: string[] = [];

  for (const name of after.keys()) if (!before.has(name)) report.added_tables.push(name);
  for (const [name, old] of before) {
    const now = after.get(name);
    if (!now || now.kind !== old.kind) {
      // Working nodes and edges live in the generic tables only, under the type's or relation's name.
      const rows =
        old.kind === "node"
          ? (await count(from, nodeMatch(name))) + (await count(from, "MATCH (n:Node)", ` WHERE n.kind = 'entity' AND n.type = ${quote(name)}`))
          : (await count(from, `MATCH ()-[n:${ident(name)}]->()`)) + (await count(from, "MATCH ()-[n:Edge]->()", ` WHERE n.type = ${quote(name)}`));
      if (rows > 0) problems.push(`${old.kind === "node" ? "Type" : "Relation"} ${name} still holds ${rows} ${old.kind === "node" ? "nodes" : "edges"}; retire them before removing it.`);
      else report.removed_tables.push(name);
      continue;
    }
    if (old.kind === "rel") {
      for (const pair of now.pairs) if (!old.pairs.has(pair)) report.added_pairs.push(pairName(name, pair));
      for (const pair of old.pairs) {
        if (now.pairs.has(pair)) continue;
        const rows = await count(from, relMatch(name, pair));
        if (rows > 0) problems.push(`${pairName(name, pair)} still holds ${rows} edges; retire them before removing that endpoint pair.`);
        else report.removed_pairs.push(pairName(name, pair));
      }
    }
    const matches = old.kind === "node" ? [nodeMatch(name)] : [...old.pairs].filter((p) => now.pairs.has(p)).map((p) => relMatch(name, p));
    const valuesIn = async (column: string) => {
      let n = 0;
      for (const m of matches) n += await count(from, m, ` WHERE n.${ident(column)} IS NOT NULL`);
      return n;
    };
    for (const column of now.columns.keys()) if (!old.columns.has(column)) report.added_columns.push(`${name}.${column}`);
    for (const [column, type] of old.columns) {
      const next = now.columns.get(column);
      // JSON text and plain text share the STRING column type, so the model says which a value is.
      const key = `${name}.${column}`;
      if (next === type && jsonBefore && jsonBefore.has(key) !== jsonAfter.has(key)) {
        const values = await valuesIn(column);
        if (values > 0) problems.push(`${key} holds ${values} values as ${jsonBefore.has(key) ? "JSON" : "plain text"}; the new model reads it as ${jsonAfter.has(key) ? "JSON" : "plain text"}. Clear them before changing its type.`);
        continue;
      }
      if (next === type) continue;
      const values = await valuesIn(column);
      if (values > 0) {
        problems.push(
          next === undefined
            ? `${name}.${column} still holds ${values} values; clear them before removing the property.`
            : `${name}.${column} holds ${values} values of type ${type}; the new model makes it ${next}. Clear them before changing its type.`,
        );
      } else if (next === undefined) report.removed_columns.push(`${name}.${column}`);
      else report.added_columns.push(`${name}.${column}`);
    }
  }
  if (problems.length > 0) throw new StoreError("migration-refused", `The database was not migrated. ${problems.join(" ")}`);

  // Copy the rows: a column the old table has with the same type keeps its value, any other is empty.
  mkdirSync(scratch, { recursive: true });
  let file = 0;
  const select = (old: Table, now: Table) =>
    [...now.columns].map(([column, type], i) => `${old.columns.get(column) === type ? `n.${ident(column)}` : `CAST(NULL AS ${type})`} AS c${i}`);
  const checks: [string, string, number][] = [];
  for (const [name, now] of after) {
    const old = before.get(name);
    if (!old || now.kind !== "node") continue;
    const rows = await count(from, nodeMatch(name));
    if (rows > 0) {
      const path = join(scratch, `t${String(file++).padStart(3, "0")}.parquet`);
      await from(`COPY (${nodeMatch(name)} RETURN ${select(old, now).join(", ")}) TO ${quote(path)}`);
      await to(`COPY ${ident(name)} FROM ${quote(path)}`);
    }
    checks.push([name, nodeMatch(name), rows]);
    if (name === "Node") report.nodes = rows;
    if (name === "Chunk") report.chunks = rows;
  }
  for (const [name, now] of after) {
    const old = before.get(name);
    if (!old || now.kind !== "rel") continue;
    for (const pair of now.pairs) {
      if (!old.pairs.has(pair)) continue;
      const m = relMatch(name, pair);
      const rows = await count(from, m);
      if (rows > 0) {
        const [f, t] = pair.split("\u0000") as [string, string];
        const keys = `a.${ident(await primaryKey(from, f))} AS src, b.${ident(await primaryKey(from, t))} AS dst`;
        const path = join(scratch, `t${String(file++).padStart(3, "0")}.parquet`);
        await from(`COPY (${m} RETURN ${[keys, ...select(old, now)].join(", ")}) TO ${quote(path)}`);
        await to(`COPY ${ident(name)} FROM ${quote(path)} (from=${quote(f)}, to=${quote(t)})`);
      }
      checks.push([pairName(name, pair), m, rows]);
      if (name === "Edge") report.edges += rows;
    }
  }
  await to(`MERGE (s:CaiSchema {key: 'fingerprint'}) SET s.value = ${quote(fingerprint)}`);
  await to(`MERGE (s:CaiSchema {key: '${JSON_KEY}'}) SET s.value = ${quote(JSON.stringify([...jsonAfter].sort()))}`);
  for (const s of statements.filter(isIndex)) await to(s);
  for (const [where, m, rows] of checks) {
    const n = await count(to, m);
    if (n !== rows) throw new StoreError("migration-refused", `The database was not migrated: copying ${where} gave ${n} rows; the database holds ${rows}.`);
  }
  report.added_tables.sort();
  return report;
}

/** CaiSchema key that lists the JSON property columns as `Table.column`, as a JSON array. */
export const JSON_KEY = "json_columns";

export function jsonColumns(plan: Pick<SchemaPlan, "propertyColumns">): Set<string> {
  return new Set([...plan.propertyColumns].flatMap(([table, cols]) => cols.filter((c) => c.json).map((c) => `${table}.${c.name}`)));
}

async function primaryKey(run: Run, table: string): Promise<string> {
  const rows = await run(`CALL table_info(${quote(table)}) RETURN *`);
  return (rows.find((r) => r["primary key"] === true)?.name as string | undefined) ?? "id";
}

const files = (base: string) => [base, `${base}.wal`];

/**
 * Replace the live database in `stateDir/db` with one built from `plan`, copying every row
 * (04 · Schema follows the model). The caller holds the database lock and has closed the live
 * database. The old database is kept as `db.replaced`. If anything fails, the live database is
 * left as it was. Returns undefined when the database already has this schema.
 */
export async function migrateDatabase(stateDir: string, plan: SchemaPlan, options: MigrateOptions = {}): Promise<MigrationReport | undefined> {
  const live = join(stateDir, "db");
  const fresh = join(stateDir, "db.migrating");
  const old = join(stateDir, "db.replaced");
  const scratch = join(stateDir, "migrate");
  let db: InstanceType<typeof lbug.Database> | undefined;
  let conn: InstanceType<typeof lbug.Connection> | undefined;
  let newDb: InstanceType<typeof lbug.Database> | undefined;
  let newConn: InstanceType<typeof lbug.Connection> | undefined;
  const open = (path: string) => (options.bufferPoolBytes ? new lbug.Database(path, options.bufferPoolBytes) : new lbug.Database(path));
  let report: MigrationReport;
  try {
    db = open(live);
    conn = new lbug.Connection(db);
    const c = conn;
    await loadExtensions(c, options);
    const run: Run = (cypher) => runRaw(c, cypher);
    const meta = new Map((await run("MATCH (s:CaiSchema) RETURN s.key AS key, s.value AS value")).map((r) => [r.key as string, r.value as string]));
    if (meta.get("fingerprint") === plan.fingerprint) return undefined;
    const stored = meta.get("dimensions");
    if (stored && stored !== String(plan.dimensions)) {
      throw new StoreError(
        "model-changed",
        `The database was built with embedding.dimensions ${stored}, not ${plan.dimensions}. A migration keeps the embedding size; restore or rebuild the database to change it.`,
      );
    }
    let backup: string | undefined;
    if (options.backupDir) {
      const partial = `${options.backupDir}.partial`;
      try {
        await exportGraph(run, partial, "migration");
      } catch (e) {
        rmSync(partial, { recursive: true, force: true });
        throw e;
      }
      renameSync(partial, options.backupDir);
      backup = options.backupDir;
    }
    for (const f of [...files(fresh), scratch]) rmSync(f, { recursive: true, force: true });
    newDb = open(fresh);
    newConn = new lbug.Connection(newDb);
    const n = newConn;
    await loadExtensions(n, options);
    const storedJson = meta.get(JSON_KEY);
    const jsonBefore = storedJson === undefined ? undefined : new Set(JSON.parse(storedJson) as string[]);
    const copied = await copyIntoSchema(run, (cypher) => runRaw(n, cypher), plan, scratch, jsonBefore);
    report = { from_fingerprint: meta.get("fingerprint") ?? "", ...(backup ? { backup } : {}), ...copied };
  } catch (e) {
    await closeAll(newConn, newDb);
    await closeAll(conn, db);
    for (const f of [...files(fresh), scratch]) rmSync(f, { recursive: true, force: true });
    throw e;
  }
  await closeAll(newConn, newDb);
  await closeAll(conn, db);
  rmSync(scratch, { recursive: true, force: true });
  swapDatabase(live, fresh, old);
  return report;
}

/**
 * Put the database at `fresh` in place of `live`, keeping the old one as `old`. If a rename
 * fails, the live database is put back and `fresh` is removed.
 */
export function swapDatabase(live: string, fresh: string, old: string): void {
  for (const f of files(old)) rmSync(f, { recursive: true, force: true });
  const moved: [string, string][] = [];
  const placed: string[] = [];
  try {
    files(live).forEach((f, i) => {
      if (!existsSync(f)) return;
      renameSync(f, files(old)[i]!);
      moved.push([files(old)[i]!, f]);
    });
    files(fresh).forEach((f, i) => {
      if (!existsSync(f)) return;
      renameSync(f, files(live)[i]!);
      placed.push(files(live)[i]!);
    });
  } catch (e) {
    for (const f of placed) rmSync(f, { recursive: true, force: true });
    for (const [from, back] of moved) renameSync(from, back);
    for (const f of files(fresh)) rmSync(f, { recursive: true, force: true });
    throw e;
  }
}
