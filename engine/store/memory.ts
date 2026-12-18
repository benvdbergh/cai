// In-memory GraphStore and VectorStore for tests (04 · Storage architecture; target architecture § Testing).
// It keeps the same rules as the LadybugDB store for every call except `readQuery`, which runs Cypher
// and so needs the real database. `engine/store/contract.ts` holds the assertions both must pass.
// It does not import the database, so a test that uses only this store never loads the native module.
import { AsyncLocalStorage } from "node:async_hooks";
import type { EntityType, ModelLoadResult } from "../model/load.ts";
import {
  type Column,
  DEFAULT_DIMENSIONS,
  ENGINE_RELATIONS,
  INDEX,
  NOTE_COLUMNS,
  planSchema,
  SchemaError,
  type SchemaPlan,
  SOURCE_COLUMNS,
} from "./schema.ts";
import {
  type BackupManifest,
  type ChunkInput,
  type EdgeFilter,
  type EdgeInput,
  type EdgePatch,
  type GraphStore,
  type NearestOptions,
  type Neighbour,
  type NodeFilter,
  type NodeInput,
  type NodePatch,
  type MigrationReport,
  type NoteRow,
  type PriorityInput,
  NOT_IN_EFFECT,
  PROPOSED,
  type ProposalFilter,
  type ReadOptions,
  type Store,
  StoreError,
  type StoredChunk,
  type StoredEdge,
  type StoredNode,
  type TextMatch,
  type TypedEdgeRow,
  type TypedNodeRow,
  type UseCount,
  type VectorStore,
} from "./types.ts";

export interface MemoryStoreOptions {
  /** `embedding.dimensions`; the same default as the database. */
  dimensions?: number;
}

type Row = Record<string, unknown>;

interface NodeRecord {
  /** The common columns, as both the typed row and the generic row hold them. */
  common: Omit<StoredNode, "props">;
  /** Generic `props`. */
  props: Record<string, unknown>;
  /** The typed row's own columns (core only): typed properties, or the note's or source's columns. */
  typed?: Record<string, unknown>;
  embedding?: number[];
}

interface EdgeRecord {
  edge: Omit<StoredEdge, "props">;
  props: Record<string, unknown>;
  /** The relationship row's own columns (core only): `role` on DESCRIBES, `direction` on HAS_SOURCE. */
  typed?: Record<string, unknown>;
}

interface ChunkRecord {
  chunk: StoredChunk;
  terms: string | null;
  embedding?: number[];
}

interface Data {
  nodes: Map<string, NodeRecord>;
  edges: Map<string, EdgeRecord>;
  chunks: Map<string, ChunkRecord>;
}

const NODE_TIMESTAMPS = ["created_at", "last_modified", "last_seen"] as const;
const EDGE_TIMESTAMPS = ["valid_from", "valid_to", "recorded_at"] as const;
const PATCHABLE_NODE = [
  "type_label",
  "domain",
  "state",
  "title",
  "summary",
  "aliases",
  "confidence",
  "status",
  "evidence",
  "created_by",
  "created_at",
  "last_modified",
  "last_seen",
  "use_count",
  "priority",
] as const;
const PATCHABLE_EDGE = ["state", "confidence", "status", "valid_from", "valid_to", "evidence"] as const;

/** A timestamp as the database gives it back: ISO 8601 in UTC with milliseconds. */
function timestamp(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const d = new Date(v as string);
  if (Number.isNaN(d.getTime())) throw new StoreError("bad-input", `"${String(v)}" is not a timestamp.`);
  return d.toISOString();
}

function columnValue(col: Column, v: unknown): unknown {
  if (v === null || v === undefined) return undefined;
  if (col.json) return structuredClone(v);
  if (col.type === "TIMESTAMP") return timestamp(v);
  if (col.type === "DATE") return new Date(v as string).toISOString().slice(0, 10);
  return structuredClone(v);
}

/** Words for the naive full-text match: lowercased letters and digits. */
function words(text: string | null | undefined): string[] {
  if (!text) return [];
  return text.normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w !== "");
}

function cosineDistance(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  if (na === 0 || nb === 0) return 1;
  return 1 - dot / Math.sqrt(na * nb);
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

class MemoryStore implements Store, GraphStore, VectorStore {
  readonly graph: GraphStore = this;
  readonly vectors: VectorStore = this;
  private data: Data = { nodes: new Map(), edges: new Map(), chunks: new Map() };
  private queue: Promise<unknown> = Promise.resolve();
  private readonly inAtomic = new AsyncLocalStorage<true>();
  private closed = false;
  /** Bumped when a call that may write has ended, as on the database (B-5). */
  private version = 0;
  private plan: SchemaPlan;
  private model!: ModelLoadResult;
  private types!: Map<string, EntityType>;
  private hierarchyRelation!: Map<string, string>;
  private hierarchyRelations!: Set<string>;

  constructor(model: ModelLoadResult, plan: SchemaPlan) {
    this.plan = plan;
    this.useModel(model);
  }

  private useModel(model: ModelLoadResult): void {
    this.model = model;
    this.types = new Map(model.types.map((t) => [t.name, t]));
    this.hierarchyRelation = new Map(model.domains.filter((d) => d.hierarchy_relation).map((d) => [d.id, d.hierarchy_relation!]));
    this.hierarchyRelations = new Set(this.hierarchyRelation.values());
  }

  /** One call at a time, as on the database's single connection; calls inside `atomic` run directly. */
  private serial<T>(fn: () => T | Promise<T>): Promise<T> {
    if (this.inAtomic.getStore()) return Promise.resolve().then(fn);
    if (this.closed) return Promise.reject(new StoreError("closed", "The store is closed."));
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** `serial` for a call that may write: the graph version moves when it ends, whether it kept its writes or not. */
  private write<T>(fn: () => T | Promise<T>): Promise<T> {
    if (this.inAtomic.getStore()) return this.serial(fn);
    return this.serial(fn).finally(() => {
      this.version += 1;
    });
  }

  graphVersion(): number {
    return this.version;
  }

  /** Run `steps` so that a failure leaves no partial write behind (the database's transaction). */
  private transaction<T>(steps: () => T): T {
    if (this.inAtomic.getStore()) return steps();
    const before = this.snapshot();
    try {
      return steps();
    } catch (e) {
      this.data = before;
      throw e;
    }
  }

  private snapshot(): Data {
    return structuredClone(this.data);
  }

  // --- nodes -------------------------------------------------------------------------------

  private typedTable(kind: string, layer: string, type: string): string | undefined {
    if (layer === "working") return undefined;
    return kind === "note" ? "Note" : kind === "source" ? "Source" : type;
  }

  private typedColumns(table: string): Column[] {
    if (table === "Note") return NOTE_COLUMNS;
    if (table === "Source") return SOURCE_COLUMNS;
    return this.plan.propertyColumns.get(table) ?? [];
  }

  private normalize(node: NodeInput): NodeInput {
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
    return { ...node, type_label: this.entityTypeLabel(node.id, node.props, type), domain: type.domain };
  }

  private entityTypeLabel(id: string, props: Record<string, unknown> | undefined, type: EntityType): string {
    const rule = type.label_by;
    if (rule) {
      if (typeof rule.property === "string") {
        const raw = props?.[rule.property];
        if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") {
          const label = labelAt(rule.map, String(raw));
          if (label) return label;
        }
      }
      const relation = this.hierarchyRelation.get(type.domain);
      if (rule.hierarchy_level && relation) {
        const label = labelAt(rule.hierarchy_level, this.hierarchyDepth(id, relation));
        if (label) return label;
      }
    }
    return type.label;
  }

  /** Current baseline core hierarchy edges of `relation` (03 · Baseline and target). */
  private hierarchyEdges(relation: string): EdgeRecord[] {
    return [...this.data.edges.values()].filter(
      ({ edge: e }) =>
        e.type === relation && e.layer === "core" && e.valid_to === null && (e.status === null || !NOT_IN_EFFECT.includes(e.status)) && (e.state === null || e.state === "baseline"),
    );
  }

  private hierarchyDepth(id: string, relation: string): number {
    const edges = this.hierarchyEdges(relation);
    const seen = new Set<string>();
    let frontier = [id];
    let depth = 1;
    while (frontier.length > 0 && depth < 64) {
      const next: string[] = [];
      for (const nodeId of frontier) {
        if (seen.has(nodeId)) continue;
        seen.add(nodeId);
        const parents = edges.filter((r) => r.edge.from === nodeId && this.data.nodes.has(r.edge.to)).map((r) => r.edge.to);
        if (parents.length === 0) return depth;
        for (const p of parents) if (!seen.has(p)) next.push(p);
      }
      if (next.length === 0) return depth;
      frontier = next;
      depth += 1;
    }
    return depth;
  }

  private refreshHierarchyLabels(id: string, relation: string): void {
    const seen = new Set<string>();
    let frontier = [id];
    while (frontier.length > 0) {
      const next: string[] = [];
      for (const nodeId of frontier) {
        if (seen.has(nodeId)) continue;
        seen.add(nodeId);
        this.refreshLabel(nodeId);
        for (const r of this.hierarchyEdges(relation)) if (r.edge.to === nodeId && !seen.has(r.edge.from)) next.push(r.edge.from);
      }
      frontier = next;
    }
  }

  private refreshLabel(id: string): void {
    const rec = this.data.nodes.get(id);
    if (!rec || rec.common.kind !== "entity" || rec.common.layer !== "core") return;
    const type = this.types.get(rec.common.type);
    if (!type) return;
    rec.common.type_label = this.entityTypeLabel(id, rec.typed, type);
  }

  private common(node: NodeInput): Omit<StoredNode, "props"> {
    return {
      id: node.id,
      kind: node.kind,
      layer: node.layer,
      type: node.type!,
      type_label: node.type_label ?? null,
      domain: node.domain ?? null,
      state: node.state ?? null,
      title: node.title,
      summary: node.summary ?? null,
      aliases: [...(node.aliases ?? [])],
      confidence: node.confidence ?? null,
      status: node.status ?? null,
      evidence: [...(node.evidence ?? [])],
      created_by: node.created_by ?? null,
      created_at: timestamp(node.created_at),
      last_modified: timestamp(node.last_modified),
      last_seen: timestamp(node.last_seen),
      use_count: node.use_count ?? 0,
      priority: node.priority ?? null,
    };
  }

  private record(node: NodeInput, embedding: number[] | undefined): NodeRecord {
    const table = this.typedTable(node.kind, node.layer, node.type!);
    let typed: Record<string, unknown> | undefined;
    if (table) {
      const source: Record<string, unknown> = node.kind === "note" ? { ...node.note } : node.kind === "source" ? { ...node.source } : { ...node.props };
      typed = {};
      for (const c of this.typedColumns(table)) {
        const v = columnValue(c, source[c.name]);
        if (v !== undefined) typed[c.name] = v;
      }
    }
    const props = node.kind === "note" ? { ...node.props, ...node.note } : node.kind === "source" ? { ...node.props, ...node.source } : { ...node.props };
    return { common: this.common(node), props: structuredClone(props), typed, embedding: embedding ? [...embedding] : undefined };
  }

  writeNode(input: NodeInput): Promise<void> {
    return this.write(() => {
      const node = this.normalize(input);
      if (this.data.nodes.has(node.id)) throw new StoreError("duplicate-id", `Node "${node.id}" already exists.`);
      this.data.nodes.set(node.id, this.record(node, node.embedding));
    });
  }

  replaceNode(input: NodeInput): Promise<void> {
    return this.write(() => {
      const node = this.normalize(input);
      const current = this.data.nodes.get(node.id);
      if (!current) throw new StoreError("not-found", `Node "${node.id}" does not exist.`);
      const c = current.common;
      if (c.kind !== node.kind || c.layer !== node.layer || c.type !== node.type) {
        throw new StoreError("bad-input", `Node "${node.id}": its kind, layer and type cannot change (${c.kind}, ${c.layer}, ${c.type}).`);
      }
      this.data.nodes.set(node.id, this.record(node, node.embedding ?? current.embedding));
    });
  }

  private stored(rec: NodeRecord, props: Record<string, unknown>): StoredNode {
    return structuredClone({ ...rec.common, props });
  }

  getNode(id: string): Promise<StoredNode | undefined> {
    return this.serial(() => {
      const rec = this.data.nodes.get(id);
      return rec ? this.stored(rec, rec.props) : undefined;
    });
  }

  getNodes(ids: string[]): Promise<StoredNode[]> {
    return this.serial(() => {
      const out: StoredNode[] = [];
      for (const id of new Set(ids)) {
        const rec = this.data.nodes.get(id);
        if (rec) out.push(this.stored(rec, rec.props));
      }
      return out;
    });
  }

  getTypedNode(id: string): Promise<StoredNode | undefined> {
    return this.serial(() => {
      const rec = this.data.nodes.get(id);
      if (!rec || !rec.typed) return undefined;
      const node = this.stored(rec, rec.typed);
      if (rec.props.ignored === true) node.props.ignored = true;
      return node;
    });
  }

  updateNode(id: string, patch: NodePatch): Promise<void> {
    return this.write(() => {
      const rec = this.data.nodes.get(id);
      if (!rec) throw new StoreError("not-found", `Node "${id}" does not exist.`);
      if (patch.confidence !== undefined && patch.confidence !== null && !(patch.confidence >= 0 && patch.confidence <= 1)) throw new StoreError("bad-input", `Node "${id}": confidence must be from 0 to 1.`);
      const typedTable = this.typedTable(rec.common.kind, rec.common.layer, rec.common.type);
      if (patch.props && rec.common.kind === "entity" && typedTable) {
        const declared = new Set((this.plan.propertyColumns.get(typedTable) ?? []).map((c) => c.name));
        const clash = Object.keys(patch.props).filter((k) => declared.has(k));
        if (clash.length > 0) throw new StoreError("bad-input", `Node "${id}": ${clash.join(", ")} are typed properties, not engine props.`);
      }
      this.transaction(() => {
        const values = patch as Record<string, unknown>;
        const common = rec.common as unknown as Record<string, unknown>;
        for (const k of PATCHABLE_NODE) {
          if (!(k in values) || values[k] === undefined) continue;
          const v = values[k];
          common[k] = v === null ? null : (NODE_TIMESTAMPS as readonly string[]).includes(k) ? timestamp(v) : structuredClone(v);
        }
        if (common.aliases === null) common.aliases = [];
        if (common.evidence === null) common.evidence = [];
        if (common.use_count === null) common.use_count = 0;
        if (patch.props) rec.props = { ...rec.props, ...structuredClone(patch.props) };
      });
    });
  }

  countUse(id: string, lastSeen: string): Promise<number> {
    return this.write(() => {
      const rec = this.data.nodes.get(id);
      if (!rec) throw new StoreError("not-found", `Node "${id}" does not exist.`);
      rec.common.use_count = (rec.common.use_count ?? 0) + 1;
      rec.common.last_seen = timestamp(lastSeen);
      return rec.common.use_count;
    });
  }

  countUses(uses: UseCount[]): Promise<PriorityInput[]> {
    return this.write(() => {
      // One row per node: counts add up, the latest time wins.
      const merged = new Map<string, { n: number; at: string }>();
      for (const u of uses) {
        if (!Number.isInteger(u.count) || u.count < 1) throw new StoreError("bad-input", `Node "${u.id}": a use count must be a whole number of 1 or more.`);
        const at = timestamp(u.last_seen)!;
        const prev = merged.get(u.id);
        merged.set(u.id, prev ? { n: prev.n + u.count, at: prev.at > at ? prev.at : at } : { n: u.count, at });
      }
      const out: PriorityInput[] = [];
      for (const [id, { n, at }] of merged) {
        const rec = this.data.nodes.get(id);
        if (!rec) continue;
        rec.common.use_count = (rec.common.use_count ?? 0) + n;
        rec.common.last_seen = at;
        out.push(priorityInput(rec));
      }
      return out;
    });
  }

  priorityInputs(ids?: string[]): Promise<PriorityInput[]> {
    return this.serial(() => {
      const recs = ids ? [...new Set(ids)].map((id) => this.data.nodes.get(id)).filter((r): r is NodeRecord => r !== undefined) : [...this.data.nodes.values()];
      return recs.map(priorityInput).sort(byId);
    });
  }

  setPriorities(rows: { id: string; priority: number }[]): Promise<void> {
    return this.write(() => {
      for (const r of rows) if (!Number.isFinite(r.priority)) throw new StoreError("bad-input", `Node "${r.id}": priority must be a finite number.`);
      for (const r of rows) {
        const rec = this.data.nodes.get(r.id);
        if (rec) rec.common.priority = r.priority;
      }
    });
  }

  findNodes(filter: NodeFilter, options: ReadOptions = {}): Promise<StoredNode[]> {
    return this.serial(() => {
      const name = filter.name?.trim().toLowerCase();
      const out: StoredNode[] = [];
      for (const rec of this.data.nodes.values()) {
        const n = rec.common;
        if (filter.layer && n.layer !== filter.layer) continue;
        if (filter.kind && n.kind !== filter.kind) continue;
        if (filter.type !== undefined && n.type !== filter.type) continue;
        if (filter.state && n.state !== filter.state) continue;
        if (filter.excludeState && n.state === filter.excludeState) continue;
        if (name !== undefined && n.title.toLowerCase() !== name && !n.aliases.some((a) => a.toLowerCase() === name)) continue;
        if (filter.excludeStatus && filter.excludeStatus.length > 0 && n.status !== null && filter.excludeStatus.includes(n.status)) continue;
        if (!proposalMatches(n.status, filter.proposals)) continue;
        if (filter.unlinked && this.isLinked(n.id)) continue;
        if (filter.propsContainsAny && filter.propsContainsAny.length > 0) {
          const text = JSON.stringify(rec.props);
          if (!filter.propsContainsAny.some((t) => text.includes(t))) continue;
        }
        out.push(this.stored(rec, options.props === false ? {} : rec.props));
      }
      return out.sort(byId);
    });
  }

  /** True when the node has a current, non-rejected outgoing core DESCRIBES edge. */
  private isLinked(id: string): boolean {
    for (const { edge: e } of this.data.edges.values()) {
      if (e.from === id && e.type === "DESCRIBES" && e.layer === "core" && e.valid_to === null && (e.status === null || !NOT_IN_EFFECT.includes(e.status)) && this.data.nodes.has(e.to)) return true;
    }
    return false;
  }

  // --- edges -------------------------------------------------------------------------------

  writeEdge(edge: EdgeInput): Promise<void> {
    return this.write(() => {
      if (!edge.id || !edge.type || !edge.from || !edge.to) throw new StoreError("bad-input", "An edge needs an id, a type, and from and to node IDs.");
      if (this.data.edges.has(edge.id)) throw new StoreError("duplicate-id", `Edge "${edge.id}" already exists.`);
      const from = this.data.nodes.get(edge.from);
      const to = this.data.nodes.get(edge.to);
      if (!from || !to) throw new StoreError("not-found", `Edge "${edge.id}": node "${!from ? edge.from : edge.to}" does not exist.`);
      let typed: Record<string, unknown> | undefined;
      if (edge.layer === "core") {
        const pairs = this.plan.pairs.get(edge.type);
        if (!pairs) throw new StoreError("unknown-type", `Edge "${edge.id}": relation "${edge.type}" is not in the catalog.`);
        const fromTable = this.typedTable(from.common.kind, from.common.layer, from.common.type) ?? "";
        const toTable = this.typedTable(to.common.kind, to.common.layer, to.common.type) ?? "";
        if (!pairs.some(([f, t]) => f === fromTable && t === toTable)) {
          throw new StoreError(
            "endpoint-not-allowed",
            `Edge "${edge.id}": ${edge.type} does not allow ${fromTable || "a working node"} to ${toTable || "a working node"}.`,
          );
        }
        typed = {};
        if (edge.type === "DESCRIBES" && edge.props?.role != null) typed.role = edge.props.role;
        if (edge.type === "HAS_SOURCE" && edge.props?.direction != null) typed.direction = edge.props.direction;
      }
      const recorded = timestamp(edge.recorded_at ?? new Date().toISOString());
      this.transaction(() => {
        this.data.edges.set(edge.id, {
          edge: {
            id: edge.id,
            type: edge.type,
            from: edge.from,
            to: edge.to,
            layer: edge.layer,
            state: edge.state ?? null,
            confidence: edge.confidence ?? null,
            status: edge.status ?? null,
            valid_from: timestamp(edge.valid_from) ?? recorded,
            valid_to: timestamp(edge.valid_to),
            recorded_at: recorded,
            evidence: [...(edge.evidence ?? [])],
            created_by: edge.created_by ?? null,
          },
          props: structuredClone(edge.props ?? {}),
          typed,
        });
        if (edge.layer === "core" && this.hierarchyRelations.has(edge.type)) this.refreshHierarchyLabels(edge.from, edge.type);
      });
    });
  }

  getEdge(id: string): Promise<StoredEdge | undefined> {
    return this.serial(() => {
      const rec = this.data.edges.get(id);
      return rec ? structuredClone({ ...rec.edge, props: rec.props }) : undefined;
    });
  }

  getTypedEdge(id: string): Promise<StoredEdge | undefined> {
    return this.serial(() => {
      const rec = this.data.edges.get(id);
      if (!rec || !rec.typed) return undefined;
      return structuredClone({ ...rec.edge, props: rec.typed });
    });
  }

  updateEdge(id: string, patch: EdgePatch): Promise<void> {
    return this.write(() => {
      const rec = this.data.edges.get(id);
      if (!rec) throw new StoreError("not-found", `Edge "${id}" does not exist.`);
      if (patch.confidence !== undefined && patch.confidence !== null && !(patch.confidence >= 0 && patch.confidence <= 1)) throw new StoreError("bad-input", `Edge "${id}": confidence must be from 0 to 1.`);
      this.transaction(() => {
        const values = patch as Record<string, unknown>;
        const e = rec.edge as unknown as Record<string, unknown>;
        for (const k of PATCHABLE_EDGE) {
          if (!(k in values) || values[k] === undefined) continue;
          const v = values[k];
          e[k] = v === null ? null : (EDGE_TIMESTAMPS as readonly string[]).includes(k) ? timestamp(v) : structuredClone(v);
        }
        if (e.evidence === null) e.evidence = [];
        if (patch.props) rec.props = { ...rec.props, ...structuredClone(patch.props) };
        // The relationship row's own columns follow their props: role on DESCRIBES, direction on HAS_SOURCE.
        const own = rec.edge.type === "DESCRIBES" ? "role" : rec.edge.type === "HAS_SOURCE" ? "direction" : undefined;
        if (patch.props && rec.typed && own && patch.props[own] !== undefined) {
          if (patch.props[own] === null) delete rec.typed[own];
          else rec.typed[own] = patch.props[own];
        }
        const moves = patch.valid_to !== undefined || patch.status !== undefined || patch.state !== undefined;
        if (rec.edge.layer === "core" && moves && this.hierarchyRelations.has(rec.edge.type)) this.refreshHierarchyLabels(rec.edge.from, rec.edge.type);
      });
    });
  }

  deleteEdge(id: string): Promise<void> {
    return this.write(() => {
      const rec = this.data.edges.get(id);
      if (!rec) throw new StoreError("not-found", `Edge "${id}" does not exist.`);
      this.transaction(() => {
        this.data.edges.delete(id);
        if (rec.edge.layer === "core" && this.hierarchyRelations.has(rec.edge.type)) this.refreshHierarchyLabels(rec.edge.from, rec.edge.type);
      });
    });
  }

  deleteNode(id: string): Promise<void> {
    return this.write(() => {
      if (!this.data.nodes.has(id)) throw new StoreError("not-found", `Node "${id}" does not exist.`);
      this.transaction(() => {
        for (const [eid, rec] of this.data.edges) if (rec.edge.from === id || rec.edge.to === id) this.data.edges.delete(eid);
        for (const [cid, rec] of this.data.chunks) if (rec.chunk.node_id === id) this.data.chunks.delete(cid);
        this.data.nodes.delete(id);
      });
    });
  }

  findEdges(filter: EdgeFilter, options: ReadOptions = {}): Promise<StoredEdge[]> {
    return this.serial(() => {
      const out: StoredEdge[] = [];
      for (const rec of this.data.edges.values()) {
        const e = rec.edge;
        if (filter.from !== undefined && e.from !== filter.from) continue;
        if (filter.to !== undefined && e.to !== filter.to) continue;
        if (filter.type !== undefined && e.type !== filter.type) continue;
        if (filter.layer !== undefined && e.layer !== filter.layer) continue;
        if (filter.state !== undefined && e.state !== filter.state) continue;
        if (filter.types && !filter.types.includes(e.type)) continue;
        if (filter.excludeTypes && filter.excludeTypes.includes(e.type)) continue;
        if (filter.excludeState && e.state === filter.excludeState) continue;
        if (filter.fromKind && this.data.nodes.get(e.from)?.common.kind !== filter.fromKind) continue;
        if (filter.toKind && this.data.nodes.get(e.to)?.common.kind !== filter.toKind) continue;
        if (filter.current && e.valid_to !== null) continue;
        if (filter.excludeStatus && filter.excludeStatus.length > 0 && e.status !== null && filter.excludeStatus.includes(e.status)) continue;
        if (!proposalMatches(e.status, filter.proposals)) continue;
        if (filter.belowConfidence !== undefined && !(e.confidence === null || e.confidence < filter.belowConfidence)) continue;
        if (filter.minConfidence !== undefined && !(e.confidence !== null && e.confidence >= filter.minConfidence)) continue;
        out.push(structuredClone({ ...e, props: options.props === false ? {} : rec.props }));
      }
      return out.sort(byId);
    });
  }

  listNotes(filter: { path?: string } = {}): Promise<NoteRow[]> {
    return this.serial(() => {
      const out: NoteRow[] = [];
      for (const rec of this.data.nodes.values()) {
        if (rec.common.kind !== "note" || !rec.typed) continue;
        const path = (rec.typed.path as string | undefined) ?? null;
        if (filter.path !== undefined && path !== filter.path) continue;
        out.push({ id: rec.common.id, path, status: rec.common.status });
      }
      return out.sort(byId);
    });
  }

  typedNodeRows(table: string): Promise<TypedNodeRow[]> {
    return this.serial(() => {
      const out: TypedNodeRow[] = [];
      for (const { common: n, typed } of this.data.nodes.values()) {
        if (!typed || this.typedTable(n.kind, n.layer, n.type) !== table) continue;
        out.push({ id: n.id, title: n.title, status: n.status, state: n.state, domain: n.domain });
      }
      return out.sort(byId);
    });
  }

  typedEdgeRows(relation: string): Promise<TypedEdgeRow[]> {
    return this.serial(() => {
      const out: TypedEdgeRow[] = [];
      for (const { edge: e, typed } of this.data.edges.values()) {
        if (!typed || e.type !== relation) continue;
        out.push({ id: e.id, from: e.from, to: e.to, status: e.status, state: e.state, valid_to: e.valid_to });
      }
      return out.sort(byId);
    });
  }

  // --- chunks and vectors ------------------------------------------------------------------

  writeChunk(chunk: ChunkInput): Promise<void> {
    return this.write(() => this.addChunks([chunk]));
  }

  writeChunks(chunks: ChunkInput[]): Promise<void> {
    return this.write(() => this.addChunks(chunks));
  }

  /** Check every chunk first, so a refused batch writes nothing. */
  private addChunks(chunks: ChunkInput[]): void {
    const ids = new Set<string>();
    for (const chunk of chunks) {
      if (!chunk.id || !chunk.node_id) throw new StoreError("bad-input", "A chunk needs an id and a node_id.");
      if (chunk.embedding && chunk.embedding.length !== this.plan.dimensions) {
        throw new StoreError("bad-input", `Chunk "${chunk.id}": the embedding has ${chunk.embedding.length} values; this database uses ${this.plan.dimensions}.`);
      }
      if (this.data.chunks.has(chunk.id) || ids.has(chunk.id)) throw new StoreError("duplicate-id", `Chunk "${chunk.id}" already exists.`);
      ids.add(chunk.id);
    }
    for (const chunk of chunks) {
      this.data.chunks.set(chunk.id, {
        chunk: {
          id: chunk.id,
          node_id: chunk.node_id,
          heading_path: [...(chunk.heading_path ?? [])],
          text_ref: chunk.text_ref ?? "",
          entity_ids: [...(chunk.entity_ids ?? [])],
          entity_types: [...(chunk.entity_types ?? [])],
          domains: [...(chunk.domains ?? [])],
        },
        terms: chunk.terms ?? null,
        embedding: chunk.embedding ? [...chunk.embedding] : undefined,
      });
    }
  }

  deleteChunks(nodeId: string): Promise<number> {
    return this.write(() => {
      let n = 0;
      for (const [id, rec] of this.data.chunks) {
        if (rec.chunk.node_id !== nodeId) continue;
        this.data.chunks.delete(id);
        n += 1;
      }
      return n;
    });
  }

  getChunks(ids: string[]): Promise<StoredChunk[]> {
    return this.serial(() => {
      const out: StoredChunk[] = [];
      for (const id of new Set(ids)) {
        const rec = this.data.chunks.get(id);
        if (rec) out.push(structuredClone(rec.chunk));
      }
      return out;
    });
  }

  private checkVector(vector: number[]): void {
    if (vector.length !== this.plan.dimensions || !vector.every((x) => Number.isFinite(x))) {
      throw new StoreError("bad-input", `The query vector must have ${this.plan.dimensions} finite values.`);
    }
  }

  private nearest(vector: number[], k: number, candidates: Iterable<[string, number[] | undefined]>): Neighbour[] {
    const out: Neighbour[] = [];
    for (const [id, embedding] of candidates) if (embedding) out.push({ id, distance: cosineDistance(vector, embedding) });
    out.sort((a, b) => a.distance - b.distance || byId(a, b));
    return out.slice(0, Math.max(1, Math.floor(k)));
  }

  nearestNodes(vector: number[], options: NearestOptions): Promise<Neighbour[]> {
    return this.serial(() => {
      this.checkVector(vector);
      for (const [name, value] of [["domain", options.domain], ["kind", options.kind], ["layer", options.layer]] as const) {
        if (value !== undefined && !/^[\p{L}\p{N}_.-]+$/u.test(value)) throw new StoreError("bad-input", `Filter ${name} "${value}" has characters that are not allowed.`);
      }
      const candidates = [...this.data.nodes.values()]
        .filter(({ common: n }) => (options.domain === undefined || n.domain === options.domain) && (options.kind === undefined || n.kind === options.kind) && (options.layer === undefined || n.layer === options.layer))
        .map((r): [string, number[] | undefined] => [r.common.id, r.embedding]);
      return this.nearest(vector, options.k, candidates);
    });
  }

  nearestChunks(vector: number[], options: { k: number }): Promise<Neighbour[]> {
    return this.serial(() => {
      this.checkVector(vector);
      return this.nearest(vector, options.k, [...this.data.chunks.values()].map((r): [string, number[] | undefined] => [r.chunk.id, r.embedding]));
    });
  }

  textNodes(text: string, options: { k: number }): Promise<TextMatch[]> {
    return this.serial(() =>
      this.textSearch(text, options.k, [...this.data.nodes.values()].map((r) => [r.common.id, [r.common.title, r.common.summary ?? "", r.common.aliases.join(" ")].join(" ")])),
    );
  }

  textChunks(text: string, options: { k: number }): Promise<TextMatch[]> {
    return this.serial(() => this.textSearch(text, options.k, [...this.data.chunks.values()].map((r) => [r.chunk.id, r.terms ?? ""])));
  }

  /**
   * A naive stand-in for BM25: the score counts query words found in the document, weighted by how
   * rare each word is. It keeps the database's contract (any match scores above 0, best first, at
   * most `k`), not its numbers. The database also stems words; this store matches them exactly.
   */
  private textSearch(text: string, kIn: number, docs: [string, string][]): TextMatch[] {
    const query = [...new Set(words(text))];
    if (query.length === 0) return [];
    const tokenized = docs.map(([id, body]) => [id, new Set(words(body))] as const);
    const df = new Map(query.map((w) => [w, tokenized.filter(([, ws]) => ws.has(w)).length]));
    const out: TextMatch[] = [];
    for (const [id, ws] of tokenized) {
      let score = 0;
      for (const w of query) if (ws.has(w)) score += Math.log(1 + tokenized.length / df.get(w)!);
      if (score > 0) out.push({ id, score });
    }
    out.sort((a, b) => b.score - a.score || byId(a, b));
    return out.slice(0, Math.max(1, Math.floor(kIn)));
  }

  // --- transactions, queries and introspection --------------------------------------------

  atomic<T>(fn: () => Promise<T>): Promise<T> {
    if (this.inAtomic.getStore()) return fn();
    return this.write(async () => {
      const before = this.snapshot();
      try {
        return await this.inAtomic.run(true, fn);
      } catch (e) {
        this.data = before;
        throw e;
      }
    });
  }

  readQuery(_cypher: string, _params?: Record<string, unknown>): Promise<Row[]> {
    if (this.inAtomic.getStore()) return Promise.reject(new StoreError("read-only", "A named query cannot run inside an atomic graph operation."));
    return Promise.reject(
      new Error("The in-memory store cannot run Cypher. Tests of named queries and other readQuery callers open the LadybugDB store (openTestGraph({ store: \"ladybug\" }))."),
    );
  }

  tables(): Promise<{ node: string[]; rel: string[] }> {
    return this.serial(() => ({
      node: [...this.model.types.map((t) => t.name), "Note", "Source", "Node", "Chunk", "CaiSchema"].sort(),
      rel: [...this.model.relations.map((r) => r.type), ...(this.model.types.length > 0 ? ENGINE_RELATIONS : []), "Edge"].sort(),
    }));
  }

  indexes(): Promise<string[]> {
    return this.serial(() => Object.values(INDEX).sort());
  }

  backup(_dir: string): Promise<BackupManifest> {
    return Promise.reject(new Error("The in-memory store has no backup. Backup tests open the LadybugDB store."));
  }

  async migrate(model: ModelLoadResult): Promise<MigrationReport | undefined> {
    const plan = planFor(model, this.plan.dimensions);
    return this.serial(() => {
      if (plan.fingerprint !== this.plan.fingerprint) {
        throw new Error("The in-memory store does not migrate between schemas. Migration tests open the LadybugDB store.");
      }
      this.useModel(model);
      return undefined;
    });
  }

  close(): Promise<void> {
    if (this.closed) return Promise.resolve();
    this.closed = true;
    return this.queue.then(() => undefined);
  }
}

function priorityInput(rec: NodeRecord): PriorityInput {
  const n = rec.common;
  return { id: n.id, layer: n.layer, last_seen: n.last_seen, last_modified: n.last_modified, use_count: n.use_count, priority: n.priority };
}

function labelAt(map: unknown, key: string | number): string | undefined {
  if (typeof map !== "object" || map === null || Array.isArray(map)) return undefined;
  const value = (map as Record<string, unknown>)[String(key)];
  return typeof value === "string" && value !== "" ? value : undefined;
}

function planFor(model: ModelLoadResult, dimensions: number): SchemaPlan {
  if (!model.valid) {
    const first = model.findings.find((f) => f.severity === "error");
    throw new StoreError("invalid-model", `The model is invalid${first ? `: ${first.message}` : "."}`);
  }
  try {
    return planSchema(model, dimensions);
  } catch (e) {
    if (e instanceof SchemaError) throw new StoreError("schema-clash", e.message);
    throw e;
  }
}

/**
 * An empty in-memory store for `model`, for tests. It refuses what the database refuses (an invalid
 * model, a schema clash, undeclared types and properties, endpoints the catalog does not allow) and
 * keeps writes atomic, but has no files, lock, backup, migration or Cypher (`readQuery`).
 */
export function openMemoryStore(model: ModelLoadResult, options: MemoryStoreOptions = {}): Promise<Store> {
  try {
    return Promise.resolve(new MemoryStore(model, planFor(model, options.dimensions ?? DEFAULT_DIMENSIONS)));
  } catch (e) {
    return Promise.reject(e);
  }
}

/** True when an item with `status` passes a proposals filter (FEAT-060): items not in effect are left out by default. */
function proposalMatches(status: string | null, filter: ProposalFilter = "exclude"): boolean {
  if (filter === "include") return true;
  return filter === "only" ? status === PROPOSED : status === null || !NOT_IN_EFFECT.includes(status);
}
