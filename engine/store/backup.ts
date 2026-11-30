// Graph backups and restore (FEAT-009; 04 · Persistence, 06 · Backup and recovery).
// A backup is a folder of Parquet files, one per node table and one per endpoint pair of each
// relationship table, plus `manifest.json`. LadybugDB's EXPORT DATABASE refuses relationship
// tables with several endpoint pairs (DESCRIBES, HAS_SOURCE), so the engine copies table by table.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import lbug from "@ladybugdb/core";
import type { ModelLoadResult } from "../model/load.ts";
import { loadExtensions, type OpenOptions, runRaw } from "./ladybug.ts";
import { acquireLock } from "./lock.ts";
import { ident, planSchema, SchemaError } from "./schema.ts";
import { type BackupFile, type BackupManifest, type BackupTrigger, StoreError } from "./types.ts";

type Row = Record<string, unknown>;
type Run = (cypher: string) => Promise<Row[]>;

export const MANIFEST = "manifest.json";

const path = (p: string) => `'${p.replaceAll("\\", "/").replaceAll("'", "\\'")}'`;
const num = (v: unknown) => (typeof v === "bigint" ? Number(v) : Number(v ?? 0));

async function columnsOf(run: Run, table: string): Promise<string[]> {
  const rows = await run(`CALL table_info(${path(table)}) RETURN *`);
  return rows.map((r) => r.name as string);
}

async function count(run: Run, match: string): Promise<number> {
  return num((await run(`${match} RETURN count(*) AS n`))[0]?.n);
}

const nodeMatch = (t: string) => `MATCH (n:${ident(t)})`;
const relMatch = (r: string, f: string, t: string) => `MATCH (a:${ident(f)})-[e:${ident(r)}]->(b:${ident(t)})`;

/** Write every table of the database behind `run` into the new folder `dir`. */
export async function exportGraph(run: Run, dir: string, trigger: BackupTrigger): Promise<BackupManifest> {
  if (existsSync(dir)) throw new StoreError("bad-input", `${dir} already exists; a backup goes into a new folder.`);
  mkdirSync(dir, { recursive: true });
  const meta = new Map((await run("MATCH (s:CaiSchema) RETURN s.key AS key, s.value AS value")).map((r) => [r.key as string, r.value as string]));
  const tables = (await run("CALL show_tables() RETURN name, type")).map((r) => ({ name: r.name as string, type: r.type as string }));
  tables.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const files: BackupFile[] = [];
  const save = async (entry: BackupFile, select: string) => {
    if (entry.rows > 0) {
      entry.file = `t${String(files.length).padStart(3, "0")}.parquet`;
      await run(`COPY (${select}) TO ${path(join(dir, entry.file))}`);
    }
    files.push(entry);
  };
  for (const t of tables.filter((x) => x.type === "NODE")) {
    const cols = (await columnsOf(run, t.name)).map((c, i) => `n.${ident(c)} AS c${i}`);
    await save({ table: t.name, kind: "node", rows: await count(run, nodeMatch(t.name)) }, `${nodeMatch(t.name)} RETURN ${cols.join(", ")}`);
  }
  for (const t of tables.filter((x) => x.type === "REL")) {
    const cols = (await columnsOf(run, t.name)).map((c, i) => `e.${ident(c)} AS c${i}`);
    for (const pair of await run(`CALL show_connection(${path(t.name)}) RETURN *`)) {
      const from = pair["source table name"] as string;
      const to = pair["destination table name"] as string;
      const keys = `a.${ident(pair["source table primary key"] as string)} AS src, b.${ident(pair["destination table primary key"] as string)} AS dst`;
      const m = relMatch(t.name, from, to);
      await save({ table: t.name, kind: "rel", from, to, rows: await count(run, m) }, `${m} RETURN ${[keys, ...cols].join(", ")}`);
    }
  }

  const manifest: BackupManifest = {
    format: 1,
    created_at: new Date().toISOString(),
    trigger,
    fingerprint: meta.get("fingerprint") ?? "",
    dimensions: Number(meta.get("dimensions")),
    nodes: files.find((f) => f.table === "Node")?.rows ?? 0,
    edges: files.find((f) => f.table === "Edge")?.rows ?? 0,
    chunks: files.find((f) => f.table === "Chunk")?.rows ?? 0,
    files,
  };
  // Written last: a folder without a manifest is an unfinished backup.
  writeFileSync(join(dir, MANIFEST), JSON.stringify(manifest, null, 2));
  return manifest;
}

/** The path of a manifest file entry. Only a bare file name inside the backup folder is accepted. */
function fileIn(dir: string, file: string): string {
  if (typeof file !== "string" || file === "" || file === "." || file === ".." || /[\\/:]/.test(file)) {
    throw new StoreError("bad-backup", `${join(dir, MANIFEST)} names the file ${JSON.stringify(file)}; a backup file is a bare file name in the backup folder.`);
  }
  return join(dir, file);
}

/** Read and check a backup's manifest and files, or throw StoreError("bad-backup"). */
export function readManifest(dir: string): BackupManifest {
  const file = join(dir, MANIFEST);
  let m: BackupManifest;
  try {
    m = JSON.parse(readFileSync(file, "utf8")) as BackupManifest;
  } catch (e) {
    throw new StoreError("bad-backup", `${dir} is not a complete graph backup: ${MANIFEST} cannot be read (${(e as Error).message}).`);
  }
  if (m?.format !== 1 || typeof m.fingerprint !== "string" || !Number.isInteger(m.dimensions) || !Array.isArray(m.files)) {
    throw new StoreError("bad-backup", `${file} is not a graph backup manifest this engine can read.`);
  }
  for (const f of m.files) {
    if (f.file !== undefined && !existsSync(fileIn(dir, f.file))) throw new StoreError("bad-backup", `${dir} is missing ${f.file} (table ${f.table}).`);
  }
  return m;
}

/** Load a backup's rows into the empty database behind `run`, created from `statements`. */
export async function importGraph(run: Run, dir: string, manifest: BackupManifest, statements: string[]): Promise<void> {
  const isIndex = (s: string) => s.startsWith("CALL CREATE_");
  for (const s of statements.filter((x) => !isIndex(x))) await run(s);
  for (const f of manifest.files.filter((x) => x.kind === "node")) {
    if (f.file !== undefined) await run(`COPY ${ident(f.table)} FROM ${path(fileIn(dir, f.file))}`);
  }
  for (const f of manifest.files.filter((x) => x.kind === "rel")) {
    if (f.file !== undefined) await run(`COPY ${ident(f.table)} FROM ${path(fileIn(dir, f.file))} (from=${path(f.from!)}, to=${path(f.to!)})`);
  }
  // Indexes last, over the loaded rows.
  for (const s of statements.filter(isIndex)) await run(s);
  for (const f of manifest.files) {
    const n = await count(run, f.kind === "node" ? nodeMatch(f.table) : relMatch(f.table, f.from!, f.to!));
    if (n !== f.rows) {
      const where = f.kind === "node" ? f.table : `${f.table} (${f.from} to ${f.to})`;
      throw new StoreError("bad-backup", `Restoring ${where} gave ${n} rows; the backup holds ${f.rows}.`);
    }
  }
}

/**
 * Replace the workspace's graph database (`.state/db`) with the backup in `backupDir`.
 * The model must be the one the backup was taken with. Takes the database lock, so it refuses
 * while caid runs. The database it replaces is kept as `.state/db.replaced`. If anything fails,
 * the existing database is left as it was.
 */
export async function restoreGraph(workspaceDir: string, model: ModelLoadResult, backupDir: string, options: OpenOptions = {}): Promise<BackupManifest> {
  if (!model.valid) {
    const first = model.findings.find((f) => f.severity === "error");
    throw new StoreError("invalid-model", `The model is invalid${first ? `: ${first.message}` : "."}`);
  }
  const manifest = readManifest(backupDir);
  let statements: string[];
  try {
    const plan = planSchema(model, manifest.dimensions);
    if (plan.fingerprint !== manifest.fingerprint) {
      throw new StoreError(
        "model-changed",
        "The backup was taken with a different model (its types, relations, properties or embedding size differ). Restore it with the model it was taken with.",
      );
    }
    statements = plan.statements;
  } catch (e) {
    if (e instanceof SchemaError) throw new StoreError("schema-clash", e.message);
    throw e;
  }

  const stateDir = join(resolve(workspaceDir), ".state");
  mkdirSync(stateDir, { recursive: true });
  const live = join(stateDir, "db");
  const fresh = join(stateDir, "db.restoring");
  const old = join(stateDir, "db.replaced");
  const release = acquireLock(join(stateDir, "db.lock"));
  const files = (base: string) => [base, `${base}.wal`];
  try {
    for (const f of files(fresh)) rmSync(f, { recursive: true, force: true });
    const db = options.bufferPoolBytes ? new lbug.Database(fresh, options.bufferPoolBytes) : new lbug.Database(fresh);
    const conn = new lbug.Connection(db);
    try {
      await loadExtensions(conn, options);
      await importGraph((cypher) => runRaw(conn, cypher), resolve(backupDir), manifest, statements);
    } catch (e) {
      await conn.close().catch(() => undefined);
      await db.close().catch(() => undefined);
      for (const f of files(fresh)) rmSync(f, { recursive: true, force: true });
      throw e;
    }
    await conn.close();
    await db.close();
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
      // Put the live database back, so a failed swap leaves it as it was.
      for (const f of placed) rmSync(f, { recursive: true, force: true });
      for (const [from, back] of moved) renameSync(from, back);
      for (const f of files(fresh)) rmSync(f, { recursive: true, force: true });
      throw e;
    }
    return manifest;
  } finally {
    release();
  }
}
