// Ingestion of vault changes (FEAT-013; 04 · Ingestion pipeline, 03 · Front matter and Links).
// Phase 1 runs the deterministic steps: detect, parse, link by the front matter's declared IDs,
// reconcile the note's DESCRIBES edges, chunk, embed when a provider is given, report. The
// classifier, the review queue and ingest items come with Phase 2.
import { randomBytes } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { checkVault, type CheckOptions, readVaultConfig, type VaultChange } from "../../connectors/vault/index.ts";
import type { EntityType, ModelLoadResult } from "../model/load.ts";
import type { NodeInput, Store, StoredNode } from "../store/index.ts";
import { isTextFile, type ParsedNote, parseNote, stringList, termsOf } from "./parse.ts";

/** Embeds texts, one vector per text, in order (05 · Providers). */
export type Embed = (texts: string[]) => Promise<number[][]>;

/** 04 · Embedding: chunks go to the embedding provider in batches of 16. */
export const EMBED_BATCH = 16;
export const WRITER = "ingest";
/** Required front matter keys (03 · Front matter). */
export const REQUIRED_KEYS = ["title", "note_kind", "status", "summary"] as const;
const STATUSES = new Set(["draft", "active", "deprecated", "archived"]);

export interface IngestOptions {
  /** Passed to the vault check: `full` re-reads every file, `mode: "hash"` forces the content-hash scan. */
  check?: CheckOptions;
  embed?: Embed;
  now?: () => Date;
}

export type FindingSeverity = "error" | "warning";

export interface IngestFinding {
  path: string;
  severity: FindingSeverity;
  rule: string;
  message: string;
}

export interface IngestReport {
  mode: "git" | "hash";
  full: boolean;
  /** Note nodes created, updated (content or path) and archived (file deleted). */
  added: string[];
  updated: string[];
  renamed: { from: string; to: string }[];
  archived: string[];
  /** Files that are not text: listed, not indexed, outside the resolved count (01 · Inputs). */
  needs_text: string[];
  /** In-scope notes linked to no entity, hubs excepted: what Phase 2's review queue lists as unclassified. */
  unlinked: string[];
  entities_created: string[];
  edges_added: number;
  edges_closed: number;
  chunks: number;
  embedded: boolean;
  findings: IngestFinding[];
}

const hex = (bytes: number) => randomBytes(bytes).toString("hex");
export const newNoteId = () => `NOTE-${hex(4)}-${hex(2)}`;
export const newEdgeId = () => `EDG-${hex(4)}-${hex(2)}`;

interface NoteRow {
  id: string;
  path: string;
  status: string | null;
}

interface Touched {
  id: string;
  path: string;
  parsed: ParsedNote;
  hash: string;
  primary?: string;
}

/** The model type whose ID prefix starts `id` (03 · IDs: `<prefix>-<8 hex>-<4 hex>`). */
export function typeForId(model: ModelLoadResult, id: string): EntityType | undefined {
  return model.types.find((t) => id.startsWith(`${t.prefix}-`));
}

/** The domain whose root folder holds the file at `abs`, if any (03 · Domains, rule 4). */
function domainOfFile(model: ModelLoadResult, workspace: string, abs: string): string | undefined {
  for (const d of model.domains) {
    const root = resolve(workspace, d.root);
    const rel = relative(root, abs);
    if (rel !== "" && !rel.startsWith("..") && !rel.startsWith(sep) && resolve(root, rel) === abs) return d.id;
  }
  return undefined;
}

/**
 * Run the vault change check and ingest what it lists (FEAT-013). The check's cursor is saved
 * only after every change is written, so a failed run is repeated in full next time.
 */
export async function ingestVault(store: Store, model: ModelLoadResult, workspaceDir: string, options: IngestOptions = {}): Promise<IngestReport> {
  const workspace = resolve(workspaceDir);
  const vault = readVaultConfig(workspace);
  const check = await checkVault(workspace, options.check);
  const now = () => (options.now ? options.now() : new Date()).toISOString();
  const hasTypes = model.types.length > 0;
  const report: IngestReport = {
    mode: check.mode,
    full: check.full,
    added: [],
    updated: [],
    renamed: [],
    archived: [],
    needs_text: [],
    unlinked: [],
    entities_created: [],
    edges_added: 0,
    edges_closed: 0,
    chunks: 0,
    embedded: options.embed !== undefined,
    findings: [],
  };
  const find = (path: string, severity: FindingSeverity, rule: string, message: string) => report.findings.push({ path, severity, rule, message });
  // FEAT-019: embeddings are derived, so a failing provider does not stop the run. The first failure
  // is reported once and the rest of the run goes on without vectors; a later full run fills them.
  let embedder = options.embed;
  const embed: Embed | undefined = embedder
    ? async (texts) => {
        if (!embedder || texts.length === 0) return [];
        try {
          return await embedder(texts);
        } catch (e) {
          embedder = undefined;
          report.embedded = false;
          find("", "warning", "embedding.unavailable", `Embedding is off for this run: ${(e as Error).message} Search uses full text until a full ingestion runs with the provider available.`);
          return [];
        }
      }
    : undefined;

  const rows = (await store.graph.readQuery("MATCH (n:Note) RETURN n.id AS id, n.path AS path, n.status AS status")) as unknown as NoteRow[];
  const byPath = new Map(rows.map((r) => [r.path, r]));

  const openDescribes = async (noteId: string) =>
    hasTypes
      ? ((await store.graph.readQuery("MATCH (a:Note {id: $id})-[e:DESCRIBES]->(b) WHERE e.valid_to IS NULL RETURN e.id AS id, b.id AS to, e.role AS role", {
          id: noteId,
        })) as { id: string; to: string; role: string | null }[])
      : [];
  const closeAll = async (noteId: string, keep: (e: { to: string; role: string | null }) => boolean = () => false) => {
    for (const e of await openDescribes(noteId)) {
      if (keep(e)) continue;
      await store.graph.updateEdge(e.id, { valid_to: now() });
      report.edges_closed++;
    }
  };

  // ---- deletions: the note is archived, its links closed and its chunks removed ----
  for (const c of check.changes.filter((x) => x.kind === "deleted")) {
    const row = byPath.get(c.path);
    if (!row) continue;
    const node = await store.graph.getTypedNode(row.id);
    if (node && node.status !== "archived") {
      await store.graph.replaceNode({ ...toInput(node), status: "archived", last_modified: now() });
      report.archived.push(c.path);
    }
    await closeAll(row.id);
    await store.graph.deleteChunks(row.id);
  }

  // ---- pass 1: note nodes, primary entities and primary links ----
  const touched: Touched[] = [];
  const claimed = new Map<string, string>(); // entity ID → path of the note that defines it in this run
  const changes: VaultChange[] = check.changes.filter((x) => x.kind !== "deleted");
  for (const c of changes) {
    if (!isTextFile(c.path)) {
      report.needs_text.push(c.path);
      continue;
    }
    const abs = join(vault.root, ...c.path.split("/"));
    let content: string;
    let mtime: string;
    try {
      content = await readFile(abs, "utf8");
      mtime = (await stat(abs)).mtime.toISOString();
    } catch {
      continue; // removed since the check; the next check reports it
    }
    const parsed = parseNote(c.path, content);
    const fm = parsed.front_matter;
    if (parsed.front_matter_error) find(c.path, "warning", "front-matter.unreadable", parsed.front_matter_error);
    if (fm) {
      const missing = REQUIRED_KEYS.filter((k) => fm[k] === undefined || fm[k] === null || fm[k] === "");
      const entityNote = fm.entity_id !== undefined;
      if (missing.length > 0) {
        find(c.path, entityNote ? "error" : "warning", "front-matter.missing", `Missing required front matter: ${missing.join(", ")}.`);
      }
      if (fm.status !== undefined && !STATUSES.has(String(fm.status))) {
        find(c.path, "warning", "front-matter.status", `status "${String(fm.status)}" is not draft, active, deprecated or archived.`);
      }
    }

    // The note node keeps its ID across edits and renames (03 · IDs).
    const previous = (c.kind === "renamed" && c.from !== undefined ? byPath.get(c.from) : undefined) ?? byPath.get(c.path);
    const id = previous?.id ?? newNoteId();

    // Primary link: entity_id names the entity this note defines.
    let primary: { id: string; type: EntityType } | undefined;
    const entityId = typeof fm?.entity_id === "string" ? fm.entity_id.trim() : undefined;
    if (fm && fm.entity_id !== undefined && !entityId) find(c.path, "error", "entity-id.invalid", "entity_id must be an ID string.");
    if (entityId) {
      const type = typeForId(model, entityId);
      if (!type) {
        find(c.path, "error", "entity-id.prefix", `entity_id ${entityId} has no prefix of a type in the model.`);
      } else if (claimed.has(entityId)) {
        find(c.path, "error", "entity-id.duplicate", `entity_id ${entityId} is already defined by ${claimed.get(entityId)}.`);
      } else {
        const holders = (await store.graph.readQuery(
          "MATCH (a:Note)-[e:DESCRIBES]->(b) WHERE b.id = $id AND e.valid_to IS NULL AND e.role = 'primary' AND a.id <> $note RETURN a.path AS path, a.status AS status",
          { id: entityId, note: id },
        )) as { path: string; status: string | null }[];
        const other = holders.find((h) => h.status !== "archived" && h.path !== c.from);
        if (other) {
          find(c.path, "error", "entity-id.duplicate", `entity_id ${entityId} is already defined by ${other.path}.`);
        } else {
          claimed.set(entityId, c.path);
          primary = { id: entityId, type };
        }
      }
    }

    // The entity a primary note defines: created when missing; its title and summary follow the note (03 · Front matter).
    if (primary) {
      const existing = await store.graph.getTypedNode(primary.id);
      const status = typeof fm?.status === "string" && STATUSES.has(fm.status) ? fm.status : "active";
      // Entities embed from title and summary (04 · Embedding).
      const vector = embed ? (await embed([[parsed.title, parsed.summary ?? ""].join("\n")]))[0] : undefined;
      if (!existing) {
        await store.graph.writeNode({
          id: primary.id,
          kind: "entity",
          layer: "core",
          type: primary.type.name,
          state: "baseline",
          title: parsed.title,
          summary: parsed.summary,
          confidence: 1,
          status,
          evidence: [c.path],
          created_by: WRITER,
          created_at: now(),
          last_modified: mtime,
          ...(vector ? { embedding: vector } : {}),
        });
        report.entities_created.push(primary.id);
      } else if (existing.kind !== "entity") {
        find(c.path, "error", "entity-id.not-entity", `entity_id ${primary.id} is a ${existing.kind} node, not an entity.`);
        primary = undefined;
      } else if (vector || existing.title !== parsed.title || (existing.summary ?? undefined) !== parsed.summary || !existing.evidence.includes(c.path)) {
        await store.graph.replaceNode({
          ...toInput(existing),
          title: parsed.title,
          summary: parsed.summary,
          evidence: [...existing.evidence.filter((e) => e !== c.from), ...(existing.evidence.includes(c.path) ? [] : [c.path])],
          last_modified: mtime,
          ...(vector ? { embedding: vector } : {}),
        });
      }
    }

    const domain = primary ? primary.type.domain : domainOfFile(model, workspace, abs);
    const status = typeof fm?.status === "string" && STATUSES.has(fm.status) ? fm.status : "active";
    const note: NodeInput = {
      id,
      kind: "note",
      layer: "core",
      domain,
      title: parsed.title,
      summary: parsed.summary,
      status,
      confidence: 1,
      evidence: [c.path],
      created_by: WRITER,
      created_at: now(),
      last_modified: mtime,
      note: {
        path: c.path,
        content_hash: c.content_hash,
        note_kind: typeof fm?.note_kind === "string" ? fm.note_kind : undefined,
        front_matter: fm ?? undefined,
      },
    };
    if (previous) {
      const stored = await store.graph.getTypedNode(previous.id);
      await store.graph.replaceNode({ ...note, created_at: stored?.created_at ?? undefined, created_by: stored?.created_by ?? WRITER });
      if (c.kind === "renamed" && c.from !== undefined && c.from !== c.path) {
        report.renamed.push({ from: c.from, to: c.path });
        byPath.delete(c.from);
      } else report.updated.push(c.path);
    } else report.added.push(c.path);
    if (!previous) await store.graph.writeNode(note);
    byPath.set(c.path, { id, path: c.path, status });
    touched.push({ id, path: c.path, parsed, hash: c.content_hash ?? "", ...(primary ? { primary: primary.id } : {}) });
  }

  // ---- pass 2: supporting links, reconciliation of DESCRIBES, chunks ----
  for (const t of touched) {
    const fm = t.parsed.front_matter;
    const wanted = new Map<string, "primary" | "supporting">();
    if (t.primary) wanted.set(t.primary, "primary");
    for (const rid of stringList(fm?.related_entity_ids)) {
      if (wanted.has(rid)) continue;
      const type = typeForId(model, rid);
      const target = type ? await store.graph.getNode(rid) : undefined;
      if (!target || target.kind !== "entity") {
        find(t.path, "warning", "related-entity.unknown", `related_entity_ids names ${rid}, which is not an entity in the graph.`);
        continue;
      }
      wanted.set(rid, "supporting");
    }

    // Front matter is authoritative for the links it declares (03 · Front matter, D18).
    const current = await openDescribes(t.id);
    for (const e of current) {
      if (wanted.get(e.to) === e.role) continue;
      await store.graph.updateEdge(e.id, { valid_to: now() });
      report.edges_closed++;
    }
    for (const [to, role] of wanted) {
      if (current.some((e) => e.to === to && e.role === role)) continue;
      await store.graph.writeEdge({
        id: newEdgeId(),
        type: "DESCRIBES",
        from: t.id,
        to,
        layer: "core",
        confidence: 1,
        evidence: [t.path],
        created_by: WRITER,
        props: { role },
      });
      report.edges_added++;
    }

    const linked = [...wanted.keys()];
    const linkedNodes = linked.length > 0 ? await store.graph.getNodes(linked) : [];
    if (linked.length === 0 && fm?.note_kind !== "hub") report.unlinked.push(t.path);

    await store.graph.deleteChunks(t.id);
    const sections = t.parsed.sections;
    const vectors = embed ? await embedAll(embed, sections.map((s) => [...s.heading_path, s.text].join("\n"))) : [];
    for (const [i, s] of sections.entries()) {
      await store.graph.writeChunk({
        id: `${t.id}#${i + 1}`,
        node_id: t.id,
        heading_path: s.heading_path,
        text_ref: `${t.path}#L${s.start}-L${Math.max(s.start, s.end)}`,
        // A passage is found with its context: the note's title, and its summary on the first section.
        terms: termsOf(t.parsed.title, ...(i === 0 && t.parsed.summary ? [t.parsed.summary] : []), ...s.heading_path, s.text),
        ...(vectors[i] ? { embedding: vectors[i] } : {}),
        entity_ids: linkedNodes.map((n) => n.id),
        entity_types: [...new Set(linkedNodes.map((n) => n.type))],
        domains: [...new Set(linkedNodes.map((n) => n.domain).filter((d): d is string => d !== null))],
      });
      report.chunks++;
    }
    if (embed) {
      const [vector] = await embed([[t.parsed.title, t.parsed.summary ?? ""].join("\n")]);
      const stored = await store.graph.getTypedNode(t.id);
      if (stored && vector) await store.graph.replaceNode({ ...toInput(stored), embedding: vector });
    }
  }

  await check.save();
  return report;
}

async function embedAll(embed: Embed, texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = await embed(texts.slice(i, i + EMBED_BATCH));
    if (batch.length === 0) return [];
    out.push(...batch);
  }
  return out;
}

/** A stored typed row back as input for `replaceNode`. */
function toInput(n: StoredNode): NodeInput {
  const base: NodeInput = {
    id: n.id,
    kind: n.kind,
    layer: n.layer,
    type: n.type,
    type_label: n.type_label ?? undefined,
    domain: n.domain ?? undefined,
    state: n.state ?? undefined,
    title: n.title,
    summary: n.summary ?? undefined,
    aliases: n.aliases,
    confidence: n.confidence ?? undefined,
    status: n.status ?? undefined,
    evidence: n.evidence,
    created_by: n.created_by ?? undefined,
    created_at: n.created_at ?? undefined,
    last_modified: n.last_modified ?? undefined,
    last_seen: n.last_seen ?? undefined,
    use_count: n.use_count,
    priority: n.priority ?? undefined,
  };
  if (n.kind === "note") {
    const p = n.props as { path?: string; content_hash?: string; note_kind?: string; front_matter?: Record<string, unknown> };
    return { ...base, note: { path: p.path ?? "", content_hash: p.content_hash, note_kind: p.note_kind, front_matter: p.front_matter } };
  }
  if (n.kind === "source") {
    const p = n.props as { source_kind?: string; locator?: string; content_hash?: string; last_synced?: string };
    return { ...base, source: { source_kind: p.source_kind ?? "", locator: p.locator ?? "", content_hash: p.content_hash, last_synced: p.last_synced } };
  }
  return { ...base, props: n.props };
}
