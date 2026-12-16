// GraphStore and VectorStore (blueprint/04-architecture.md § Storage architecture; FEAT-003).
// Code outside engine/store/ uses only these interfaces, never the database itself.
import type { ModelLoadResult } from "../model/load.ts";
import { EngineError, type ErrorCode } from "../errors.ts";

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

export type NodeKind = "entity" | "note" | "source";
export type Layer = "core" | "working";
export type State = "baseline" | "target";

/** Timestamps are ISO 8601 strings. */
export interface NodeInput {
  id: string;
  kind: NodeKind;
  layer: Layer;
  /** Entity type name for a core entity; a free-form label for a working node; ignored for notes and sources. */
  type?: string;
  type_label?: string;
  /** Derived from the type for core entities; given by the caller for notes and working nodes. */
  domain?: string;
  state?: State;
  title: string;
  summary?: string;
  aliases?: string[];
  confidence?: number;
  status?: string;
  evidence?: string[];
  created_by?: string;
  created_at?: string;
  last_modified?: string;
  last_seen?: string;
  use_count?: number;
  priority?: number;
  /** Type-specific properties: columns of the type's table for a core entity; `props` only for others. */
  props?: Record<string, unknown>;
  embedding?: number[];
  note?: { path: string; content_hash?: string; note_kind?: string; front_matter?: Record<string, unknown> };
  source?: { source_kind: string; locator: string; content_hash?: string; last_synced?: string };
}

export interface StoredNode {
  id: string;
  kind: NodeKind;
  layer: Layer;
  type: string;
  type_label: string | null;
  domain: string | null;
  state: State | null;
  title: string;
  summary: string | null;
  aliases: string[];
  confidence: number | null;
  status: string | null;
  evidence: string[];
  created_by: string | null;
  created_at: string | null;
  last_modified: string | null;
  last_seen: string | null;
  use_count: number;
  priority: number | null;
  props: Record<string, unknown>;
}

export interface EdgeInput {
  id: string;
  /** A catalog relation, DESCRIBES or HAS_SOURCE for a core edge; free-form for a working edge. */
  type: string;
  from: string;
  to: string;
  layer: Layer;
  state?: State;
  confidence?: number;
  status?: string;
  valid_from?: string;
  valid_to?: string;
  recorded_at?: string;
  evidence?: string[];
  created_by?: string;
  /** `role` on DESCRIBES and `direction` on HAS_SOURCE; anything else is kept in the generic row only. */
  props?: Record<string, unknown>;
}

export interface StoredEdge {
  id: string;
  type: string;
  from: string;
  to: string;
  layer: Layer;
  state: State | null;
  confidence: number | null;
  status: string | null;
  valid_from: string | null;
  valid_to: string | null;
  recorded_at: string | null;
  evidence: string[];
  created_by: string | null;
  props: Record<string, unknown>;
}

/** Fields an update may change on a node (FEAT-010, FEAT-011, FEAT-012). */
export interface NodePatch {
  state?: State | null;
  status?: string;
  /** null clears it: the item is unrated (FEAT-070). */
  confidence?: number | null;
  aliases?: string[];
  evidence?: string[];
  last_modified?: string;
  last_seen?: string;
  use_count?: number;
  priority?: number;
  /** Merged into the generic row's `props`; for a core entity, keys must not be declared properties. */
  props?: Record<string, unknown>;
  /** Domain id. Reassign writes this column (01 · Review queue). */
  domain?: string;
}

/** Fields an update may change on an edge (FEAT-010, FEAT-011). */
export interface EdgePatch {
  state?: State;
  /** null clears it: the edge is unrated (FEAT-070). */
  confidence?: number | null;
  status?: string | null;
  valid_from?: string;
  valid_to?: string | null;
  evidence?: string[];
  /** Merged into the generic row's `props`. */
  props?: Record<string, unknown>;
}

/** The status of a proposed node or edge: a suggestion that waits for a person (FEAT-060). */
export const PROPOSED = "proposed";
/** The status of a proposal a person rejected; kept as a record (FEAT-060). Also a rejected edge from before FEAT-060. */
export const REJECTED = "rejected";
/** The status of a kept previous version of a node or edge that an accepted change replaced (FEAT-060). */
export const SUPERSEDED = "superseded";
/** Statuses of items that are not in effect: default reads leave them out (FEAT-060). */
export const NOT_IN_EFFECT: readonly string[] = [PROPOSED, REJECTED, SUPERSEDED];
/**
 * Which items that are not in effect a read returns (FEAT-060). `exclude` (the default) leaves out
 * proposed, rejected and superseded items; `include` returns them all; `only` returns open proposals only.
 */
export type ProposalFilter = "exclude" | "include" | "only";

export interface EdgeFilter {
  from?: string;
  to?: string;
  type?: string;
  layer?: Layer;
  state?: State;
  /** True: only edges with an empty `valid_to`. */
  current?: boolean;
  /** Leave out edges with these statuses. */
  excludeStatus?: string[];
  /** Only edges with null confidence or confidence strictly below this value. */
  belowConfidence?: number;
  /** Proposed, rejected and superseded edges (FEAT-060): left out by default, kept with `include`; `only` returns open proposals. */
  proposals?: ProposalFilter;
  /** Only edges with numeric confidence at or above this value. */
  minConfidence?: number;
  /** Only edges of these relations. */
  types?: string[];
  /** Leave out edges of these relations. */
  excludeTypes?: string[];
  /** Leave out edges in this state; edges with no state stay. */
  excludeState?: State;
  /** Only edges whose from node, or to node, is of this kind. */
  fromKind?: NodeKind;
  toKind?: NodeKind;
}

/** A note as the Note table holds it (FEAT-013). */
export interface NoteRow {
  id: string;
  path: string | null;
  status: string | null;
}

/** The common columns of a typed row, as the projection-in-sync check compares them (01 · Health checks). */
export interface TypedNodeRow {
  id: string;
  title: string | null;
  status: string | null;
  state: string | null;
  domain: string | null;
}

export interface TypedEdgeRow {
  id: string;
  from: string;
  to: string;
  status: string | null;
  state: string | null;
  valid_to: string | null;
}

export interface NodeFilter {
  layer?: Layer;
  kind?: NodeKind;
  /** Exact `type`: an entity type, a working label, `Note` or `Source`. */
  type?: string;
  state?: State;
  /** Leave out nodes in this state; nodes with no state stay. */
  excludeState?: State;
  /** Case-insensitive exact match on the title or one of the aliases. */
  name?: string;
  /** Leave out nodes with these statuses. */
  excludeStatus?: string[];
  /** Proposed, rejected and superseded nodes (FEAT-060): left out by default, kept with `include`; `only` returns open proposals. */
  proposals?: ProposalFilter;
  /** True: only nodes with no current non-rejected outgoing DESCRIBES edge in core. */
  unlinked?: boolean;
  /** Fast substring pre-filter on serialized `props`: keep rows containing at least one token. */
  propsContainsAny?: string[];
}

/** What a list read returns besides the common columns (B-1). */
export interface ReadOptions {
  /** False: skip `props` (returned empty), for callers that read only the common columns. Default true. */
  props?: boolean;
}

export interface ChunkInput {
  id: string;
  node_id: string;
  heading_path: string[];
  /** Vault path and line range of the section, for example `fleet/mv-eider.md#L8-L14`. */
  text_ref: string;
  /**
   * The section's words for the Chunk full-text index (FEAT-013): lowercased and sorted, so the
   * index can match and weigh them but the section's text cannot be read back from the graph.
   */
  terms?: string;
  /** Absent until an embedding provider embeds the section. */
  embedding?: number[];
  entity_ids?: string[];
  entity_types?: string[];
  domains?: string[];
}

export interface StoredChunk {
  id: string;
  node_id: string;
  heading_path: string[];
  text_ref: string;
  entity_ids: string[];
  entity_types: string[];
  domains: string[];
}

/** Uses of one node to count: `count` more, last seen at `last_seen` (ISO 8601). */
export interface UseCount {
  id: string;
  count: number;
  last_seen: string;
}

/** The columns 03 · Priority is computed from. */
export interface PriorityInput {
  id: string;
  layer: Layer;
  last_seen: string | null;
  last_modified: string | null;
  use_count: number;
  priority: number | null;
}

export interface NearestOptions {
  k: number;
  domain?: string;
  kind?: NodeKind;
  layer?: Layer;
}

export interface Neighbour {
  id: string;
  distance: number;
}

export interface GraphStore {
  /** Writes the typed row (core) and the generic Node row in one transaction. */
  writeNode(node: NodeInput): Promise<void>;
  /** Writes the relationship row (core) and the generic Edge row in one transaction. */
  writeEdge(edge: EdgeInput): Promise<void>;
  writeChunk(chunk: ChunkInput): Promise<void>;
  /** Write several chunks with one statement per kind of row (FEAT-013 ingest, one note at a time). */
  writeChunks(chunks: ChunkInput[]): Promise<void>;
  /**
   * Replace all of an existing node's columns, including a note's path and front matter and the
   * embedding when one is given (without one the node keeps its embedding), in its typed row (core) and its generic row, in one transaction (FEAT-013). The
   * kind, layer and type cannot change; edges are kept. `updateNode` patches some columns instead.
   */
  replaceNode(node: NodeInput): Promise<void>;
  /** Delete every chunk of a node; returns how many were deleted. */
  deleteChunks(nodeId: string): Promise<number>;
  /** Chunks by ID, in no particular order; unknown IDs are left out. */
  getChunks(ids: string[]): Promise<StoredChunk[]>;
  /** The generic projection of a node. */
  getNode(id: string): Promise<StoredNode | undefined>;
  /** The generic projections of several nodes, in no particular order; unknown IDs are left out. */
  getNodes(ids: string[]): Promise<StoredNode[]>;
  /**
   * The typed row of a core entity, note or source, with its properties in `props`.
   * The ignore mark stays in generic props. This read reports `ignored` as true when that mark is set.
   */
  getTypedNode(id: string): Promise<StoredNode | undefined>;
  getEdge(id: string): Promise<StoredEdge | undefined>;
  getTypedEdge(id: string): Promise<StoredEdge | undefined>;
  /** Change a node's typed row (core) and generic row in one transaction. */
  updateNode(id: string, patch: NodePatch): Promise<void>;
  /**
   * Count one use of a node: add 1 to `use_count` and set `last_seen`, in its typed row (core) and
   * its generic row, with one statement per row, so parallel calls lose no count. Returns the new count.
   */
  countUse(id: string, lastSeen: string): Promise<number>;
  /**
   * Count many uses in one write (search usage, flushed in batches): add each row's `count` to
   * `use_count` and set `last_seen`, in the typed row (core) and the generic row. Unknown IDs are
   * skipped. Returns the counted nodes with what 03 · Priority needs.
   */
  countUses(uses: UseCount[]): Promise<PriorityInput[]>;
  /** What 03 · Priority needs, for the given nodes or, without IDs, for every node. No props are read. */
  priorityInputs(ids?: string[]): Promise<PriorityInput[]>;
  /** Store `priority` on many nodes in one write, in the typed row (core) and the generic row. Unknown IDs are skipped. */
  setPriorities(rows: { id: string; priority: number }[]): Promise<void>;
  /** Change an edge's relationship row (core) and generic row in one transaction. */
  updateEdge(id: string, patch: EdgePatch): Promise<void>;
  /** Delete an edge's relationship row (core) and generic row (a rejected proposal, FEAT-060). Not found is an error. */
  deleteEdge(id: string): Promise<void>;
  /** Delete a node with its typed row, its chunks and every edge it has (a rejected proposal, FEAT-060). Not found is an error. */
  deleteNode(id: string): Promise<void>;
  /** Generic rows of the nodes that pass the filter, sorted by ID. */
  findNodes(filter: NodeFilter, options?: ReadOptions): Promise<StoredNode[]>;
  /** Generic rows of the edges that pass the filter, sorted by ID. */
  findEdges(filter: EdgeFilter, options?: ReadOptions): Promise<StoredEdge[]>;
  /** Every note's id, vault path and status from the Note table; only the note at `path` when given. */
  listNotes(filter?: { path?: string }): Promise<NoteRow[]>;
  /** Every row of a typed node table (an entity type, `Note` or `Source`), common columns only. */
  typedNodeRows(table: string): Promise<TypedNodeRow[]>;
  /** Every relationship of a typed relationship table (a catalog relation, DESCRIBES or HAS_SOURCE). */
  typedEdgeRows(relation: string): Promise<TypedEdgeRow[]>;
  /**
   * Run one read-only statement from the named query catalog (FEAT-004) inside a read-only
   * transaction, with `params` passed as query parameters. Integers come back as numbers and
   * timestamps as ISO 8601 strings. A statement that writes is refused.
   */
  readQuery(cypher: string, params?: Record<string, unknown>): Promise<Record<string, unknown>[]>;
  /**
   * Run `fn` as one transaction: every store call it makes commits together or not at all, and
   * no other write (and no backup) runs in between. Reads from outside run alongside it on a read
   * connection and see the graph as it was before it, until it commits. Reads inside it see its writes. For graph operations that take
   * several writes: supersede, realization, promotion and merge (FEAT-010 to FEAT-012). Nested
   * calls join the enclosing transaction. `fn` must not catch a store error and carry on writing.
   */
  atomic<T>(fn: () => Promise<T>): Promise<T>;
  /**
   * A number that changes whenever a store call that may write has ended (B-5). Equal numbers mean
   * nothing was written in between, so a result derived from the graph can be reused.
   */
  graphVersion(): number;
  /** Names of the node and relationship tables in the database. */
  tables(): Promise<{ node: string[]; rel: string[] }>;
  /** Names of the vector and full-text indexes in the database. */
  indexes(): Promise<string[]>;
}

export interface TextMatch {
  id: string;
  /** BM25 score: higher is a better match. */
  score: number;
}

export interface VectorStore {
  /** Nearest nodes to `vector`, closest first, filtered by domain, kind and layer when given. */
  nearestNodes(vector: number[], options: NearestOptions): Promise<Neighbour[]>;
  nearestChunks(vector: number[], options: { k: number }): Promise<Neighbour[]>;
  /**
   * Full-text matches on the Node index (title, summary, aliases), best first, at most `k`
   * (FEAT-008). Punctuation in `text` separates words; text with no words matches nothing.
   */
  textNodes(text: string, options: { k: number }): Promise<TextMatch[]>;
  /** Full-text matches on the Chunk index (`terms`), best first, at most `k` (FEAT-013). */
  textChunks(text: string, options: { k: number }): Promise<TextMatch[]>;
}

/** `migration` is the backup taken before a schema migration (04 · Schema follows the model). */
export type BackupTrigger = "daily" | "manual" | "migration";

/** One exported table, or one endpoint pair of a relationship table, in a graph backup (FEAT-009). */
export interface BackupFile {
  /** File name inside the backup folder; absent when the table had no rows. */
  file?: string;
  table: string;
  kind: "node" | "rel";
  /** Endpoint tables, for a relationship table. */
  from?: string;
  to?: string;
  rows: number;
}

/** `manifest.json` of a graph backup (FEAT-009). */
export interface BackupManifest {
  format: 1;
  created_at: string;
  trigger: BackupTrigger;
  /** The schema fingerprint and embedding size of the database the backup was taken from. */
  fingerprint: string;
  dimensions: number;
  /** Row counts of the generic tables. */
  nodes: number;
  edges: number;
  chunks: number;
  files: BackupFile[];
}

export interface Store {
  graph: GraphStore;
  vectors: VectorStore;
  /**
   * Export the whole graph into the new folder `dir` (FEAT-009): every node and relationship
   * table as Parquet, and `manifest.json` last. Runs between other store calls, so it is consistent.
   */
  backup(dir: string, trigger: BackupTrigger): Promise<BackupManifest>;
  /**
   * Migrate the open database to the schema of `model` (04 · Schema follows the model): back up,
   * build the new schema, copy every row, swap the database in, and use `model` from then on.
   * Refuses (StoreError "migration-refused") when data has no place in the new schema; the database
   * and the store are then unchanged. Answers undefined when the schema is already the model's.
   */
  migrate(model: ModelLoadResult, options?: { backupDir?: string }): Promise<MigrationReport | undefined>;
  close(): Promise<void>;
}

export type StoreErrorCode =
  | "invalid-model"
  | "schema-clash"
  | "locked"
  | "model-changed"
  | "migration-refused"
  | "not-a-cai-database"
  | "bad-backup"
  | "extension"
  | "unknown-type"
  | "endpoint-not-allowed"
  | "not-found"
  | "duplicate-id"
  | "bad-input"
  | "read-only"
  | "closed";

/** Store refusals a caller can fix, as the API error caid answers with. The rest are caid's own failures. */
const STORE_API_CODES: Partial<Record<StoreErrorCode, ErrorCode>> = {
  "not-found": "not-found",
  "duplicate-id": "conflict",
  "bad-input": "bad-param",
  "unknown-type": "bad-param",
  "endpoint-not-allowed": "bad-param",
  closed: "unavailable",
};

export class StoreError extends EngineError<StoreErrorCode> {
  constructor(code: StoreErrorCode, message: string) {
    super(code, message, STORE_API_CODES[code]);
    this.name = "StoreError";
  }
}
