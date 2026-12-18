// LadybugDB implementation of GraphStore and VectorStore (FEAT-003; 04 · Storage architecture).
// The only module that imports the database or writes Cypher for storage.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import lbug from "@ladybugdb/core";
import type { EntityType, ModelLoadResult } from "../model/load.ts";
import { exportGraph } from "./backup.ts";
import { JSON_KEY, jsonColumns, migrateDatabase } from "./migrate.ts";
import { acquireLock } from "./lock.ts";
import {
  type Column,
  DEFAULT_DIMENSIONS,
  DESCRIBES_COLUMNS,
  EDGE_COLUMNS,
  HAS_SOURCE_COLUMNS,
  ident,
  INDEX,
  NODE_COLUMNS,
  NOTE_COLUMNS,
  planSchema,
  SchemaError,
  type SchemaPlan,
  SOURCE_COLUMNS,
} from "./schema.ts";
import {
  type BackupManifest,
  type BackupTrigger,
  type ChunkInput,
  type EdgeFilter,
  type EdgeInput,
  type EdgePatch,
  type GraphStore,
  type Layer,
  type NearestOptions,
  type Neighbour,
  type NodeFilter,
  type NodeInput,
  type NodePatch,
  type MigrationReport,
  type NoteRow,
  type ReadOptions,
  type PriorityInput,
  NOT_IN_EFFECT,
  PROPOSED,
  type ProposalFilter,
  type Store,
  StoreError,
  type StoredEdge,
  type StoredChunk,
  type StoredNode,
  type TextMatch,
  type TypedEdgeRow,
  type TypedNodeRow,
  type UseCount,
  type VectorStore,
} from "./types.ts";

export interface OpenOptions {
  /** `embedding.dimensions` (06 · Settings). Fixed when the database is created. */
  dimensions?: number;
  /**
   * Folder with locally built extensions (`libvector.lbug_extension`, `libfts.lbug_extension`,
   * directly or under `vector/build/` and `fts/build/`). Defaults to `CAI_LBUG_EXTENSION_DIR`;
   * without it, the extensions are installed from the vendor's extension server (07 · A9).
   */
  extensionDir?: string;
  /** Time limit for each extension download; default EXTENSION_INSTALL_TIMEOUT_MS. */
  installTimeoutMs?: number;
  /** Buffer pool size in bytes; the database's default when omitted. */
  bufferPoolBytes?: number;
  /**
   * When the database was built from a different model, migrate it to this model's schema
   * instead of refusing (04 · Schema follows the model). `backupDir` is a new folder for the
   * backup taken first. `onMigrated` receives what changed.
   */
  migrate?: { backupDir?: () => string; onMigrated?: (report: MigrationReport) => void };
  /**
   * Read connections next to the one writer (04 · Storage architecture). Reads run on them, so
   * they do not wait behind writes; default READ_CONNECTIONS. 0 runs every read on the writer.
   */
  readConnections?: number;
}

/** Default number of read connections. With the writer this fills libuv's default four threads. */
export const READ_CONNECTIONS = 3;
/** Prepared statements kept per connection, least recently used dropped first (C-1). */
const STATEMENT_CACHE_SIZE = 256;

type Row = Record<string, unknown>;
type Params = Record<string, unknown>;
type Conn = InstanceType<typeof lbug.Connection>;
type Prepared = Awaited<ReturnType<Conn["prepare"]>>;
/** Runs one statement on the connection a store call was given. */
type Run = (cypher: string, params?: Params, single?: boolean) => Promise<Row[]>;

const TIMESTAMP_NODE = new Set(NODE_COLUMNS.filter((c) => c.type === "TIMESTAMP").map((c) => c.name));
const TIMESTAMP_EDGE = new Set(EDGE_COLUMNS.filter((c) => c.type === "TIMESTAMP").map((c) => c.name));
/** Explicit generic Node projection that omits `embedding` and `aliases_text` so reads do not transfer unused vectors. */
const NODE_PROJECTION = [...NODE_COLUMNS.map((c) => `n.${ident(c.name)} AS ${ident(c.name)}`), "n.props AS props"].join(", ");
/** The same without `props`, for callers that do not read it (B-1). */
const NODE_PROJECTION_BARE = NODE_COLUMNS.map((c) => `n.${ident(c.name)} AS ${ident(c.name)}`).join(", ");
/** Explicit generic Edge projection, with and without `props`. */
const EDGE_PROJECTION_BARE = EDGE_COLUMNS.map((c) => `e.${ident(c.name)} AS ${ident(c.name)}`).join(", ");
const EDGE_PROJECTION = `${EDGE_PROJECTION_BARE}, e.props AS props`;

const statementCache = new WeakMap<Conn, Map<string, Prepared>>();

/** A prepared statement for `cypher` on `conn`, from the connection's cache when it has one. */
async function prepared(conn: Conn, cypher: string): Promise<Prepared> {
  let cache = statementCache.get(conn);
  if (!cache) {
    cache = new Map();
    statementCache.set(conn, cache);
  }
  const hit = cache.get(cypher);
  if (hit) {
    // Most recently used last.
    cache.delete(cypher);
    cache.set(cypher, hit);
    return hit;
  }
  const ps = await conn.prepare(cypher);
  if (!ps.isSuccess()) throw new Error(ps.getErrorMessage());
  cache.set(cypher, ps);
  if (cache.size > STATEMENT_CACHE_SIZE) cache.delete(cache.keys().next().value as string);
  return ps;
}

/**
 * Run one statement on `conn`. With parameters, or `single`, it is prepared, which refuses a text
 * with several statements. `single` is for named queries: a cached statement that writes is refused too.
 */
async function runOn(conn: Conn, cypher: string, params?: Params, single = false): Promise<Row[]> {
  if (single || (params && Object.keys(params).length > 0)) {
    const ps = await prepared(conn, cypher);
    if (single && !ps.isReadOnly()) throw new Error("Can not execute a write query inside a read-only transaction.");
    return drain(await conn.execute(ps, (params ?? {}) as never));
  }
  return drain(await conn.query(cypher));
}

function defaultExtensionDir(): string | undefined {
  return process.env.CAI_LBUG_EXTENSION_DIR || undefined;
}

function extensionPath(dir: string, name: "vector" | "fts"): string {
  const flat = join(dir, `lib${name}.lbug_extension`);
  return existsSync(flat) ? flat : join(dir, name, "build", `lib${name}.lbug_extension`);
}

const quote = (s: string) => `'${s.replaceAll("\\", "/").replaceAll("'", "\\'")}'`;

function toIso(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  return typeof v === "bigint" ? Number(v) : (v as number);
}

/** Rows per UNWIND statement: large batches are split so one parameter list stays small. */
const UNWIND_ROWS = 2_000;
/** Chunk rows carry a vector each, so they go in smaller statements. */
const CHUNK_ROWS = 256;

function slices<T>(items: T[], size: number = UNWIND_ROWS): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** A value for a parameter: JSON text for JSON columns, a timestamp string for TIMESTAMP and DATE. */
function paramValue(col: Column, v: unknown): unknown {
  if (v === undefined) return null;
  if (col.json) return v === null ? null : JSON.stringify(v);
  return v;
}

/** A `label_by` map entry, whether the YAML key was a string or a number. */
/**
 * A current core hierarchy edge of relation `$rel` from `a` to `b`. Only baseline edges count:
 * removing every target element leaves the baseline, labels included, unchanged (03 · Baseline and target).
 */
const HIERARCHY_EDGE =
  "e.type = $rel AND e.layer = 'core' AND e.valid_to IS NULL AND (e.status IS NULL OR NOT e.status IN ['rejected', 'proposed', 'superseded']) AND (e.state IS NULL OR e.state = 'baseline')";

/** CaiSchema key of the label inputs the stored `type_label` values were computed from. */
const LABELS_KEY = "labels";

/** The model inputs `type_label` depends on, as a key: a change means every label is recomputed on open. */
function labelsKey(model: ModelLoadResult): string {
  const types = model.types.map((t) => [t.name, t.label, t.label_by ?? null, t.domain]);
  const domains = model.domains.map((d) => [d.id, d.hierarchy_relation ?? null]);
  return createHash("sha256").update(JSON.stringify({ types, domains })).digest("hex");
}

function labelAt(map: unknown, key: string | number): string | undefined {
  if (typeof map !== "object" || map === null || Array.isArray(map)) return undefined;
  const value = (map as Record<string, unknown>)[String(key)];
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** `label_by: { property, map }` when the node's property value is in the map (03 · Entity types). */
function labelFromProperty(rule: Record<string, unknown>, props: Record<string, unknown> | undefined): string | undefined {
  if (typeof rule.property !== "string") return undefined;
  const raw = props?.[rule.property];
  if (typeof raw !== "string" && typeof raw !== "number" && typeof raw !== "boolean") return undefined;
  return labelAt(rule.map, String(raw));
}

/** `{a: $p_a, ...}` for CREATE, wrapping timestamps and dates in their cast functions. */
function assignments(cols: Column[], prefix: string): string {
  return cols
    .map((c) => {
      const p = `$${prefix}${c.name}`;
      const value = c.type === "TIMESTAMP" ? `timestamp(${p})` : c.type === "DATE" ? `date(${p})` : p;
      return `${ident(c.name)}: ${value}`;
    })
    .join(", ");
}

class LadybugStore implements Store, GraphStore, VectorStore {
  readonly graph: GraphStore = this;
  readonly vectors: VectorStore = this;
  private queue: Promise<unknown> = Promise.resolve();
  /** Set inside `atomic`: store calls made by its function run directly, in its transaction. */
  private readonly inAtomic = new AsyncLocalStorage<true>();
  private closed = false;
  private projected = 0;
  /** Bumped when a unit of work on the writer ends (B-5). */
  private version = 0;
  // The read pool (B-2): `poolSize` connections, opened with the database.
  private readonly poolSize: number;
  private readers: Conn[] = [];
  private idleReaders: Conn[] = [];
  private readerWaiters: ((conn: Conn) => void)[] = [];
  /** Reads past the gate that have not finished yet. */
  private activeReads = 0;
  private readsDone: (() => void)[] = [];
  /** Set while the database is swapped or closed: new reads wait for it. */
  private readGate: Promise<void> | undefined;
  // The model's tables and the connection change only when `migrate` swaps the database in.
  private types!: Map<string, EntityType>;
  /** Domain id to its hierarchy relation (child to parent), for `label_by.hierarchy_level`. */
  private hierarchyRelation!: Map<string, string>;
  private hierarchyRelations!: Set<string>;
  private db: InstanceType<typeof lbug.Database>;
  private conn: InstanceType<typeof lbug.Connection>;
  private plan: SchemaPlan;
  private readonly release: () => void;
  private readonly stateDir: string;
  private readonly options: OpenOptions;

  constructor(
    db: InstanceType<typeof lbug.Database>,
    conn: InstanceType<typeof lbug.Connection>,
    plan: SchemaPlan,
    model: ModelLoadResult,
    release: () => void,
    stateDir: string,
    options: OpenOptions,
  ) {
    this.db = db;
    this.conn = conn;
    this.plan = plan;
    this.release = release;
    this.stateDir = stateDir;
    this.options = options;
    this.poolSize = Math.max(0, Math.floor(options.readConnections ?? READ_CONNECTIONS));
    this.useModel(model);
  }

  private useModel(model: ModelLoadResult): void {
    this.types = new Map(model.types.map((t) => [t.name, t]));
    this.hierarchyRelation = new Map(model.domains.filter((d) => d.hierarchy_relation).map((d) => [d.id, d.hierarchy_relation!]));
    this.hierarchyRelations = new Set(this.hierarchyRelation.values());
  }

  /**
   * Run one unit of work at a time on the writer connection. A unit that may write (`bump`) moves
   * the graph version when it ends, whether it committed or not; inside `atomic`, `atomic` does.
   */
  private serial<T>(fn: () => Promise<T>, bump = true): Promise<T> {
    if (this.inAtomic.getStore()) return fn();
    if (this.closed) return Promise.reject(new StoreError("closed", "The store is closed."));
    const work = bump
      ? () =>
          fn().finally(() => {
            this.version += 1;
          })
      : fn;
    const run = this.queue.then(work, work);
    this.queue = run.catch(() => undefined);
    return run;
  }

  graphVersion(): number {
    return this.version;
  }

  /**
   * Run a read on a read connection, next to the writer (B-2). It sees the last committed state.
   * Inside `atomic` it runs on the writer instead, so it sees the transaction's own writes.
   */
  private read<T>(fn: (run: Run) => Promise<T>): Promise<T> {
    const onWriter: Run = (cypher, params, single) => this.run(cypher, params, single);
    if (this.inAtomic.getStore()) return fn(onWriter);
    if (this.closed) return Promise.reject(new StoreError("closed", "The store is closed."));
    if (this.poolSize === 0) return this.serial(() => fn(onWriter), false);
    return (async () => {
      while (this.readGate) await this.readGate;
      if (this.closed) throw new StoreError("closed", "The store is closed.");
      this.activeReads += 1;
      try {
        const conn = await this.acquireReader();
        try {
          return await fn((cypher, params, single) => runOn(conn, cypher, params, single));
        } finally {
          this.releaseReader(conn);
        }
      } finally {
        this.activeReads -= 1;
        if (this.activeReads === 0) for (const done of this.readsDone.splice(0)) done();
      }
    })();
  }

  private async acquireReader(): Promise<Conn> {
    const idle = this.idleReaders.pop();
    if (idle) return idle;
    return new Promise((resolve) => this.readerWaiters.push(resolve));
  }

  /**
   * Open the read connections. Loading an extension on a connection takes a write transaction,
   * so this runs only while nothing else uses the database: when the store opens, and after a
   * migration swapped the database in.
   */
  async openReaders(): Promise<void> {
    while (this.readers.length < this.poolSize) {
      const conn = new lbug.Connection(this.db);
      try {
        await attachExtensions(conn, this.options);
      } catch (e) {
        await conn.close().catch(() => undefined);
        for (const reader of this.readers.splice(0)) await reader.close().catch(() => undefined);
        this.idleReaders = [];
        throw e;
      }
      this.readers.push(conn);
      this.releaseReader(conn);
    }
  }

  private releaseReader(conn: Conn): void {
    const next = this.readerWaiters.shift();
    if (next) next(conn);
    else this.idleReaders.push(conn);
  }

  /**
   * Stop new reads, wait for the running ones and close the read connections, before the
   * database closes. `resume` lets reads continue (they open new connections on demand).
   */
  private async pauseReads(): Promise<() => void> {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    this.readGate = gate;
    if (this.activeReads > 0) await new Promise<void>((resolve) => this.readsDone.push(resolve));
    const readers = this.readers;
    this.readers = [];
    this.idleReaders = [];
    for (const conn of readers) await conn.close().catch(() => undefined);
    return () => {
      if (this.readGate === gate) this.readGate = undefined;
      open();
    };
  }

  async run(cypher: string, params?: Params, single = false): Promise<Row[]> {
    return runOn(this.conn, cypher, params, single);
  }

  private async transaction(steps: () => Promise<void>): Promise<void> {
    // Inside `atomic` the enclosing transaction covers these steps.
    if (this.inAtomic.getStore()) return steps();
    await this.run("BEGIN TRANSACTION");
    try {
      await steps();
      await this.run("COMMIT");
    } catch (e) {
      // A failed statement already ends the transaction in the database; rolling back again is harmless.
      await this.run("ROLLBACK").catch(() => undefined);
      throw e;
    }
  }

  // --- nodes -------------------------------------------------------------------------------

  private typedTableOf(node: NodeInput): { table: string; extra: Column[] } | undefined {
    if (node.layer === "working") return undefined;
    if (node.kind === "note") return { table: "Note", extra: NOTE_COLUMNS };
    if (node.kind === "source") return { table: "Source", extra: SOURCE_COLUMNS };
    return { table: node.type!, extra: this.plan.propertyColumns.get(node.type!) ?? [] };
  }

  private async normalize(node: NodeInput): Promise<NodeInput> {
    if (!node.id || !node.title) throw new StoreError("bad-input", "A node needs an id and a title.");
    if (node.kind !== "entity" && node.layer === "working") {
      throw new StoreError("bad-input", `Node "${node.id}": notes and sources are always core.`);
    }
    if (node.embedding && node.embedding.length !== this.plan.dimensions) {
      throw new StoreError("bad-input", `Node "${node.id}": the embedding has ${node.embedding.length} values; this database uses ${this.plan.dimensions}.`);
    }
    if (node.kind === "note") return { ...node, type: "Note", type_label: "Note" };
    if (node.kind === "source") return { ...node, type: "Source", type_label: "Source", domain: undefined };
    if (node.layer === "working") return { ...node, type: node.type ?? "working", domain: node.domain };
    const type = node.type ? this.types.get(node.type) : undefined;
    if (!type) throw new StoreError("unknown-type", `Node "${node.id}": type "${node.type ?? ""}" is not declared in the model.`);
    const declared = new Set((this.plan.propertyColumns.get(type.name) ?? []).map((c) => c.name));
    const unknown = Object.keys(node.props ?? {}).filter((k) => !declared.has(k));
    if (unknown.length > 0) {
      throw new StoreError("unknown-type", `Node "${node.id}": type "${type.name}" declares no propert${unknown.length > 1 ? "ies" : "y"} ${unknown.join(", ")}.`);
    }
    // 03 · Domains, rule 4, and entity types rule 1: domain comes from the type; type_label is recomputed on write.
    return { ...node, type_label: await this.entityTypeLabel(node, type), domain: type.domain };
  }

  /**
   * `type_label` from `label_by` when a rule matches, otherwise the type's label (03 · Entity types, rule 1).
   * A property rule maps one property value. A hierarchy_level rule uses the node's depth in its domain's
   * hierarchy (child to parent; a node with no parent is depth 1).
   */
  private async entityTypeLabel(node: NodeInput, type: EntityType): Promise<string> {
    const rule = type.label_by;
    if (rule) {
      const fromProperty = labelFromProperty(rule, node.props);
      if (fromProperty) return fromProperty;
      const relation = this.hierarchyRelation.get(type.domain);
      if (rule.hierarchy_level && relation) {
        const fromLevel = labelAt(rule.hierarchy_level, await this.hierarchyDepth(node.id, relation));
        if (fromLevel) return fromLevel;
      }
    }
    return type.label;
  }

  /** Depth in a child-to-parent hierarchy: 1 at a root, then one more per hop. The shortest path wins. */
  private async hierarchyDepth(id: string, relation: string): Promise<number> {
    const seen = new Set<string>();
    let frontier = [id];
    let depth = 1;
    while (frontier.length > 0 && depth < 64) {
      const next: string[] = [];
      for (const nodeId of frontier) {
        if (seen.has(nodeId)) continue;
        seen.add(nodeId);
        const rows = await this.run(`MATCH (a:Node {id: $id})-[e:Edge]->(b:Node) WHERE ${HIERARCHY_EDGE} RETURN b.id AS id`, { id: nodeId, rel: relation });
        if (rows.length === 0) return depth;
        for (const r of rows) {
          const parent = r.id as string;
          if (!seen.has(parent)) next.push(parent);
        }
      }
      if (next.length === 0) return depth;
      frontier = next;
      depth += 1;
    }
    return depth;
  }

  /**
   * Recompute the stored `type_label` of `id` and of every node below it in `relation`'s hierarchy,
   * after a hierarchy edge changed (03 · Entity types, rule 1). Runs inside the caller's step.
   */
  private async refreshHierarchyLabels(id: string, relation: string): Promise<void> {
    const seen = new Set<string>();
    let frontier = [id];
    while (frontier.length > 0) {
      const next: string[] = [];
      for (const nodeId of frontier) {
        if (seen.has(nodeId)) continue;
        seen.add(nodeId);
        await this.refreshLabel(nodeId);
        const rows = await this.run(`MATCH (a:Node)-[e:Edge]->(b:Node {id: $id}) WHERE ${HIERARCHY_EDGE} RETURN a.id AS id`, { id: nodeId, rel: relation });
        for (const r of rows) if (!seen.has(r.id as string)) next.push(r.id as string);
      }
      frontier = next;
    }
  }

  /** Recompute one core entity's `type_label` from the model and the graph, and store it when it changed. */
  private async refreshLabel(id: string): Promise<void> {
    const g = (await this.run("MATCH (n:Node {id: $id}) RETURN n.kind AS kind, n.layer AS layer, n.type AS type, n.type_label AS type_label", { id }))[0];
    if (!g || g.kind !== "entity" || g.layer !== "core") return;
    const type = this.types.get(g.type as string);
    if (!type) return;
    const row = (await this.run(`MATCH (n:${ident(type.name)} {id: $id}) RETURN n`, { id }))[0];
    if (!row) return;
    const stored = this.nodeFromRow(row.n as Row, this.plan.propertyColumns.get(type.name) ?? []);
    const label = await this.entityTypeLabel({ ...stored, kind: "entity", layer: "core" } as NodeInput, type);
    if (label === g.type_label) return;
    await this.run(`MATCH (n:${ident(type.name)} {id: $id}) SET n.type_label = $label`, { id, label });
    await this.run("MATCH (n:Node {id: $id}) SET n.type_label = $label", { id, label });
  }

  /**
   * Recompute every core entity's `type_label` when the labels in the model changed since the last open
   * (a type's `label` or `label_by`, or a domain's hierarchy relation), and remember the new key.
   */
  async refreshLabelsFor(key: string): Promise<void> {
    await this.serial(() =>
      this.transaction(async () => {
        for (const type of this.types.values()) {
          for (const r of await this.run(`MATCH (n:${ident(type.name)}) RETURN n.id AS id`)) await this.refreshLabel(r.id as string);
        }
        await this.run("MATCH (s:CaiSchema {key: $k}) DELETE s", { k: LABELS_KEY });
        await this.run("CREATE (:CaiSchema {key: $k, value: $v})", { k: LABELS_KEY, v: key });
      }),
    );
  }

  private commonParams(node: NodeInput, prefix: string): Params {
    const p: Params = {};
    for (const c of NODE_COLUMNS) {
      let v = (node as unknown as Record<string, unknown>)[c.name];
      if (c.name === "aliases" || c.name === "evidence") v = v ?? [];
      if (c.name === "use_count") v = v ?? 0;
      p[`${prefix}${c.name}`] = v === undefined ? null : v;
    }
    return p;
  }

  writeNode(input: NodeInput): Promise<void> {
    return this.serial(async () => {
      const node = await this.normalize(input);
      const typed = this.typedTableOf(node);
      await this.transaction(async () => {
        if (typed) {
          const params = this.commonParams(node, "t_");
          const extraValues: Record<string, unknown> =
            node.kind === "note" ? { ...node.note } : node.kind === "source" ? { ...node.source } : { ...node.props };
          for (const c of typed.extra) params[`t_${c.name}`] = paramValue(c, extraValues[c.name]);
          await this.run(`CREATE (:${ident(typed.table)} {${assignments([...NODE_COLUMNS, ...typed.extra], "t_")}})`, params);
        }
        const props =
          node.kind === "note" ? { ...node.props, ...node.note } : node.kind === "source" ? { ...node.props, ...node.source } : { ...node.props };
        const g = this.commonParams(node, "g_");
        g.g_props = JSON.stringify(props);
        g.g_aliases_text = (node.aliases ?? []).join(" ");
        g.g_embedding = node.embedding ?? null;
        const genericCols: Column[] = [...NODE_COLUMNS, { name: "props", type: "STRING" }, { name: "aliases_text", type: "STRING" }];
        await this.run(`CREATE (:Node {${assignments(genericCols, "g_")}, embedding: $g_embedding})`, g);
      });
    });
  }

  private nodeFromRow(r: Row, propsFrom: "json" | Column[]): StoredNode {
    let props: Record<string, unknown> = {};
    if (propsFrom === "json") {
      props = r.props ? (JSON.parse(r.props as string) as Record<string, unknown>) : {};
    } else {
      for (const c of propsFrom) {
        const v = r[c.name];
        if (v === null || v === undefined) continue;
        props[c.name] = c.json ? JSON.parse(v as string) : v instanceof Date ? (c.type === "DATE" ? v.toISOString().slice(0, 10) : v.toISOString()) : typeof v === "bigint" ? Number(v) : v;
      }
    }
    const out: Record<string, unknown> = {};
    for (const c of NODE_COLUMNS) {
      const v = r[c.name];
      out[c.name] = TIMESTAMP_NODE.has(c.name) ? toIso(v) : c.type === "INT64" || c.type === "DOUBLE" ? toNumber(v) : (v ?? null);
    }
    out.aliases = (r.aliases as string[] | null) ?? [];
    out.evidence = (r.evidence as string[] | null) ?? [];
    out.use_count = toNumber(r.use_count) ?? 0;
    out.props = props;
    return out as unknown as StoredNode;
  }

  getNode(id: string): Promise<StoredNode | undefined> {
    return this.read(async (run) => {
      const rows = await run(`MATCH (n:Node {id: $id}) RETURN ${NODE_PROJECTION}`, { id });
      return rows[0] ? this.nodeFromRow(rows[0], "json") : undefined;
    });
  }

  getNodes(ids: string[]): Promise<StoredNode[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.read(async (run) => {
      const rows = await run(`MATCH (n:Node) WHERE n.id IN $ids RETURN ${NODE_PROJECTION}`, { ids: [...new Set(ids)] });
      return rows.map((r) => this.nodeFromRow(r, "json"));
    });
  }

  getTypedNode(id: string): Promise<StoredNode | undefined> {
    return this.read(async (run) => {
      const generic = await run("MATCH (n:Node {id: $id}) RETURN n.kind AS kind, n.layer AS layer, n.type AS type, n.props AS props", { id });
      const g = generic[0];
      if (!g || g.layer === "working") return undefined;
      const table = g.kind === "note" ? "Note" : g.kind === "source" ? "Source" : (g.type as string);
      const extra = g.kind === "note" ? NOTE_COLUMNS : g.kind === "source" ? SOURCE_COLUMNS : (this.plan.propertyColumns.get(table) ?? []);
      const rows = await run(`MATCH (n:${ident(table)} {id: $id}) RETURN n`, { id });
      if (!rows[0]) return undefined;
      const node = this.nodeFromRow(rows[0].n as Row, extra);
      // The ignore mark stays in generic props. This read reports it.
      if (genericIgnored(g.props)) node.props.ignored = true;
      return node;
    });
  }

  // --- edges -------------------------------------------------------------------------------

  writeEdge(edge: EdgeInput): Promise<void> {
    return this.serial(async () => {
      if (!edge.id || !edge.type || !edge.from || !edge.to) throw new StoreError("bad-input", "An edge needs an id, a type, and from and to node IDs.");
      const existing = await this.run("MATCH ()-[e:Edge {id: $id}]->() RETURN count(*) AS n", { id: edge.id });
      if (toNumber(existing[0]?.n) !== 0) throw new StoreError("duplicate-id", `Edge "${edge.id}" already exists.`);
      const ends = await this.run(
        "MATCH (n:Node) WHERE n.id IN [$from, $to] RETURN n.id AS id, n.kind AS kind, n.layer AS layer, n.type AS type",
        { from: edge.from, to: edge.to },
      );
      const from = ends.find((e) => e.id === edge.from);
      const to = ends.find((e) => e.id === edge.to);
      if (!from || !to) throw new StoreError("not-found", `Edge "${edge.id}": node "${!from ? edge.from : edge.to}" does not exist.`);

      let typedTable: string | undefined;
      let fromTable = "";
      let toTable = "";
      let extra: Column[] = [];
      if (edge.layer === "core") {
        const pairs = this.plan.pairs.get(edge.type);
        if (!pairs) throw new StoreError("unknown-type", `Edge "${edge.id}": relation "${edge.type}" is not in the catalog.`);
        const tableOf = (e: Row) => (e.layer === "working" ? undefined : e.kind === "note" ? "Note" : e.kind === "source" ? "Source" : (e.type as string));
        fromTable = tableOf(from) ?? "";
        toTable = tableOf(to) ?? "";
        if (!pairs.some(([f, t]) => f === fromTable && t === toTable)) {
          throw new StoreError(
            "endpoint-not-allowed",
            `Edge "${edge.id}": ${edge.type} does not allow ${fromTable || "a working node"} to ${toTable || "a working node"}.`,
          );
        }
        typedTable = edge.type;
        extra = edge.type === "DESCRIBES" ? DESCRIBES_COLUMNS : edge.type === "HAS_SOURCE" ? HAS_SOURCE_COLUMNS : [];
      }

      const recorded = edge.recorded_at ?? new Date().toISOString();
      const values: Record<string, unknown> = {
        ...edge,
        recorded_at: recorded,
        valid_from: edge.valid_from ?? recorded, // 03 · Columns: unknown valid_from equals recorded_at
        evidence: edge.evidence ?? [],
      };
      const params = (prefix: string, cols: Column[], source: Record<string, unknown>): Params => {
        const p: Params = { from: edge.from, to: edge.to };
        for (const c of cols) p[`${prefix}${c.name}`] = source[c.name] ?? null;
        return p;
      };

      await this.transaction(async () => {
        if (typedTable) {
          const cols = [...EDGE_COLUMNS, ...extra];
          const created = await this.run(
            `MATCH (a:${ident(fromTable)} {id: $from}), (b:${ident(toTable)} {id: $to}) CREATE (a)-[:${ident(typedTable)} {${assignments(cols, "t_")}}]->(b) RETURN count(*) AS n`,
            params("t_", cols, { ...values, ...edge.props }),
          );
          if (toNumber(created[0]?.n) !== 1) throw new StoreError("not-found", `Edge "${edge.id}": an endpoint has no typed row.`);
        }
        const gcols: Column[] = [...EDGE_COLUMNS, { name: "props", type: "STRING" }];
        const created = await this.run(
          `MATCH (a:Node {id: $from}), (b:Node {id: $to}) CREATE (a)-[:Edge {${assignments(gcols, "g_")}}]->(b) RETURN count(*) AS n`,
          params("g_", gcols, { ...values, props: JSON.stringify(edge.props ?? {}) }),
        );
        if (toNumber(created[0]?.n) !== 1) throw new StoreError("not-found", `Edge "${edge.id}": an endpoint has no generic row.`);
        // A new parent moves the child, and everything below it, to another hierarchy level.
        if (edge.layer === "core" && this.hierarchyRelations.has(edge.type)) await this.refreshHierarchyLabels(edge.from, edge.type);
      });
    });
  }

  private edgeFromRow(r: Row, from: string, to: string, props: Record<string, unknown>): StoredEdge {
    const out: Record<string, unknown> = { from, to };
    for (const c of EDGE_COLUMNS) {
      const v = r[c.name];
      out[c.name] = TIMESTAMP_EDGE.has(c.name) ? toIso(v) : c.type === "DOUBLE" ? toNumber(v) : (v ?? null);
    }
    out.evidence = (r.evidence as string[] | null) ?? [];
    out.props = props;
    return out as unknown as StoredEdge;
  }

  getEdge(id: string): Promise<StoredEdge | undefined> {
    return this.read(async (run) => {
      const rows = await run(`MATCH (a:Node)-[e:Edge {id: $id}]->(b:Node) RETURN ${EDGE_PROJECTION}, a.id AS f, b.id AS t`, { id });
      const r = rows[0];
      if (!r) return undefined;
      return this.edgeFromRow(r, r.f as string, r.t as string, r.props ? (JSON.parse(r.props as string) as Record<string, unknown>) : {});
    });
  }

  getTypedEdge(id: string): Promise<StoredEdge | undefined> {
    return this.read(async (run) => {
      const generic = await run("MATCH ()-[e:Edge {id: $id}]->() RETURN e.type AS type, e.layer AS layer", { id });
      const g = generic[0];
      if (!g || g.layer === "working") return undefined;
      const table = g.type as string;
      const rows = await run(`MATCH (a)-[e:${ident(table)} {id: $id}]->(b) RETURN e, a.id AS f, b.id AS t`, { id });
      const r = rows[0];
      if (!r) return undefined;
      const e = r.e as Row;
      const props: Record<string, unknown> = {};
      if (table === "DESCRIBES" && e.role != null) props.role = e.role;
      if (table === "HAS_SOURCE" && e.direction != null) props.direction = e.direction;
      return this.edgeFromRow(e, r.f as string, r.t as string, props);
    });
  }

  // --- updates and lookups (FEAT-010 to FEAT-012) ---------------------------------------

  /** `SET` assignments for the given columns, with timestamps cast and nulls written as NULL. */
  private setClauses(variable: string, cols: Column[], values: Record<string, unknown>, params: Params, prefix: string): string[] {
    const out: string[] = [];
    for (const c of cols) {
      if (!(c.name in values) || values[c.name] === undefined) continue;
      const v = values[c.name];
      if (v === null) {
        out.push(`${variable}.${ident(c.name)} = NULL`);
        continue;
      }
      const p = `${prefix}${c.name}`;
      params[p] = v;
      out.push(`${variable}.${ident(c.name)} = ${c.type === "TIMESTAMP" ? `timestamp($${p})` : `$${p}`}`);
    }
    return out;
  }

  updateNode(id: string, patch: NodePatch): Promise<void> {
    return this.serial(async () => {
      const rows = await this.run("MATCH (n:Node {id: $id}) RETURN n.kind AS kind, n.layer AS layer, n.type AS type, n.props AS props", { id });
      const g = rows[0];
      if (!g) throw new StoreError("not-found", `Node "${id}" does not exist.`);
      if (patch.confidence !== undefined && patch.confidence !== null && !(patch.confidence >= 0 && patch.confidence <= 1)) throw new StoreError("bad-input", `Node "${id}": confidence must be from 0 to 1.`);
      const typed = g.layer === "working" ? undefined : g.kind === "note" ? "Note" : g.kind === "source" ? "Source" : (g.type as string);
      if (patch.props && g.kind === "entity" && typed) {
        const declared = new Set((this.plan.propertyColumns.get(typed) ?? []).map((c) => c.name));
        const clash = Object.keys(patch.props).filter((k) => declared.has(k));
        if (clash.length > 0) throw new StoreError("bad-input", `Node "${id}": ${clash.join(", ")} are typed properties, not engine props.`);
      }
      const common = NODE_COLUMNS.filter((c) => !["id", "kind", "layer", "type"].includes(c.name));
      const values = patch as Record<string, unknown>;
      await this.transaction(async () => {
        if (typed) {
          const params: Params = { id };
          const sets = this.setClauses("n", common, values, params, "t_");
          if (sets.length > 0) await this.run(`MATCH (n:${ident(typed)} {id: $id}) SET ${sets.join(", ")}`, params);
        }
        const params: Params = { id };
        const sets = this.setClauses("n", common, values, params, "g_");
        if (patch.aliases) {
          params.g_aliases_text = patch.aliases.join(" ");
          sets.push("n.aliases_text = $g_aliases_text");
        }
        if (patch.props) {
          const current = g.props ? (JSON.parse(g.props as string) as Record<string, unknown>) : {};
          params.g_props = JSON.stringify({ ...current, ...patch.props });
          sets.push("n.props = $g_props");
        }
        if (sets.length > 0) await this.run(`MATCH (n:Node {id: $id}) SET ${sets.join(", ")}`, params);
      });
    });
  }

  countUse(id: string, lastSeen: string): Promise<number> {
    return this.serial(async () => {
      const g = (await this.run("MATCH (n:Node {id: $id}) RETURN n.kind AS kind, n.layer AS layer, n.type AS type", { id }))[0];
      if (!g) throw new StoreError("not-found", `Node "${id}" does not exist.`);
      const typed = g.layer === "working" ? undefined : g.kind === "note" ? "Note" : g.kind === "source" ? "Source" : (g.type as string);
      const set = "SET n.use_count = coalesce(n.use_count, 0) + 1, n.last_seen = timestamp($at) RETURN n.use_count AS n";
      let count = 0;
      await this.transaction(async () => {
        if (typed) await this.run(`MATCH (n:${ident(typed)} {id: $id}) ${set}`, { id, at: lastSeen });
        count = toNumber((await this.run(`MATCH (n:Node {id: $id}) ${set}`, { id, at: lastSeen }))[0]?.n) ?? 0;
      });
      return count;
    });
  }

  // --- batched usage and priority (B-3, C-3) ------------------------------------------------

  /** The typed table of a generic row, or undefined for a working node. */
  private static typedTable(g: Row): string | undefined {
    return g.layer === "working" ? undefined : g.kind === "note" ? "Note" : g.kind === "source" ? "Source" : (g.type as string);
  }

  private priorityInputFrom(r: Row): PriorityInput {
    return {
      id: r.id as string,
      layer: r.layer as Layer,
      last_seen: toIso(r.last_seen),
      last_modified: toIso(r.last_modified),
      use_count: toNumber(r.use_count) ?? 0,
      priority: toNumber(r.priority),
    };
  }

  /**
   * Run `cypher` (which starts `UNWIND $rows AS r`) once per typed table, with the rows of the
   * generic nodes that live in it. `generic` holds the kind, layer and type of each row's node.
   */
  private async forTypedTables(generic: Row[], rows: Map<string, Params>, cypher: (table: string) => string): Promise<void> {
    const byTable = new Map<string, Params[]>();
    for (const g of generic) {
      const table = LadybugStore.typedTable(g);
      const row = rows.get(g.id as string);
      if (!table || !row) continue;
      const list = byTable.get(table) ?? [];
      list.push(row);
      byTable.set(table, list);
    }
    for (const [table, list] of byTable) {
      for (const part of slices(list)) await this.run(cypher(ident(table)), { rows: part });
    }
  }

  countUses(uses: UseCount[]): Promise<PriorityInput[]> {
    return this.serial(async () => {
      // One row per node: counts add up, the latest time wins.
      const merged = new Map<string, Params>();
      for (const u of uses) {
        if (!Number.isInteger(u.count) || u.count < 1) throw new StoreError("bad-input", `Node "${u.id}": a use count must be a whole number of 1 or more.`);
        const at = new Date(u.last_seen).toISOString();
        const prev = merged.get(u.id);
        if (!prev) merged.set(u.id, { id: u.id, n: u.count, at });
        else merged.set(u.id, { id: u.id, n: (prev.n as number) + u.count, at: (prev.at as string) > at ? prev.at : at });
      }
      if (merged.size === 0) return [];
      const set = "SET n.use_count = coalesce(n.use_count, 0) + r.n, n.last_seen = timestamp(r.at)";
      const out: PriorityInput[] = [];
      await this.transaction(async () => {
        const generic: Row[] = [];
        for (const part of slices([...merged.values()])) {
          generic.push(
            ...(await this.run(
              `UNWIND $rows AS r MATCH (n:Node {id: r.id}) ${set} RETURN n.id AS id, n.kind AS kind, n.layer AS layer, n.type AS type, n.last_seen AS last_seen, n.last_modified AS last_modified, n.use_count AS use_count, n.priority AS priority`,
              { rows: part },
            )),
          );
        }
        await this.forTypedTables(generic, merged, (table) => `UNWIND $rows AS r MATCH (n:${table} {id: r.id}) ${set}`);
        out.push(...generic.map((r) => this.priorityInputFrom(r)));
      });
      return out;
    });
  }

  priorityInputs(ids?: string[]): Promise<PriorityInput[]> {
    if (ids && ids.length === 0) return Promise.resolve([]);
    return this.read(async (run) => {
      const cols = "n.id AS id, n.layer AS layer, n.last_seen AS last_seen, n.last_modified AS last_modified, n.use_count AS use_count, n.priority AS priority";
      const rows = ids
        ? await run(`MATCH (n:Node) WHERE n.id IN $ids RETURN ${cols} ORDER BY n.id`, { ids: [...new Set(ids)] })
        : await run(`MATCH (n:Node) RETURN ${cols} ORDER BY n.id`);
      return rows.map((r) => this.priorityInputFrom(r));
    });
  }

  setPriorities(rows: { id: string; priority: number }[]): Promise<void> {
    return this.serial(async () => {
      // The value goes as text and is cast: the driver types a list of structs from its first row, so
      // a whole number (1) next to a fraction (0.7) would not convert.
      const byId = new Map<string, Params>();
      for (const r of rows) {
        if (!Number.isFinite(r.priority)) throw new StoreError("bad-input", `Node "${r.id}": priority must be a finite number.`);
        byId.set(r.id, { id: r.id, p: String(r.priority) });
      }
      if (byId.size === 0) return;
      const set = "SET n.priority = cast(r.p AS DOUBLE)";
      await this.transaction(async () => {
        const generic: Row[] = [];
        for (const part of slices([...byId.values()])) {
          generic.push(...(await this.run(`UNWIND $rows AS r MATCH (n:Node {id: r.id}) ${set} RETURN n.id AS id, n.kind AS kind, n.layer AS layer, n.type AS type`, { rows: part })));
        }
        await this.forTypedTables(generic, byId, (table) => `UNWIND $rows AS r MATCH (n:${table} {id: r.id}) ${set}`);
      });
    });
  }

  updateEdge(id: string, patch: EdgePatch): Promise<void> {
    return this.serial(async () => {
      const rows = await this.run("MATCH (a:Node)-[e:Edge {id: $id}]->() RETURN a.id AS from, e.type AS type, e.layer AS layer, e.props AS props", { id });
      const g = rows[0];
      if (!g) throw new StoreError("not-found", `Edge "${id}" does not exist.`);
      if (patch.confidence !== undefined && patch.confidence !== null && !(patch.confidence >= 0 && patch.confidence <= 1)) throw new StoreError("bad-input", `Edge "${id}": confidence must be from 0 to 1.`);
      const common = EDGE_COLUMNS.filter((c) => !["id", "type", "layer", "recorded_at", "created_by"].includes(c.name));
      const values = patch as Record<string, unknown>;
      await this.transaction(async () => {
        if (g.layer === "core") {
          const params: Params = { id };
          const sets = this.setClauses("e", common, values, params, "t_");
          // The relationship row's own columns follow their props: role on DESCRIBES, direction on HAS_SOURCE.
          const own = g.type === "DESCRIBES" ? DESCRIBES_COLUMNS : g.type === "HAS_SOURCE" ? HAS_SOURCE_COLUMNS : [];
          if (patch.props) sets.push(...this.setClauses("e", own, patch.props, params, "t_"));
          if (sets.length > 0) await this.run(`MATCH ()-[e:${ident(g.type as string)} {id: $id}]->() SET ${sets.join(", ")}`, params);
        }
        const params: Params = { id };
        const sets = this.setClauses("e", common, values, params, "g_");
        if (patch.props) {
          const current = g.props ? (JSON.parse(g.props as string) as Record<string, unknown>) : {};
          params.g_props = JSON.stringify({ ...current, ...patch.props });
          sets.push("e.props = $g_props");
        }
        if (sets.length > 0) await this.run(`MATCH ()-[e:Edge {id: $id}]->() SET ${sets.join(", ")}`, params);
        // Closing, rejecting or re-stating a hierarchy edge can change the child's level and its subtree's.
        const moves = patch.valid_to !== undefined || patch.status !== undefined || patch.state !== undefined;
        if (g.layer === "core" && moves && this.hierarchyRelations.has(g.type as string)) await this.refreshHierarchyLabels(g.from as string, g.type as string);
      });
    });
  }

  deleteEdge(id: string): Promise<void> {
    return this.serial(async () => {
      const rows = await this.run("MATCH (a:Node)-[e:Edge {id: $id}]->() RETURN a.id AS from, e.type AS type, e.layer AS layer", { id });
      const g = rows[0];
      if (!g) throw new StoreError("not-found", `Edge "${id}" does not exist.`);
      await this.transaction(async () => {
        if (g.layer === "core") await this.run(`MATCH ()-[e:${ident(g.type as string)} {id: $id}]->() DELETE e`, { id });
        await this.run("MATCH ()-[e:Edge {id: $id}]->() DELETE e", { id });
        if (g.layer === "core" && this.hierarchyRelations.has(g.type as string)) await this.refreshHierarchyLabels(g.from as string, g.type as string);
      });
    });
  }

  deleteNode(id: string): Promise<void> {
    return this.serial(async () => {
      const rows = await this.run("MATCH (n:Node {id: $id}) RETURN n.kind AS kind, n.layer AS layer, n.type AS type", { id });
      const g = rows[0];
      if (!g) throw new StoreError("not-found", `Node "${id}" does not exist.`);
      const table = g.layer === "working" ? undefined : g.kind === "note" ? "Note" : g.kind === "source" ? "Source" : (g.type as string);
      await this.transaction(async () => {
        if (table) await this.run(`MATCH (n:${ident(table)} {id: $id}) DETACH DELETE n`, { id });
        await this.run("MATCH (c:Chunk) WHERE c.node_id = $id DELETE c", { id });
        await this.run("MATCH (n:Node {id: $id}) DETACH DELETE n", { id });
      });
    });
  }

  findNodes(filter: NodeFilter, options: ReadOptions = {}): Promise<StoredNode[]> {
    const where: string[] = [];
    const params: Params = {};
    if (filter.layer) {
      where.push("n.layer = $layer");
      params.layer = filter.layer;
    }
    if (filter.kind) {
      where.push("n.kind = $kind");
      params.kind = filter.kind;
    }
    if (filter.type !== undefined) {
      where.push("n.type = $type");
      params.type = filter.type;
    }
    if (filter.state) {
      where.push("n.state = $state");
      params.state = filter.state;
    }
    if (filter.excludeState) {
      where.push("(n.state IS NULL OR n.state <> $xstate)");
      params.xstate = filter.excludeState;
    }
    if (filter.name !== undefined) {
      where.push("(lower(n.title) = $name OR list_contains(list_transform(n.aliases, x -> lower(x)), $name))");
      params.name = filter.name.trim().toLowerCase();
    }
    if (filter.excludeStatus && filter.excludeStatus.length > 0) {
      where.push("(n.status IS NULL OR NOT n.status IN $xs)");
      params.xs = filter.excludeStatus;
    }
    const nodeProposals = proposalClause("n", filter.proposals);
    if (nodeProposals) where.push(nodeProposals);
    if (filter.unlinked) {
      where.push(
        "NOT EXISTS { MATCH (n)-[e:Edge]->(:Node) WHERE e.type = 'DESCRIBES' AND e.layer = 'core' AND e.valid_to IS NULL AND (e.status IS NULL OR NOT e.status IN ['rejected', 'proposed', 'superseded']) }",
      );
    }
    if (filter.propsContainsAny && filter.propsContainsAny.length > 0) {
      const parts = filter.propsContainsAny.map((token, i) => {
        const key = `p_${i}`;
        params[key] = token;
        return `contains(n.props, $${key})`;
      });
      where.push(`(n.props IS NOT NULL AND (${parts.join(" OR ")}))`);
    }
    const withProps = options.props !== false;
    const cypher = `MATCH (n:Node)${where.length > 0 ? ` WHERE ${where.join(" AND ")}` : ""} RETURN ${withProps ? NODE_PROJECTION : NODE_PROJECTION_BARE} ORDER BY n.id`;
    return this.read(async (run) => (await run(cypher, params)).map((r) => this.nodeFromRow(r, "json")));
  }

  findEdges(filter: EdgeFilter, options: ReadOptions = {}): Promise<StoredEdge[]> {
    const where: string[] = [];
    const params: Params = {};
    if (filter.from !== undefined) {
      where.push("a.id = $from");
      params.from = filter.from;
    }
    if (filter.to !== undefined) {
      where.push("b.id = $to");
      params.to = filter.to;
    }
    for (const k of ["type", "layer", "state"] as const) {
      if (filter[k] === undefined) continue;
      where.push(`e.${k} = $${k}`);
      params[k] = filter[k];
    }
    if (filter.fromKind) {
      where.push("a.kind = $fromKind");
      params.fromKind = filter.fromKind;
    }
    if (filter.toKind) {
      where.push("b.kind = $toKind");
      params.toKind = filter.toKind;
    }
    if (filter.types) {
      where.push("e.type IN $types");
      params.types = filter.types;
    }
    if (filter.excludeTypes && filter.excludeTypes.length > 0) {
      where.push("NOT e.type IN $xtypes");
      params.xtypes = filter.excludeTypes;
    }
    if (filter.excludeState) {
      where.push("(e.state IS NULL OR e.state <> $xstate)");
      params.xstate = filter.excludeState;
    }
    if (filter.current) where.push("e.valid_to IS NULL");
    if (filter.excludeStatus && filter.excludeStatus.length > 0) {
      where.push("(e.status IS NULL OR NOT e.status IN $xs)");
      params.xs = filter.excludeStatus;
    }
    const edgeProposals = proposalClause("e", filter.proposals);
    if (edgeProposals) where.push(edgeProposals);
    if (filter.belowConfidence !== undefined) {
      where.push("(e.confidence IS NULL OR e.confidence < $belowConfidence)");
      params.belowConfidence = filter.belowConfidence;
    }
    if (filter.minConfidence !== undefined) {
      where.push("(e.confidence IS NOT NULL AND e.confidence >= $minConfidence)");
      params.minConfidence = filter.minConfidence;
    }
    const withProps = options.props !== false;
    const cypher = `MATCH (a:Node)-[e:Edge]->(b:Node)${where.length > 0 ? ` WHERE ${where.join(" AND ")}` : ""} RETURN ${withProps ? EDGE_PROJECTION : EDGE_PROJECTION_BARE}, a.id AS f, b.id AS t ORDER BY e.id`;
    return this.read(async (run) =>
      (await run(cypher, params)).map((r) =>
        this.edgeFromRow(r, r.f as string, r.t as string, r.props ? (JSON.parse(r.props as string) as Record<string, unknown>) : {}),
      ),
    );
  }

  listNotes(filter: { path?: string } = {}): Promise<NoteRow[]> {
    const cypher = `MATCH (n:Note)${filter.path !== undefined ? " WHERE n.path = $path" : ""} RETURN n.id AS id, n.path AS path, n.status AS status ORDER BY n.id`;
    return this.read(async (run) =>
      (await run(cypher, filter.path !== undefined ? { path: filter.path } : undefined)).map((r) => ({
        id: r.id as string,
        path: (r.path as string | null) ?? null,
        status: (r.status as string | null) ?? null,
      })),
    );
  }

  typedNodeRows(table: string): Promise<TypedNodeRow[]> {
    return this.read(async (run) =>
      (await run(`MATCH (n:${ident(table)}) RETURN n.id AS id, n.title AS title, n.status AS status, n.state AS state, n.domain AS domain ORDER BY n.id`)).map(
        (r) => ({
          id: r.id as string,
          title: (r.title as string | null) ?? null,
          status: (r.status as string | null) ?? null,
          state: (r.state as string | null) ?? null,
          domain: (r.domain as string | null) ?? null,
        }),
      ),
    );
  }

  typedEdgeRows(relation: string): Promise<TypedEdgeRow[]> {
    return this.read(async (run) =>
      (
        await run(`MATCH (a)-[e:${ident(relation)}]->(b) RETURN e.id AS id, a.id AS f, b.id AS t, e.status AS status, e.state AS state, e.valid_to AS valid_to ORDER BY e.id`)
      ).map((r) => ({
        id: r.id as string,
        from: r.f as string,
        to: r.t as string,
        status: (r.status as string | null) ?? null,
        state: (r.state as string | null) ?? null,
        valid_to: toIso(r.valid_to),
      })),
    );
  }

  // --- chunks and vectors ------------------------------------------------------------------

  writeChunk(chunk: ChunkInput): Promise<void> {
    return this.serial(async () => {
      if (!chunk.id || !chunk.node_id) throw new StoreError("bad-input", "A chunk needs an id and a node_id.");
      if (chunk.embedding && chunk.embedding.length !== this.plan.dimensions) {
        throw new StoreError("bad-input", `Chunk "${chunk.id}": the embedding has ${chunk.embedding.length} values; this database uses ${this.plan.dimensions}.`);
      }
      await this.run(
        "CREATE (:Chunk {id: $id, node_id: $node_id, heading_path: $heading_path, text_ref: $text_ref, terms: $terms, embedding: $embedding, entity_ids: $entity_ids, entity_types: $entity_types, domains: $domains})",
        { entity_ids: [], entity_types: [], domains: [], ...chunk, terms: chunk.terms ?? null, embedding: chunk.embedding ?? null },
      );
    });
  }

  writeChunks(chunks: ChunkInput[]): Promise<void> {
    return this.serial(async () => {
      for (const chunk of chunks) {
        if (!chunk.id || !chunk.node_id) throw new StoreError("bad-input", "A chunk needs an id and a node_id.");
        if (chunk.embedding && chunk.embedding.length !== this.plan.dimensions) {
          throw new StoreError("bad-input", `Chunk "${chunk.id}": the embedding has ${chunk.embedding.length} values; this database uses ${this.plan.dimensions}.`);
        }
      }
      if (chunks.length === 0) return;
      const row = (c: ChunkInput): Params => ({
        id: c.id,
        node_id: c.node_id,
        heading_path: c.heading_path ?? [],
        text_ref: c.text_ref ?? "",
        terms: c.terms ?? null,
        entity_ids: c.entity_ids ?? [],
        entity_types: c.entity_types ?? [],
        domains: c.domains ?? [],
      });
      const cols =
        "id: r.id, node_id: r.node_id, heading_path: r.heading_path, text_ref: r.text_ref, terms: r.terms, entity_ids: r.entity_ids, entity_types: r.entity_types, domains: r.domains";
      // The driver types a list of structs from its rows and refuses a mix, so rows with and without
      // a vector go in separate statements. A vector of whole numbers would be typed INT64[], so it
      // is written on its own (embedding models do not produce one in practice).
      const plain = chunks.filter((c) => !c.embedding);
      const vectors = chunks.filter((c) => c.embedding && !c.embedding.every((x) => Number.isInteger(x)));
      const whole = chunks.filter((c) => c.embedding && c.embedding.every((x) => Number.isInteger(x)));
      await this.transaction(async () => {
        for (const part of slices(plain.map(row), CHUNK_ROWS)) await this.run(`UNWIND $rows AS r CREATE (:Chunk {${cols}})`, { rows: part });
        for (const part of slices(vectors.map((c) => ({ ...row(c), embedding: c.embedding })), CHUNK_ROWS)) {
          await this.run(`UNWIND $rows AS r CREATE (:Chunk {${cols}, embedding: r.embedding})`, { rows: part });
        }
        for (const c of whole) await this.run(`CREATE (:Chunk {${cols.replaceAll("r.", "$")}, embedding: $embedding})`, { ...row(c), embedding: c.embedding });
      });
    });
  }

  deleteChunks(nodeId: string): Promise<number> {
    return this.serial(async () => {
      const rows = await this.run("MATCH (c:Chunk) WHERE c.node_id = $id RETURN count(*) AS n", { id: nodeId });
      const n = toNumber(rows[0]?.n) ?? 0;
      if (n > 0) await this.run("MATCH (c:Chunk) WHERE c.node_id = $id DELETE c", { id: nodeId });
      return n;
    });
  }

  getChunks(ids: string[]): Promise<StoredChunk[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.read(async (run) => {
      const rows = await run(
        "MATCH (c:Chunk) WHERE c.id IN $ids RETURN c.id AS id, c.node_id AS node_id, c.heading_path AS heading_path, c.text_ref AS text_ref, c.entity_ids AS entity_ids, c.entity_types AS entity_types, c.domains AS domains",
        { ids: [...new Set(ids)] },
      );
      return rows.map((r) => ({
        id: r.id as string,
        node_id: r.node_id as string,
        heading_path: (r.heading_path as string[] | null) ?? [],
        text_ref: (r.text_ref as string | null) ?? "",
        entity_ids: (r.entity_ids as string[] | null) ?? [],
        entity_types: (r.entity_types as string[] | null) ?? [],
        domains: (r.domains as string[] | null) ?? [],
      }));
    });
  }

  replaceNode(input: NodeInput): Promise<void> {
    return this.serial(async () => {
      const node = await this.normalize(input);
      const current = await this.run("MATCH (n:Node {id: $id}) RETURN n.kind AS kind, n.layer AS layer, n.type AS type", { id: node.id });
      const c = current[0];
      if (!c) throw new StoreError("not-found", `Node "${node.id}" does not exist.`);
      if (c.kind !== node.kind || c.layer !== node.layer || c.type !== node.type) {
        throw new StoreError("bad-input", `Node "${node.id}": its kind, layer and type cannot change (${String(c.kind)}, ${String(c.layer)}, ${String(c.type)}).`);
      }
      const typed = this.typedTableOf(node);
      const sets = (cols: Column[], prefix: string, alias: string) =>
        cols
          .filter((col) => col.name !== "id")
          .map((col) => {
            const p = `$${prefix}${col.name}`;
            const value = col.type === "TIMESTAMP" ? `timestamp(${p})` : col.type === "DATE" ? `date(${p})` : p;
            return `${alias}.${ident(col.name)} = ${value}`;
          })
          .join(", ");
      await this.transaction(async () => {
        if (typed) {
          const params = this.commonParams(node, "t_");
          const extraValues: Record<string, unknown> =
            node.kind === "note" ? { ...node.note } : node.kind === "source" ? { ...node.source } : { ...node.props };
          for (const col of typed.extra) params[`t_${col.name}`] = paramValue(col, extraValues[col.name]);
          await this.run(`MATCH (n:${ident(typed.table)} {id: $t_id}) SET ${sets([...NODE_COLUMNS, ...typed.extra], "t_", "n")}`, params);
        }
        const props =
          node.kind === "note" ? { ...node.props, ...node.note } : node.kind === "source" ? { ...node.props, ...node.source } : { ...node.props };
        const g = this.commonParams(node, "g_");
        g.g_props = JSON.stringify(props);
        g.g_aliases_text = (node.aliases ?? []).join(" ");
        const genericCols: Column[] = [...NODE_COLUMNS, { name: "props", type: "STRING" }, { name: "aliases_text", type: "STRING" }];
        // No embedding given: the node keeps the one it has (a rewrite must not drop its vector).
        if (node.embedding) g.g_embedding = node.embedding;
        await this.run(`MATCH (n:Node {id: $g_id}) SET ${sets(genericCols, "g_", "n")}${node.embedding ? ", n.embedding = $g_embedding" : ""}`, g);
      });
    });
  }

  private vectorLiteral(vector: number[]): string {
    if (vector.length !== this.plan.dimensions || !vector.every((x) => Number.isFinite(x))) {
      throw new StoreError("bad-input", `The query vector must have ${this.plan.dimensions} finite values.`);
    }
    return `[${vector.join(",")}]`;
  }

  nearestNodes(vector: number[], options: NearestOptions): Promise<Neighbour[]> {
    // A projected graph belongs to the connection that made it, so it is made, read and dropped on one.
    return this.read(async (run) => {
      const v = this.vectorLiteral(vector);
      const k = Math.max(1, Math.floor(options.k));
      const filters: string[] = [];
      const safe = (name: string, value: string) => {
        if (!/^[\p{L}\p{N}_.-]+$/u.test(value)) throw new StoreError("bad-input", `Filter ${name} "${value}" has characters that are not allowed.`);
        return `n.${name} = "${value}"`;
      };
      if (options.domain !== undefined) filters.push(safe("domain", options.domain));
      if (options.kind !== undefined) filters.push(safe("kind", options.kind));
      if (options.layer !== undefined) filters.push(safe("layer", options.layer));
      let target = "Node";
      if (filters.length > 0) {
        target = `vec_filter_${++this.projected}`;
        await run(`CALL PROJECT_GRAPH('${target}', {'Node': '${filters.join(" AND ")}'}, [])`);
      }
      try {
        const rows = await run(`CALL QUERY_VECTOR_INDEX('${target}', '${INDEX.nodeVector}', ${v}, ${k}) RETURN node.id AS id, distance ORDER BY distance, id`);
        return rows.map((r) => ({ id: r.id as string, distance: toNumber(r.distance) ?? 0 }));
      } finally {
        if (target !== "Node") await run(`CALL DROP_PROJECTED_GRAPH('${target}')`).catch(() => undefined);
      }
    });
  }

  nearestChunks(vector: number[], options: { k: number }): Promise<Neighbour[]> {
    return this.read(async (run) => {
      const rows = await run(
        `CALL QUERY_VECTOR_INDEX('Chunk', '${INDEX.chunkVector}', ${this.vectorLiteral(vector)}, ${Math.max(1, Math.floor(options.k))}) RETURN node.id AS id, distance ORDER BY distance, id`,
      );
      return rows.map((r) => ({ id: r.id as string, distance: toNumber(r.distance) ?? 0 }));
    });
  }

  textNodes(text: string, options: { k: number }): Promise<TextMatch[]> {
    return this.textSearch("Node", INDEX.nodeText, text, options.k);
  }

  textChunks(text: string, options: { k: number }): Promise<TextMatch[]> {
    return this.textSearch("Chunk", INDEX.chunkText, text, options.k);
  }

  private textSearch(table: string, index: string, text: string, kIn: number): Promise<TextMatch[]> {
    // Only letters, digits and single spaces reach the statement, so the literal needs no escaping.
    const words = text.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (words === "") return Promise.resolve([]);
    const k = Math.max(1, Math.floor(kIn));
    return this.read(async (run) => {
      const rows = await run(`CALL QUERY_FTS_INDEX('${table}', '${index}', '${words}') RETURN node.id AS id, score ORDER BY score DESC, id LIMIT ${k}`);
      return rows.map((r) => ({ id: r.id as string, score: toNumber(r.score) ?? 0 }));
    });
  }

  // --- named queries -----------------------------------------------------------------------

  atomic<T>(fn: () => Promise<T>): Promise<T> {
    if (this.inAtomic.getStore()) return fn();
    return this.serial(async () => {
      await this.run("BEGIN TRANSACTION");
      let out: T;
      try {
        out = await this.inAtomic.run(true, fn);
      } catch (e) {
        await this.run("ROLLBACK").catch(() => undefined);
        throw e;
      }
      await this.run("COMMIT");
      return out;
    });
  }

  readQuery(cypher: string, params: Params = {}): Promise<Row[]> {
    // A write transaction cannot be made read-only, so named queries stay outside `atomic`.
    if (this.inAtomic.getStore()) return Promise.reject(new StoreError("read-only", "A named query cannot run inside an atomic graph operation."));
    return this.read(async (run) => {
      await run("BEGIN TRANSACTION READ ONLY");
      let rows: Row[];
      try {
        rows = await run(cypher, params, true);
        await run("COMMIT");
      } catch (e) {
        await run("ROLLBACK").catch(() => undefined);
        const message = (e as Error).message;
        if (/read-only transaction/i.test(message)) throw new StoreError("read-only", `A named query may not write: ${message}`);
        throw e;
      }
      return rows.map((r) => plainRow(r));
    });
  }

  // --- introspection -----------------------------------------------------------------------

  tables(): Promise<{ node: string[]; rel: string[] }> {
    return this.read(async (run) => {
      const rows = await run("CALL show_tables() RETURN name, type");
      const pick = (t: string) => rows.filter((r) => r.type === t).map((r) => r.name as string).sort();
      return { node: pick("NODE"), rel: pick("REL") };
    });
  }

  indexes(): Promise<string[]> {
    return this.read(async (run) => {
      const rows = await run("CALL show_indexes() RETURN *");
      return rows.map((r) => (r["index name"] ?? r.index_name ?? r.name) as string).sort();
    });
  }

  // --- backups (FEAT-009) ---------------------------------------------------------------

  backup(dir: string, trigger: BackupTrigger): Promise<BackupManifest> {
    return this.serial(() => exportGraph((cypher) => this.run(cypher), dir, trigger), false);
  }

  async migrate(model: ModelLoadResult, options: { backupDir?: string } = {}): Promise<MigrationReport | undefined> {
    if (!model.valid) {
      const first = model.findings.find((f) => f.severity === "error");
      throw new StoreError("invalid-model", `The model is invalid${first ? `: ${first.message}` : "."}`);
    }
    let plan: SchemaPlan;
    try {
      plan = planSchema(model, this.plan.dimensions);
    } catch (e) {
      if (e instanceof SchemaError) throw new StoreError("schema-clash", e.message);
      throw e;
    }
    const report = await this.serial(async () => {
      if (plan.fingerprint === this.plan.fingerprint) {
        this.useModel(model);
        return undefined;
      }
      // The database closes for the rebuild; every other store call waits in the queue, and reads at the gate.
      const resumeReads = await this.pauseReads();
      await this.conn.close();
      await this.db.close();
      let migrated: MigrationReport | undefined;
      try {
        migrated = await migrateDatabase(this.stateDir, plan, { ...this.options, ...options });
      } finally {
        // Reopen what is live now: the new database, or the old one when the migration failed.
        const db = this.options.bufferPoolBytes ? new lbug.Database(join(this.stateDir, "db"), this.options.bufferPoolBytes) : new lbug.Database(join(this.stateDir, "db"));
        const conn = new lbug.Connection(db);
        try {
          await loadExtensions(conn, this.options);
        } catch (e) {
          await closeAll(conn, db);
          this.closed = true;
          this.release();
          resumeReads();
          throw e;
        }
        this.db = db;
        this.conn = conn;
        try {
          await this.openReaders();
        } finally {
          resumeReads();
        }
      }
      this.plan = plan;
      this.useModel(model);
      return migrated;
    });
    await this.refreshLabelsFor(labelsKey(model));
    return report;
  }

  close(): Promise<void> {
    if (this.closed) return Promise.resolve();
    const done = this.queue.then(async () => {
      const resumeReads = await this.pauseReads();
      resumeReads();
      await this.conn.close();
      await this.db.close();
      this.release();
    });
    this.closed = true;
    return done;
  }
}

/** Plain values for a query row: bigint to number, Date to ISO 8601, recursively. */
function plainValue(v: unknown): unknown {
  if (typeof v === "bigint") return Number(v);
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(plainValue);
  if (v !== null && typeof v === "object") return plainRow(v as Row);
  return v;
}

function plainRow(r: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(r)) out[k] = plainValue(v);
  return out;
}

type QueryResults = Awaited<ReturnType<InstanceType<typeof lbug.Connection>["query"]>>;

/**
 * Read all rows and close every result. A result left open when the database closes
 * crashed the process at exit in lbug 0.14.3, so no result may outlive this call.
 */
async function drain(result: QueryResults): Promise<Row[]> {
  const results = Array.isArray(result) ? result : [result];
  const rows: Row[] = [];
  try {
    for (const r of results) rows.push(...((await r.getAll()) as Row[]));
  } finally {
    for (const r of results) r.close();
  }
  return rows;
}

/** True when generic props hold the ignore mark. The mark is not a Note column. */
function genericIgnored(raw: unknown): boolean {
  if (typeof raw !== "string" || raw.length === 0) return false;
  return (JSON.parse(raw) as Record<string, unknown>).ignored === true;
}

/** How long the first open waits for the vendor's extension server (06 · Network). */
export const EXTENSION_INSTALL_TIMEOUT_MS = 60_000;

/** Reject with "no answer" after `ms`. The call itself cannot be cancelled. */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error(`no answer within ${Math.round(ms / 1000)} seconds`)), ms);
    timer.unref();
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Load the vector and full-text extensions on a connection, or throw StoreError("extension"). */
export async function loadExtensions(conn: InstanceType<typeof lbug.Connection>, options: OpenOptions = {}): Promise<void> {
  const extDir = options.extensionDir ?? defaultExtensionDir();
  for (const name of ["vector", "fts"] as const) {
    if (!extDir) {
      try {
        await within(runRaw(conn, `INSTALL ${name}`), options.installTimeoutMs ?? EXTENSION_INSTALL_TIMEOUT_MS);
      } catch (e) {
        throw new StoreError(
          "extension",
          `Could not download the ${name} extension from extension.ladybugdb.com: ${(e as Error).message}. ` +
            "Allow that server, or set CAI_LBUG_EXTENSION_DIR to a folder with local builds of the extensions.",
        );
      }
    }
    try {
      await runRaw(conn, extDir ? `LOAD EXTENSION ${quote(extensionPath(extDir, name))}` : `LOAD EXTENSION ${name}`);
    } catch (e) {
      throw new StoreError("extension", `Could not load the ${name} extension: ${(e as Error).message}`);
    }
  }
}

/**
 * Make the extensions usable on another connection of a database that loaded them already. The
 * database may hold them for every connection, in which case loading again reports so.
 */
async function attachExtensions(conn: Conn, options: OpenOptions): Promise<void> {
  const extDir = options.extensionDir ?? defaultExtensionDir();
  for (const name of ["vector", "fts"] as const) {
    try {
      await runRaw(conn, extDir ? `LOAD EXTENSION ${quote(extensionPath(extDir, name))}` : `LOAD EXTENSION ${name}`);
    } catch (e) {
      if (/already (been )?loaded/i.test((e as Error).message)) continue;
      throw new StoreError("extension", `Could not load the ${name} extension on a read connection: ${(e as Error).message}`);
    }
  }
}

export async function runRaw(conn: InstanceType<typeof lbug.Connection>, cypher: string, params?: Params): Promise<Row[]> {
  if (params) {
    const ps = await conn.prepare(cypher);
    if (!ps.isSuccess()) throw new Error(ps.getErrorMessage());
    return drain(await conn.execute(ps, params as never));
  }
  return drain(await conn.query(cypher));
}

/**
 * Open the graph database of the workspace in `workspaceDir` (`.state/db/`), creating its
 * schema from `model` when the database is new.
 */
export async function openStore(workspaceDir: string, model: ModelLoadResult, options: OpenOptions = {}): Promise<Store> {
  if (!model.valid) {
    const first = model.findings.find((f) => f.severity === "error");
    throw new StoreError("invalid-model", `The model is invalid${first ? `: ${first.message}` : "."}`);
  }
  let plan: SchemaPlan;
  try {
    plan = planSchema(model, options.dimensions ?? DEFAULT_DIMENSIONS);
  } catch (e) {
    if (e instanceof SchemaError) throw new StoreError("schema-clash", e.message);
    throw e;
  }

  const stateDir = join(resolve(workspaceDir), ".state");
  mkdirSync(stateDir, { recursive: true });
  const dbPath = join(stateDir, "db");
  const release = acquireLock(join(stateDir, "db.lock"));
  let db: InstanceType<typeof lbug.Database> | undefined;
  let conn: InstanceType<typeof lbug.Connection> | undefined;
  try {
    const isNew = !existsSync(dbPath);
    db = options.bufferPoolBytes ? new lbug.Database(dbPath, options.bufferPoolBytes) : new lbug.Database(dbPath);
    conn = new lbug.Connection(db);
    const c = conn;

    await loadExtensions(c, options);

    const tables = new Set((await runRaw(c, "CALL show_tables() RETURN name")).map((r) => r.name as string));
    if (isNew || tables.size === 0) {
      for (const statement of plan.statements) await runRaw(c, statement);
      await runRaw(c, "CREATE (:CaiSchema {key: $k, value: $v})", { k: "fingerprint", v: plan.fingerprint });
      await runRaw(c, "CREATE (:CaiSchema {key: $k, value: $v})", { k: "dimensions", v: String(plan.dimensions) });
      await runRaw(c, "CREATE (:CaiSchema {key: $k, value: $v})", { k: LABELS_KEY, v: labelsKey(model) });
      await runRaw(c, "CREATE (:CaiSchema {key: $k, value: $v})", { k: JSON_KEY, v: JSON.stringify([...jsonColumns(plan)].sort()) });
    } else {
      if (!tables.has("CaiSchema")) throw new StoreError("not-a-cai-database", `${dbPath} holds a database that cai did not create.`);
      const rows = await runRaw(c, "MATCH (s:CaiSchema) RETURN s.key AS key, s.value AS value");
      const meta = new Map(rows.map((r) => [r.key as string, r.value as string]));
      if (meta.get("fingerprint") !== plan.fingerprint) {
        const stored = meta.get("dimensions");
        const dims = stored && stored !== String(plan.dimensions);
        if (!options.migrate || dims) {
          const why = dims ? `embedding.dimensions changed from ${stored} to ${plan.dimensions}` : "the model's types, relations or properties changed";
          throw new StoreError("model-changed", `The database was built from a different model: ${why}.${dims ? "" : " Apply the model change to migrate it."}`);
        }
        await closeAll(conn, db);
        conn = undefined;
        db = undefined;
        const backupDir = options.migrate.backupDir?.();
        const report = await migrateDatabase(stateDir, plan, { ...options, ...(backupDir ? { backupDir } : {}) });
        db = options.bufferPoolBytes ? new lbug.Database(dbPath, options.bufferPoolBytes) : new lbug.Database(dbPath);
        conn = new lbug.Connection(db);
        await loadExtensions(conn, options);
        if (report) options.migrate.onMigrated?.(report);
      }
    }
    const store = new LadybugStore(db, conn, plan, model, release, stateDir, options);
    await store.openReaders();
    if (!isNew && tables.size > 0) {
      const key = labelsKey(model);
      const stored = (await runRaw(conn!, "MATCH (s:CaiSchema {key: $k}) RETURN s.value AS value", { k: LABELS_KEY }))[0]?.value;
      if (stored !== key) await store.refreshLabelsFor(key);
    }
    return store;
  } catch (e) {
    const closed = closeAll(conn, db).finally(release);
    // A download that timed out may still hold the connection: the lock stays until it closes.
    if (!(e instanceof StoreError && e.code === "extension")) await closed;
    throw e;
  }
}

/** Close a connection and its database, ignoring errors. */
export async function closeAll(conn?: InstanceType<typeof lbug.Connection>, db?: InstanceType<typeof lbug.Database>): Promise<void> {
  await conn?.close().catch(() => undefined);
  await db?.close().catch(() => undefined);
}

/** The WHERE clause of a proposals filter on `alias` (FEAT-060): items not in effect are left out by default. */
function proposalClause(alias: string, filter: ProposalFilter = "exclude"): string | undefined {
  if (filter === "include") return undefined;
  if (filter === "only") return `${alias}.status = '${PROPOSED}'`;
  return `(${alias}.status IS NULL OR NOT ${alias}.status IN [${NOT_IN_EFFECT.map((s) => `'${s}'`).join(", ")}])`;
}
