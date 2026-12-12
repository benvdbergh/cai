// Health check types (FEAT-050; 01 · Keep quality visible: health checks).
// A check measures a population of subjects (notes, entities, edges, files, relations,
// viewpoints) and names the ones with a problem. The runner turns that into a score from 0 to
// 100, a band, and cuts per domain and per type, so a check never computes a score itself.
import type { GraphSettings } from "../graph/settings.ts";
import type { ModelLoadResult } from "../model/load.ts";
import type { StoredEdge, StoredNode, TypedEdgeRow, TypedNodeRow } from "../store/index.ts";
import type { HealthSettings } from "./settings.ts";

export type HealthBand = "ok" | "warn" | "fail";

export type CheckGroup = "coverage" | "validity" | "model" | "freshness";

/** One thing a check measures. `key` is unique within the check. */
export interface Subject {
  key: string;
  /** Domain id, for the per-domain cut. */
  domain?: string | null;
  /** Entity type name, for the per-type cut. */
  type?: string | null;
}

/** Where a problem jumps to in the Studio: a node or a saved viewpoint. */
export interface ProblemTarget {
  kind: "node" | "viewpoint";
  id: string;
}

/** One problem: `key` names the subject it counts against. A subject may have several. */
export interface Problem {
  key: string;
  text: string;
  target?: ProblemTarget | null;
}

export interface CheckOutcome {
  subjects: Subject[];
  problems: Problem[];
}

/** A loaded vault note: its generic row with the fields the checks read. */
export interface NoteInfo {
  node: StoredNode;
  /** Vault-relative path with forward slashes. */
  path: string;
  folder: string;
  noteKind: string | null;
  frontMatter: Record<string, unknown> | null;
  ignored: boolean;
  archived: boolean;
  /** Under `excluded_folders`. */
  excluded: boolean;
  /** The entity of the current primary DESCRIBES edge, if any. */
  primary?: string;
  /** Every entity a current, non-rejected DESCRIBES edge links the note to. */
  describes: string[];
}

/** Everything the checks read, loaded once per run. */
export interface CheckContext {
  workspaceDir: string;
  /** Absolute vault root; undefined when the vault connector is not configured. */
  vaultRoot?: string;
  /** Parsed workspace.yaml. */
  workspace: Record<string, unknown>;
  model: ModelLoadResult;
  graph: GraphSettings;
  settings: HealthSettings;
  now: Date;
  /** Every node and edge, generic rows. */
  nodes: StoredNode[];
  edges: StoredEdge[];
  byId: Map<string, StoredNode>;
  /** Live core entities: not archived or retired. */
  entities: StoredNode[];
  /** Live working nodes. */
  working: StoredNode[];
  /** Notes with a vault path. */
  notes: NoteInfo[];
  sources: StoredNode[];
  /** Current, non-rejected core edges of catalog relations (not DESCRIBES or HAS_SOURCE). */
  catalogEdges: StoredEdge[];
  /** Vault-relative folder root per domain id, when the root lies inside the vault. */
  domainRoots: Map<string, string>;
  /** Read-only statement against the store, for a check that needs a read the store has no method for. */
  readQuery(cypher: string, params?: Record<string, unknown>): Promise<Record<string, unknown>[]>;
  /** Rows of a typed node table and of a typed relationship table (the store's own reads). */
  typedNodeRows(table: string): Promise<TypedNodeRow[]>;
  typedEdgeRows(relation: string): Promise<TypedEdgeRow[]>;
}

/** One built-in check (01 · Health checks). Each lives in its own file under `checks/`. */
export interface HealthCheckDef {
  id: string;
  title: string;
  /** What the score measures, in one line. */
  detail: string;
  group: CheckGroup;
  /** A short label the Studio shows next to the title (for example "not modified"). */
  label?: string;
  /** Band thresholds when `health.thresholds` names none for this check. */
  defaults?: { warn?: number; fail?: number };
  run(ctx: CheckContext): Promise<CheckOutcome> | CheckOutcome;
}

export interface HealthProblem {
  text: string;
  target: ProblemTarget | null;
  domain: string | null;
  type: string | null;
}

export interface CheckResult {
  id: string;
  title: string;
  detail: string;
  label: string | null;
  score: number;
  band: HealthBand;
  weight: number;
  /** Subjects with a problem. */
  count: number;
  /** Subjects measured. */
  total: number;
  /** The first problems (at most `health.problem_limit`); `count` has the full number. */
  problems: HealthProblem[];
}

export interface ScoreRow {
  id: string;
  label: string;
  score: number;
  band: HealthBand;
}

export interface TrendPoint {
  date: string;
  score: number;
}

export interface HealthReport {
  checked_at: string;
  /** The domain the report is cut to, or null for the whole workspace. */
  domain: string | null;
  /** Weighted mean of the check scores. */
  score: number;
  band: HealthBand;
  counts: { core_nodes: number; confirmed_edges: number; working_items: number };
  checks: CheckResult[];
  by_domain: ScoreRow[];
  by_type: ScoreRow[];
  /** One point per day with a snapshot, oldest first, at most 30. */
  trend: TrendPoint[];
}
