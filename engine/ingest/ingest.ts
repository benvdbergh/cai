// Ingestion of vault changes (FEAT-013; 04 · Ingestion pipeline, 03 · Front matter and Links).
// Phase 1 runs the deterministic steps: detect, parse, link by the front matter's declared IDs,
// reconcile the note's DESCRIBES edges, chunk, embed when a provider is given, report. The
// classifier, the review queue and ingest items come with Phase 2.
import { randomBytes } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { checkVault, type CheckOptions, readVaultConfig, type VaultChange } from "../../connectors/vault/index.ts";
import { DEFAULT_GRAPH_SETTINGS, type EdgeResult, type GraphSettings, proposeEdge, proposeEdgeChange } from "../graph/index.ts";
import type { EntityType, ModelLoadResult } from "../model/load.ts";
import { newReviewRun, runOf, stampReviewRun } from "../review/batch.ts";
import { recomputePriorities, type RankingSettings } from "../search/index.ts";
import { NOT_IN_EFFECT, type NodeInput, PROPOSED, REJECTED, type Store, type StoredEdge, type StoredNode } from "../store/index.ts";
import { isTextFile, isVaultOnly, type ParsedNote, parseNote, stringList, termsOf } from "./parse.ts";
import { domainRootOnDisk, relativeInside } from "../paths.ts";

/** Embeds texts, one vector per text, in order (05 · Providers). */
export type Embed = (texts: string[]) => Promise<number[][]>;

/** 04 · Embedding: chunks go to the embedding provider in batches of 16. */
export const EMBED_BATCH = 16;
/**
 * Notes embedded together: their texts (summaries, or a window's chunks) are packed into full
 * batches of EMBED_BATCH across notes, instead of one provider call per note and per summary.
 */
export const EMBED_WINDOW = 64;
export const WRITER = "ingest";
/** A DESCRIBES edge `e` in effect: not a proposal, a rejected edge or a superseded version (FEAT-060). */
const IN_EFFECT = `(e.status IS NULL OR NOT e.status IN [${NOT_IN_EFFECT.map((s) => `'${s}'`).join(", ")}])`;
/** Required front matter keys (03 · Front matter). */
export const REQUIRED_KEYS = ["title", "note_kind", "status", "summary"] as const;
const STATUSES = new Set(["draft", "active", "deprecated", "archived"]);
/**
 * Keys 03 · Front matter names, plus the legacy keys it reads once.
 * Anything else is stored and warned once. Known keys are not warned again as unknown.
 */
const KNOWN_FRONT_MATTER = new Set<string>([
  ...REQUIRED_KEYS,
  "entity_id",
  "related_entity_ids",
  "source_refs",
  "jira_key",
  "confluence",
  "tags",
  "template",
  "confidence",
  "graph_table",
  "classification_method",
]);

function knownFrontMatterKey(key: string): boolean {
  return KNOWN_FRONT_MATTER.has(key) || key.startsWith("template/") || key.startsWith("template.");
}

export interface IngestOptions {
  /**
   * Passed to the vault check: `full` re-reads every file, `mode: "hash"` forces the content-hash scan,
   * and `paths` reads only those files and leaves the cursor where it was (FEAT-075).
   */
  check?: CheckOptions;
  embed?: Embed;
  /** Graph settings for the edge rules that every DESCRIBES link goes through (FEAT-010). */
  graph?: GraphSettings;
  /** `ranking.*` already read from workspace.yaml. Omitted values use 03 · Priority's defaults. */
  ranking?: RankingSettings;
  now?: () => Date;
  /** Reads one note's text. The default reads the file. A failure means that change was not written, so the cursor is not saved. */
  readNote?: (absolutePath: string) => Promise<string>;
  /**
   * FEAT-075: an agent's batch run. A new link, a new entity, a link close (retire) and a role change are
   * proposals in one review run (source kind `agent_ingest`). A note archive and a link a person rejected are
   * left as they are and listed in `not_applied`, and the cursor stays. Note nodes, chunks, vectors and the
   * entity text that follows its defining note are written as usual.
   */
  batch?: { created_by: string | null };
}

/** A declared link change that an agent's batch run left as it is (FEAT-075). */
export interface NotAppliedLink {
  path: string;
  /** The entity the link names. */
  to: string;
  /** The link in the graph that stays as it is. */
  edge_id: string;
  reason: string;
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
  /** Notes that were not in the check but named an entity this run created in `related_entity_ids`: their links and chunks were redone. */
  relinked: string[];
  /** In-scope notes linked to no entity. Hubs and ignored notes are left out. Phase 2 lists the rest as unclassified. */
  unlinked: string[];
  entities_created: string[];
  edges_added: number;
  edges_closed: number;
  chunks: number;
  embedded: boolean;
  findings: IngestFinding[];
  /** A batch run only (FEAT-075): the edges and entities it filed in the review queue. */
  proposed?: string[];
  /** A batch run only (FEAT-075): the review run of its proposals, when it filed any. */
  review_batch?: string;
  /** A batch run only (FEAT-075): link changes it left as they are, with the reason. */
  not_applied?: NotAppliedLink[];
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
  /** The note's summary vector was written in pass 1 (a relinked note gets it in pass 2). */
  embedded?: boolean;
}

/** The model type whose ID prefix starts `id` (03 · IDs: `<prefix>-<8 hex>-<4 hex>`). */
export function typeForId(model: ModelLoadResult, id: string): EntityType | undefined {
  return model.types.find((t) => id.startsWith(`${t.prefix}-`));
}

/** The title and source of an agent's batch run (FEAT-075): the one note it reads, or how many. */
function batchTitle(changes: VaultChange[]): { title: string; source: string } {
  const read = changes.filter((c) => c.kind !== "deleted");
  const where = read.length === 1 ? read[0]!.path : `${read.length} notes`;
  return { title: `Agent ingest run: ${where}`, source: where };
}

/** The domain whose root folder holds the file at `abs`, if any (03 · Domains, rule 4). */
function domainOfFile(model: ModelLoadResult, vaultRoot: string, workspace: string, abs: string): string | undefined {
  let best: { id: string; depth: number } | undefined;
  for (const d of model.domains) {
    const rel = relativeInside(domainRootOnDisk(d.root, vaultRoot, workspace), abs);
    if (rel === undefined || rel === "") continue;
    const depth = d.root.split("/").length;
    if (!best || depth > best.depth) best = { id: d.id, depth };
  }
  return best?.id;
}

/**
 * Run the vault change check and ingest what it lists (FEAT-013). The check's cursor is saved
 * only after every change is written, so a failed run is repeated in full next time, and a batch
 * run (FEAT-075) does not save it. Stored priority is recomputed after that save (03 · Priority), and
 * not when the run fails first.
 */
export async function ingestVault(store: Store, model: ModelLoadResult, workspaceDir: string, options: IngestOptions = {}): Promise<IngestReport> {
  const workspace = resolve(workspaceDir);
  const vault = readVaultConfig(workspace);
  const check = await checkVault(workspace, options.check);
  const now = () => (options.now ? options.now() : new Date()).toISOString();
  const hasTypes = model.types.length > 0;
  const graphSettings = options.graph ?? DEFAULT_GRAPH_SETTINGS;
  const report: IngestReport = {
    mode: check.mode,
    full: check.full,
    added: [],
    updated: [],
    renamed: [],
    archived: [],
    needs_text: [],
    relinked: [],
    unlinked: [],
    entities_created: [],
    edges_added: 0,
    edges_closed: 0,
    chunks: 0,
    embedded: options.embed !== undefined,
    findings: [],
    ...(options.batch ? { proposed: [], not_applied: [] } : {}),
  };
  const find = (path: string, severity: FindingSeverity, rule: string, message: string) => report.findings.push({ path, severity, rule, message });
  // FEAT-075: a batch run writes its proposals through a store that stamps one review run on them.
  const proposing = options.batch !== undefined;
  const reviewRun = options.batch ? newReviewRun({ ...batchTitle(check.changes), source_kind: "agent_ingest", created_by: options.batch.created_by }) : undefined;
  const batchStore = reviewRun ? stampReviewRun(store, reviewRun) : store;
  const notApplied = (path: string, to: string, edge_id: string, reason: string) => report.not_applied!.push({ path, to, edge_id, reason });
  const filed = (result: EdgeResult) => {
    if (result.queued && result.outcome !== "ignore" && result.edge_id && !report.proposed!.includes(result.edge_id)) report.proposed!.push(result.edge_id);
  };
  // FEAT-075: a note's open and rejected link proposals. `adds` are keyed by entity, `changes` by the link they
  // change. A batch run leaves an open one in its batch. A person's run leaves the ones an agent's ingest batch
  // filed to the review queue, so a person decides that batch and the next ingest does not.
  const pendingLinks = async (noteId: string, agentOnly: boolean) => {
    const adds = new Map<string, StoredEdge>();
    const changes = new Map<string, StoredEdge>();
    for (const e of await store.graph.findEdges({ from: noteId, type: "DESCRIBES", current: true, proposals: "include" })) {
      if (e.status !== PROPOSED && e.status !== REJECTED) continue;
      if (agentOnly && runOf(e.props)?.source_kind !== "agent_ingest") continue;
      const proposes = typeof e.props.proposes === "string" ? e.props.proposes : undefined;
      if (proposes) changes.set(proposes, e);
      else adds.set(e.to, e);
    }
    return { adds, changes };
  };
  // FEAT-075: a batch run proposes a link close as a retire and a role change as a role proposal (FEAT-072).
  const proposeLinkChange = async (path: string, edgeId: string, to: string, values: { retire: true } | { role: "primary" | "supporting" }) => {
    try {
      const result = await proposeEdgeChange(batchStore, model, graphSettings, { id: edgeId, values, evidence: [path], created_by: WRITER });
      if (result.outcome === "refused") notApplied(path, to, edgeId, `The change was not proposed: ${result.reason}`);
      else filed(result);
    } catch (e) {
      notApplied(path, to, edgeId, `The change was not proposed: ${(e as Error).message}`);
    }
  };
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

  // The note's links in effect. A proposal or a rejected edge is not a declared link, so reconciliation
  // leaves it open (03 · Front matter). Archiving a deleted note closes every open link, proposals too.
  const openDescribes = async (noteId: string, withProposals = false) =>
    hasTypes
      ? ((await store.graph.readQuery(
          `MATCH (a:Note {id: $id})-[e:DESCRIBES]->(b) WHERE e.valid_to IS NULL${withProposals ? "" : ` AND ${IN_EFFECT}`} RETURN e.id AS id, b.id AS to, e.role AS role`,
          { id: noteId },
        )) as { id: string; to: string; role: string | null }[])
      : [];
  // A deleted note is archived, its links closed and its chunks removed. A full check lists only
  // the files still in the vault, so note nodes whose path is not in that list take the same path
  // (FEAT-007 behaviour 4, FEAT-013 behaviour 3).
  // Nodes this run wrote: their stored priority is recomputed after the run lands (03 · Priority).
  const written = new Set<string>();
  const archiveNote = async (path: string) => {
    const row = byPath.get(path);
    if (!row) return;
    // FEAT-075: archiving a note has no proposal form, so a batch run reports the deletion instead.
    if (proposing) {
      if (row.status === "archived") return;
      find(path, "warning", "note.not-archived", `${path} is gone from the vault. Its note stays until an ingest that a person starts archives it.`);
      for (const e of await store.graph.findEdges({ from: row.id, type: "DESCRIBES", current: true })) {
        notApplied(path, e.to, e.id, "The note file is deleted. The link stays until an ingest that a person starts archives the note and closes it.");
      }
      return;
    }
    const open = await openDescribes(row.id, true);
    await store.graph.atomic(async () => {
      const node = await store.graph.getTypedNode(row.id);
      if (node && node.status !== "archived") {
        await store.graph.replaceNode({ ...toInput(node), status: "archived", last_modified: now() });
        report.archived.push(path);
        written.add(row.id);
      }
      for (const e of open) {
        await store.graph.updateEdge(e.id, { valid_to: now() });
        report.edges_closed++;
      }
      await store.graph.deleteChunks(row.id);
    });
  };
  const present = new Set(check.changes.filter((c) => c.kind !== "deleted").map((c) => c.path));
  const archivePaths = new Set(check.changes.filter((c) => c.kind === "deleted").map((c) => c.path));
  // A file the check found but could not read is still in the vault: it is not archived.
  const unreadable = new Set(check.unreadable);
  if (check.full) {
    for (const path of byPath.keys()) if (!present.has(path) && !unreadable.has(path)) archivePaths.add(path);
  }
  for (const path of [...archivePaths].sort()) await archiveNote(path);

  // ---- pass 1: note nodes, primary entities and primary links ----
  const touched: Touched[] = [];
  const claimed = new Map<string, string>(); // entity ID → path of the note that defines it in this run
  const changes: VaultChange[] = check.changes.filter((x) => x.kind !== "deleted");
  // Read and parse every changed note first, so a note that gives up an entity_id in this run
  // (the ID moves to another note) does not make the new holder look like a duplicate.
  const loaded: { c: VaultChange; abs: string; mtime: string; parsed: ParsedNote }[] = [];
  const declaredBy = new Map<string, string | undefined>(); // stored path → entity_id the note declares now
  const readNote = options.readNote ?? ((abs: string) => readFile(abs, "utf8"));
  // A listed change that cannot be read must be seen again. The cursor stays where it was (behaviour 14).
  // The same holds for a file the check itself could not read.
  let unwritten = unreadable.size > 0;
  for (const path of check.unreadable) find(path, "warning", "file.unreadable", `Could not read ${path}`);
  // FEAT-075: a listed path with no file is reported only. Its note is archived when a change check sees the deletion.
  for (const path of check.missing ?? []) find(path, "warning", "path.not-file", `${path} is not a file in the vault, so it was not read.`);
  for (const c of changes) {
    if (!isTextFile(c.path)) {
      report.needs_text.push(c.path);
      continue;
    }
    const abs = join(vault.root, ...c.path.split("/"));
    try {
      const content = await readNote(abs);
      const mtime = (await stat(abs)).mtime.toISOString();
      const parsed = parseNote(c.path, content);
      loaded.push({ c, abs, mtime, parsed });
      const declared = parsed.front_matter?.entity_id;
      declaredBy.set(c.kind === "renamed" && c.from !== undefined ? c.from : c.path, typeof declared === "string" ? declared.trim() : undefined);
    } catch (e) {
      unwritten = true;
      find(c.path, "warning", "file.unreadable", `Could not read ${c.path}: ${(e as Error).message}`);
    }
  }
  // C-4: one summary vector per note serves the note and the entity it defines (both embed title and
  // summary, 04 · Embedding). They are embedded a window of notes at a time, in full batches.
  const summaryVectors = new Map<string, number[]>();
  for (const [index, { c, abs, mtime, parsed }] of loaded.entries()) {
    if (embed && index % EMBED_WINDOW === 0) {
      summaryVectors.clear();
      const window = loaded.slice(index, index + EMBED_WINDOW);
      const vectors = await embedAll(embed, window.map((l) => summaryText(l.parsed)));
      vectors.forEach((v, i) => summaryVectors.set(window[i]!.c.path, v));
    }
    const vector = summaryVectors.get(c.path);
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
      for (const key of Object.keys(fm)) {
        if (!knownFrontMatterKey(key)) find(c.path, "warning", "front-matter.unknown", `Unknown front matter key "${key}".`);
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
          `MATCH (a:Note)-[e:DESCRIBES]->(b) WHERE b.id = $id AND e.valid_to IS NULL AND ${IN_EFFECT} AND e.role = 'primary' AND a.id <> $note RETURN a.path AS path, a.status AS status`,
          { id: entityId, note: id },
        )) as { path: string; status: string | null }[];
        // A holder that this run rewrites without the ID has given it up.
        const other = holders.find((h) => h.status !== "archived" && h.path !== c.from && !(declaredBy.has(h.path) && declaredBy.get(h.path) !== entityId));
        if (other) {
          find(c.path, "error", "entity-id.duplicate", `entity_id ${entityId} is already defined by ${other.path}.`);
        } else {
          claimed.set(entityId, c.path);
          primary = { id: entityId, type };
        }
      }
    }

    const status = typeof fm?.status === "string" && STATUSES.has(fm.status) ? fm.status : "active";
    // C-5: the note and the entity it defines are written in one transaction, with their vectors.
    await store.graph.atomic(async () => {
      // The entity a primary note defines: created when missing; its title and summary follow the note (03 · Front matter).
      if (primary) {
        const existing = await store.graph.getTypedNode(primary.id);
        // Entities embed from title and summary (04 · Embedding); a node of another kind is refused below.
        if (!existing) {
          // Status is a graph column (03 · §19.1). A new entity is active; the note's status is not copied.
          // FEAT-075: a batch run proposes it, so it waits in the review queue with its primary link.
          await batchStore.graph.writeNode({
            id: primary.id,
            kind: "entity",
            layer: "core",
            type: primary.type.name,
            state: "baseline",
            title: parsed.title,
            summary: parsed.summary,
            // FEAT-070: a new entity starts unrated; nobody judged its relevance yet.
            status: proposing ? PROPOSED : "active",
            evidence: [c.path],
            created_by: WRITER,
            created_at: now(),
            last_modified: mtime,
            ...(vector ? { embedding: vector } : {}),
          });
          (proposing ? report.proposed! : report.entities_created).push(primary.id);
          written.add(primary.id);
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
          written.add(primary.id);
        }
      }
      const domain = primary ? primary.type.domain : domainOfFile(model, vault.root, workspace, abs);

      const note: NodeInput = {
        id,
        kind: "note",
        layer: "core",
        domain,
        title: parsed.title,
        summary: parsed.summary,
        status,
        // FEAT-070: a note has no confidence; its relations carry the meaning.
        evidence: [c.path],
        created_by: WRITER,
        created_at: now(),
        last_modified: mtime,
        ...(vector ? { embedding: vector } : {}),
        note: {
          path: c.path,
          content_hash: c.content_hash,
          note_kind: typeof fm?.note_kind === "string" ? fm.note_kind : undefined,
          front_matter: fm ?? undefined,
        },
      };
      if (previous) {
        const stored = await store.graph.getTypedNode(previous.id);
        const generic = await store.graph.getNode(previous.id);
        // Editing or renaming a note keeps what the graph learned about it: aliases, usage and priority (03 · Priority).
        // An ignore mark lives only in generic props (01 · Items, batches and undo). A rewrite keeps that one key.
        const ignored = ignoredMark(generic?.props);
        await store.graph.replaceNode({
          ...note,
          ...(ignored ? { props: ignored } : {}),
          created_at: stored?.created_at ?? undefined,
          created_by: stored?.created_by ?? WRITER,
          ...(stored
            ? {
                aliases: stored.aliases,
                last_seen: stored.last_seen ?? undefined,
                use_count: stored.use_count,
                priority: stored.priority ?? undefined,
              }
            : {}),
        });
        if (c.kind === "renamed" && c.from !== undefined && c.from !== c.path) {
          report.renamed.push({ from: c.from, to: c.path });
          byPath.delete(c.from);
        } else report.updated.push(c.path);
      } else report.added.push(c.path);
      if (!previous) await store.graph.writeNode(note);
    });
    written.add(id);
    byPath.set(c.path, { id, path: c.path, status });
    touched.push({ id, path: c.path, parsed, hash: c.content_hash ?? "", embedded: vector !== undefined, ...(primary ? { primary: primary.id } : {}) });
  }

  // ---- notes outside this run that name an entity this run defines and miss its link: their links resolve now ----
  // A `related_entity_ids` entry whose entity did not exist yet was only reported; without this the
  // link would wait until the note changed again (03 · Front matter, D18). A defined entity, not only a
  // created one, so a run that failed on an unreadable note retries that note when the cursor did not move.
  const defined = new Set(touched.map((t) => t.primary).filter((id): id is string => id !== undefined));
  if (hasTypes && defined.size > 0) {
    const inRun = new Set(touched.map((t) => t.id));
    // C-6: only notes whose front matter names a defined entity come back; the JSON check below confirms each.
    const stored = (await store.graph.readQuery(
      "MATCH (n:Note) WHERE (n.status IS NULL OR n.status <> 'archived') AND NOT n.id IN $skip AND size(list_filter($ids, x -> contains(n.front_matter, x))) > 0 RETURN n.id AS id, n.path AS path, n.status AS status, n.front_matter AS fm ORDER BY n.id",
      { ids: [...defined], skip: [...inRun] },
    )) as {
      id: string;
      path: string;
      status: string | null;
      fm: unknown;
    }[];
    for (const row of stored) {
      if (inRun.has(row.id) || row.status === "archived" || !isTextFile(row.path)) continue;
      const fm = typeof row.fm === "string" ? safeJson(row.fm) : row.fm;
      const related = stringList((fm as Record<string, unknown> | null | undefined)?.related_entity_ids);
      if (!related.some((r) => defined.has(r))) continue;
      const open = await openDescribes(row.id);
      if (related.every((r) => !defined.has(r) || open.some((e) => e.to === r))) continue;
      let content: string;
      try {
        content = await readFile(join(vault.root, ...row.path.split("/")), "utf8");
      } catch (e) {
        // A file that is gone is reported by the next check. Any other failure stops the run before the cursor moves.
        if ((e as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw e;
      }
      const primary = open.find((e) => e.role === "primary")?.to;
      touched.push({ id: row.id, path: row.path, parsed: parseNote(row.path, content), hash: "", ...(primary ? { primary } : {}) });
      report.relinked.push(row.path);
    }
  }

  // ---- pass 2: supporting links, reconciliation of DESCRIBES, chunks ----
  // C-4: a window of notes is embedded together (chunks, and summaries pass 1 did not write).
  // C-5: each note's links and chunks are then written in one transaction; reads and provider calls stay outside it.
  for (let from = 0; from < touched.length; from += EMBED_WINDOW) {
    const window = touched.slice(from, from + EMBED_WINDOW);
    const chunkVectors = new Map<string, number[][]>();
    const lateSummaries = new Map<string, number[]>();
    if (embed) {
      const texts: string[] = [];
      const owners: { id: string; summary: boolean }[] = [];
      for (const t of window) {
        for (const s of t.parsed.sections) {
          texts.push([...s.heading_path, s.text].join("\n"));
          owners.push({ id: t.id, summary: false });
        }
        if (!t.embedded) {
          texts.push(summaryText(t.parsed));
          owners.push({ id: t.id, summary: true });
        }
      }
      const vectors = await embedAll(embed, texts);
      vectors.forEach((v, i) => {
        const owner = owners[i]!;
        if (owner.summary) lateSummaries.set(owner.id, v);
        else chunkVectors.set(owner.id, [...(chunkVectors.get(owner.id) ?? []), v]);
      });
    }

    for (const t of window) {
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
      const current = await openDescribes(t.id);
      const vectors = chunkVectors.get(t.id) ?? [];
      const summary = lateSummaries.get(t.id);
      const pending = await pendingLinks(t.id, !proposing);
      // FEAT-075: a proposal that waits or was rejected is left alone. A batch run names a rejected one; a person's run warns.
      const leave = (e: StoredEdge, to: string, what: string) => {
        if (e.status !== REJECTED) return;
        if (proposing) notApplied(t.path, to, e.id, `A person rejected this ${what}. It stays rejected, and the run does not propose it again. Change the front matter back, or ask a person to make the change.`);
        else find(t.path, "warning", "link.rejected", `The front matter asks for a ${what} to ${to} that a person rejected from an agent's ingest run. Change the front matter back, or make the change in the graph.`);
      };

      await store.graph.atomic(async () => {
        // Front matter is authoritative for the links it declares (03 · Front matter, D18). A link with
        // no role is supporting, as write-back declares it.
        const roleOf = (e: (typeof current)[number]) => e.role ?? "supporting";
        for (const e of current) {
          if (wanted.get(e.to) === roleOf(e)) continue;
          const change = pending.changes.get(e.id);
          if (change) {
            leave(change, e.to, change.props.retire === true ? "link close" : "link change");
            continue;
          }
          if (proposing) {
            const want = wanted.get(e.to);
            await proposeLinkChange(t.path, e.id, e.to, want ? { role: want } : { retire: true });
            continue;
          }
          await store.graph.updateEdge(e.id, { valid_to: now() });
          report.edges_closed++;
        }
        for (const [to, role] of wanted) {
          if (current.some((e) => e.to === to && roleOf(e) === role)) continue;
          // FEAT-075: a role change of a current link was proposed above, or waits in review.
          if (current.some((e) => e.to === to && (proposing || pending.changes.has(e.id)))) continue;
          const add = pending.adds.get(to);
          if (add) {
            leave(add, to, "link");
            continue;
          }
          // Every link goes through the edge rules (FEAT-010): catalog check, state and reconciliation.
          const target = await store.graph.getNode(to);
          const result = await proposeEdge(batchStore, model, graphSettings, {
            type: "DESCRIBES",
            from: t.id,
            to,
            state: target?.state === "target" ? "target" : "baseline",
            // FEAT-070: a front matter link starts unrated.
            evidence: [t.path],
            created_by: WRITER,
            props: { role },
            // FEAT-075: a batch run is not a person, so a link a person rejected is not revived (D53).
            ...(proposing ? { propose: true } : { by_person: true }),
          });
          if (result.queued) filed(result);
          else if (result.outcome === "add") report.edges_added++;
          else if (result.outcome === "refused" || result.outcome === "dropped") find(t.path, "warning", "link.refused", `The link to ${to} was not made: ${result.reason}`);
        }

        const linked = [...wanted.keys()];
        const linkedNodes = linked.length > 0 ? await store.graph.getNodes(linked) : [];
        const generic = await store.graph.getNode(t.id);
        // An ignored note is resolved. The unlinked list is the check that would surface it again.
        if (linked.length === 0 && fm?.note_kind !== "hub" && generic?.props.ignored !== true && !isVaultOnly(fm)) report.unlinked.push(t.path);

        await store.graph.deleteChunks(t.id);
        const sections = t.parsed.sections;
        const entity_ids = linkedNodes.map((n) => n.id);
        const entity_types = [...new Set(linkedNodes.map((n) => n.type))];
        const domains = [...new Set(linkedNodes.map((n) => n.domain).filter((d): d is string => d !== null))];
        await store.graph.writeChunks(
          sections.map((s, i) => ({
            id: `${t.id}#${i + 1}`,
            node_id: t.id,
            heading_path: s.heading_path,
            text_ref: `${t.path}#L${s.start}-L${Math.max(s.start, s.end)}`,
            // A passage is found with its context: the note's title, and its summary on the first section.
            terms: termsOf(t.parsed.title, ...(i === 0 && t.parsed.summary ? [t.parsed.summary] : []), ...s.heading_path, s.text),
            ...(vectors[i] ? { embedding: vectors[i] } : {}),
            entity_ids,
            entity_types,
            domains,
          })),
        );
        report.chunks += sections.length;
        // A relinked note was not rewritten in pass 1, so its summary vector is written here.
        if (summary) {
          const stored = await store.graph.getTypedNode(t.id);
          if (stored) {
            const mark = ignoredMark(generic?.props);
            await store.graph.replaceNode({ ...toInput(stored), ...(mark ? { props: mark } : {}), embedding: summary });
          }
        }
      });
    }
  }

  // Behaviour 14: save the cursor only when every listed change was read and written. A file that
  // vanished is still a deletion on the next check; an unreadable file that is still there is tried again.
  if (reviewRun && report.proposed!.length > 0) report.review_batch = reviewRun.id;
  if (unwritten) return report;
  // FEAT-075: a batch run leaves the cursor, so the next run a person starts reads the same changes and applies what it left.
  if (!proposing) await check.save();
  // The cursor moved (or a batch run finished), so this run landed. A throw before save leaves priority and the cursor alone.
  // C-3: only the nodes this run wrote; caid recomputes every node once a day.
  if (written.size > 0) {
    await recomputePriorities(store, {
      ...(options.ranking ? { ranking: options.ranking } : {}),
      ...(options.now ? { now: options.now() } : {}),
      ids: [...written].sort(),
    });
  }
  return report;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The text a note and the entity it defines are embedded from (04 · Embedding). */
function summaryText(parsed: ParsedNote): string {
  return [parsed.title, parsed.summary ?? ""].join("\n");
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

/** The one ignore mark, or nothing. A rewrite must not add a second key. */
function ignoredMark(props: Record<string, unknown> | undefined): { ignored: true } | undefined {
  return props?.ignored === true ? { ignored: true } : undefined;
}

/** Build replaceNode input from a typed row. Keep one ignored mark on a note. */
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
    // The typed read copies ignored from generic props. Write that one key back.
    const mark = ignoredMark(n.props);
    return { ...base, ...(mark ? { props: mark } : {}), note: { path: p.path ?? "", content_hash: p.content_hash, note_kind: p.note_kind, front_matter: p.front_matter } };
  }
  if (n.kind === "source") {
    const p = n.props as { source_kind?: string; locator?: string; content_hash?: string; last_synced?: string };
    return { ...base, source: { source_kind: p.source_kind ?? "", locator: p.locator ?? "", content_hash: p.content_hash, last_synced: p.last_synced } };
  }
  return { ...base, props: n.props };
}
