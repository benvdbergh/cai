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
  const nodes = await store.graph.findNodes({});
  const edges = await store.graph.findEdges({});
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const describes = new Map<string, { to: string; role: unknown }[]>();
  for (const e of edges) {
    if (e.type !== "DESCRIBES" || e.layer !== "core" || !isCurrent(e)) continue;
    const list = describes.get(e.from) ?? [];
    list.push({ to: e.to, role: e.props.role });
    describes.set(e.from, list);
  }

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
    readQuery: (cypher, params) => store.graph.readQuery(cypher, params),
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
