// Load what the health checks read, once per run (FEAT-050). Reads only: the graph through
// GraphStore, the model, workspace.yaml and the vault folder. Never writes.
import { isAbsolute, relative, resolve, sep } from "node:path";
import { isSkipped, readVaultConfig } from "../../connectors/vault/index.ts";
import type { GraphSettings } from "../graph/settings.ts";
import type { ModelLoadResult } from "../model/load.ts";
import type { Store, StoredEdge, StoredNode } from "../store/index.ts";
import type { HealthSettings } from "./settings.ts";
import type { CheckContext, NoteInfo } from "./types.ts";

/** Statuses of an item that is no longer live: archived note, retired entity, rejected item. */
export const GONE = new Set(["archived", "retired", "rejected"]);
export const ENGINE_RELATIONS = new Set(["DESCRIBES", "HAS_SOURCE"]);

export const isLive = (n: { status: string | null }) => n.status === null || !GONE.has(n.status);
export const isCurrent = (e: StoredEdge) => e.valid_to === null && e.status !== "rejected";

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function folderOfPath(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

/** True when `path` is `folder` or inside it; the vault root ("") holds everything. */
export function within(path: string, folder: string): boolean {
  return folder === "" || path === folder || path.startsWith(`${folder}/`);
}

/** A domain root as a vault-relative folder, the way ingest places files (03 · Domains, rule 4). */
function vaultRelativeRoot(declared: string, vaultRoot: string, workspaceDir: string): string | undefined {
  const norm = declared.replaceAll("\\", "/").replace(/^\.\/+/, "").replace(/\/+$/, "");
  let abs: string;
  if (norm === "vault" || norm.startsWith("vault/")) {
    const parts = norm.split("/").slice(1).filter((p) => p !== "" && p !== ".");
    abs = resolve(vaultRoot, ...parts);
  } else abs = isAbsolute(declared) ? resolve(declared) : resolve(workspaceDir, declared);
  const rel = relative(vaultRoot, abs);
  if (isAbsolute(rel) || rel.split(sep).includes("..")) return undefined;
  return rel.split(sep).filter((p) => p !== "").join("/");
}

/** What the checks read from the graph, kept while the graph version stays the same (B-5). */
interface GraphSnapshot {
  version: number | undefined;
  nodes: StoredNode[];
  edges: StoredEdge[];
  byId: Map<string, StoredNode>;
  describes: Map<string, { to: string; role: unknown }[]>;
  readQuery: CheckContext["readQuery"];
  typedNodeRows: CheckContext["typedNodeRows"];
  typedEdgeRows: CheckContext["typedEdgeRows"];
  /** Drops the snapshot when no run used it for SNAPSHOT_IDLE_MS, so an idle caid does not hold the graph. */
  expiry?: NodeJS.Timeout;
}

const snapshots = new WeakMap<object, GraphSnapshot>();
const SNAPSHOT_IDLE_MS = 10 * 60_000;

function keep(key: object, snapshot: GraphSnapshot): GraphSnapshot {
  // The timer holds its snapshot, so the one this replaces must not wait for it.
  clearTimeout(snapshots.get(key)?.expiry);
  clearTimeout(snapshot.expiry);
  snapshot.expiry = setTimeout(() => {
    if (snapshots.get(key) === snapshot) snapshots.delete(key);
  }, SNAPSHOT_IDLE_MS);
  snapshot.expiry.unref();
  snapshots.set(key, snapshot);
  return snapshot;
}

/**
 * Every node and edge, and the checks' named reads, for one graph version. The status bar and the
 * Health view ask again and again; while nothing was written the same snapshot answers. The checks
 * still run on every request, so the vault, the settings and the clock are always read fresh.
 * The version is taken before the read: a write that lands during it makes the next run read again.
 */
async function graphSnapshot(store: Store): Promise<GraphSnapshot> {
  const version = typeof store.graph.graphVersion === "function" ? store.graph.graphVersion() : undefined;
  const cached = snapshots.get(store.graph);
  if (version !== undefined && cached?.version === version) return keep(store.graph, cached);
  const [nodes, edges] = await Promise.all([store.graph.findNodes({}), store.graph.findEdges({})]);
  const describes = new Map<string, { to: string; role: unknown }[]>();
  for (const e of edges) {
    if (e.type !== "DESCRIBES" || e.layer !== "core" || !isCurrent(e)) continue;
    const list = describes.get(e.from) ?? [];
    list.push({ to: e.to, role: e.props.role });
    describes.set(e.from, list);
  }
  const queries = new Map<string, Promise<object[]>>();
  /** One read per key and snapshot. Each caller gets its own copy of the rows, so a check cannot change what the next run reads. */
  const once = <T extends object>(key: string, read: () => Promise<T[]>): Promise<T[]> => {
    let rows = queries.get(key) as Promise<T[]> | undefined;
    if (!rows) {
      rows = read();
      queries.set(key, rows);
      // A failed read is not kept: the next run tries again.
      rows.catch(() => queries.delete(key));
    }
    return rows.then((r) => r.map((row) => ({ ...row })));
  };
  const snapshot: GraphSnapshot = {
    version,
    nodes,
    edges,
    byId: new Map(nodes.map((n) => [n.id, n])),
    describes,
    readQuery: (cypher, params) => once(JSON.stringify(["query", cypher, params ?? {}]), () => store.graph.readQuery(cypher, params)),
    typedNodeRows: (table) => once(JSON.stringify(["nodes", table]), () => store.graph.typedNodeRows(table)),
    typedEdgeRows: (relation) => once(JSON.stringify(["edges", relation]), () => store.graph.typedEdgeRows(relation)),
  };
  return version === undefined ? snapshot : keep(store.graph, snapshot);
}

export interface ContextInput {
  store: Store;
  model: ModelLoadResult;
  workspaceDir: string;
  workspace: unknown;
  graph: GraphSettings;
  settings: HealthSettings;
  now: Date;
}

export async function loadContext(input: ContextInput): Promise<CheckContext> {
  const { store, model } = input;
  const workspaceDir = resolve(input.workspaceDir);
  let vaultRoot: string | undefined;
  let excluded: string[] = [];
  try {
    const vault = readVaultConfig(workspaceDir);
    vaultRoot = vault.root;
    excluded = vault.excluded;
  } catch {
    // No readable vault: the file-based checks measure nothing; `cai check` reports the setting.
  }
  const { nodes, edges, byId, describes, readQuery, typedNodeRows, typedEdgeRows } = await graphSnapshot(store);

  const notes: NoteInfo[] = [];
  for (const n of nodes) {
    if (n.kind !== "note" || typeof n.props.path !== "string" || n.props.path === "") continue;
    const path = n.props.path.replaceAll("\\", "/");
    const links = describes.get(n.id) ?? [];
    const primary = links.find((l) => l.role === "primary")?.to;
    notes.push({
      node: n,
      path,
      folder: folderOfPath(path),
      noteKind: typeof n.props.note_kind === "string" ? n.props.note_kind : null,
      frontMatter: obj(n.props.front_matter),
      ignored: n.props.ignored === true,
      archived: n.status === "archived",
      excluded: isSkipped(path, excluded),
      ...(primary ? { primary } : {}),
      describes: links.map((l) => l.to),
    });
  }

  const domainRoots = new Map<string, string>();
  if (vaultRoot) {
    for (const d of model.domains) {
      const root = vaultRelativeRoot(d.root, vaultRoot, workspaceDir);
      if (root !== undefined) domainRoots.set(d.id, root);
    }
  }

  return {
    workspaceDir,
    ...(vaultRoot ? { vaultRoot } : {}),
    workspace: obj(input.workspace) ?? {},
    model,
    graph: input.graph,
    settings: input.settings,
    now: input.now,
    nodes,
    edges,
    byId,
    entities: nodes.filter((n) => n.kind === "entity" && n.layer === "core" && isLive(n)),
    working: nodes.filter((n) => n.layer === "working" && isLive(n)),
    notes,
    sources: nodes.filter((n) => n.kind === "source" && isLive(n)),
    catalogEdges: edges.filter((e) => e.layer === "core" && !ENGINE_RELATIONS.has(e.type) && isCurrent(e)),
    domainRoots,
    readQuery,
    typedNodeRows,
    typedEdgeRows,
  };
}

/** Notes that count for coverage (FEAT-030's in-scope rule): not archived, not excluded, not a hub. */
export function inScopeNotes(ctx: CheckContext): NoteInfo[] {
  return ctx.notes.filter((n) => !n.archived && !n.excluded && n.noteKind !== "hub");
}

/** The subject of a node: its key, domain and type. */
export function nodeSubject(n: StoredNode): { key: string; domain: string | null; type: string | null } {
  return { key: n.id, domain: n.domain, type: n.kind === "entity" && n.layer === "core" ? n.type : null };
}

/** Title and aliases of a node, normalized for name matching. */
export function namesOf(n: StoredNode): string[] {
  return [...new Set([n.title, ...n.aliases].map((s) => s.trim().toLowerCase().replace(/\s+/g, " ")).filter((s) => s !== ""))];
}

export const nodeTarget = (id: string) => ({ kind: "node" as const, id });

/** Whole days between an ISO time and now; undefined when the time cannot be read. */
export function ageInDays(iso: string | null | undefined, now: Date): number | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? (now.getTime() - t) / 86_400_000 : undefined;
}
