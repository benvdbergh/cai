// Apply an approved cold-start plan (FEAT-023; 01 · Cold start, step 3 and Items, batches and undo).
// A dry run writes nothing. A real apply moves each file into its domain placement,
// writes the front matter, and records one Git commit with trailer CAI-Batch.
// The caller admits each note. The default admits a user and queues an agent.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { stringify } from "yaml";
import { readVaultConfig } from "../../../connectors/vault/index.ts";
import { mintId } from "../../graph/ids.ts";
import { DEFAULT_GRAPH_SETTINGS, proposeEdge } from "../../graph/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import { newNoteId, WRITER } from "../ingest.ts";
import { appendPendingBatch, IngestBatchError, recordIngestBatch } from "../batch/batch.ts";
import { frontMatterClose } from "../parse.ts";
import type { NodeInput, Store, StoredNode } from "../../store/index.ts";
import { planVault, type PlanOptions } from "./plan.ts";
import type { IngestBatchRecord, LinkProposal, PlanNote, PlanReport } from "./types.ts";
import { posixRelative } from "../../paths.ts";

export type ApplyAdmit = "execute" | "queue";

export interface ApplyOptions extends PlanOptions {
  /** Omit it, or pass true, to write nothing. Only false can write. */
  dry_run?: boolean;
  /** A user is admitted. An agent is queued unless `admit` says otherwise. */
  actor?: "user" | "agent";
  /**
   * Decide one approved note. `execute` writes it. `queue` stores it and does not write the file.
   * Omit it to admit a user and queue an agent (the default levels).
   */
  admit?: (note: PlanNote) => ApplyAdmit;
  /** Store ambiguous and unclassified notes in the graph. A dry run never stores them. */
  storeReview?: boolean;
}

export interface LinkFinding {
  path: string;
  to: string;
  reason: string;
}

export interface ApplyResult {
  dry_run: boolean;
  applied: boolean;
  held?: string;
  plan: PlanReport;
  batch: IngestBatchRecord | null;
  written: string[];
  notes_created: string[];
  entities_created: string[];
  links_created: number;
  link_findings: LinkFinding[];
  /** Vault paths that were queued and not written. */
  queued: string[];
}

const STATUSES = new Set(["draft", "active", "deprecated", "archived"]);

/** Write front matter and keep the note body. Existing keys stay unless the diff removed them. */
export function renderNote(original: string, fm: Record<string, unknown>): string {
  const nl = original.includes("\r\n") ? "\r\n" : "\n";
  const text = original.replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);
  const close = frontMatterClose(lines);
  const body = close > 0 ? lines.slice(close + 1) : lines;
  const yaml = stringify(fm, { lineWidth: 0 }).replace(/\r?\n$/, "");
  return `---${nl}${yaml.split(/\r?\n/).join(nl)}${nl}---${nl}${body.join(nl)}`;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

interface Prepared {
  note: PlanNote;
  abs: string;
  noteId: string;
  createdNote: boolean;
  hash: string;
  mtime: string;
  previous?: StoredNode;
  ignored?: { ignored: true };
}

function approved(note: PlanNote): boolean {
  return note.status === "linked" || note.status === "planned" || note.status === "hub";
}

function makesEntity(note: PlanNote): note is PlanNote & { entity_id: string; type: { value: string } } {
  return (note.status === "linked" || note.status === "planned") && typeof note.entity_id === "string" && typeof note.type.value === "string";
}

async function prepare(store: Store, vaultRoot: string, note: PlanNote, existing: Map<string, string>): Promise<Prepared> {
  const abs = join(vaultRoot, ...note.path.split("/"));
  const bytes = await readFile(abs);
  const info = await stat(abs);
  const previousId = existing.get(note.path);
  const previous = previousId ? await store.graph.getTypedNode(previousId) : undefined;
  const generic = previousId ? await store.graph.getNode(previousId) : undefined;
  return {
    note,
    abs,
    noteId: previousId ?? newNoteId(),
    createdNote: previousId === undefined,
    hash: createHash("sha256").update(bytes).digest("hex"),
    mtime: info.mtime.toISOString(),
    ...(previous ? { previous } : {}),
    ...(generic?.props.ignored === true ? { ignored: { ignored: true as const } } : {}),
  };
}

function noteInput(item: Prepared, now: string): NodeInput {
  const fm = item.note.front_matter;
  const title = asString(fm.title) ?? item.note.path;
  const summary = asString(fm.summary);
  const status = typeof fm.status === "string" && STATUSES.has(fm.status) ? fm.status : "active";
  const kind = asString(fm.note_kind);
  const previous = item.previous;
  return {
    id: item.noteId,
    kind: "note",
    layer: "core",
    domain: item.note.domain.value ?? undefined,
    title,
    ...(summary ? { summary } : {}),
    status,
    // FEAT-070: a note has no confidence.
    evidence: [...new Set([...(previous?.evidence ?? []), item.note.path])],
    created_by: previous?.created_by ?? WRITER,
    created_at: previous?.created_at ?? now,
    last_modified: item.mtime,
    ...(previous
      ? {
          aliases: previous.aliases,
          last_seen: previous.last_seen ?? undefined,
          use_count: previous.use_count,
          priority: previous.priority ?? undefined,
        }
      : {}),
    ...(item.ignored ? { props: item.ignored } : {}),
    note: {
      path: item.note.path,
      content_hash: item.hash,
      ...(kind ? { note_kind: kind } : {}),
      front_matter: fm,
    },
  };
}

async function writeNoteAndEntity(store: Store, item: Prepared, now: string, entities: Set<string>): Promise<boolean> {
  const input = noteInput(item, now);
  if (item.createdNote) await store.graph.writeNode(input);
  else await store.graph.replaceNode(input);
  if (!makesEntity(item.note) || entities.has(item.note.entity_id)) return false;
  const fm = item.note.front_matter;
  await store.graph.writeNode({
    id: item.note.entity_id,
    kind: "entity",
    layer: "core",
    type: item.note.type.value,
    state: "baseline",
    title: asString(fm.title) ?? item.note.path,
    ...(asString(fm.summary) ? { summary: asString(fm.summary) } : {}),
    // FEAT-070: a new core node starts unrated. The plan showed the type score; it is not the node's confidence.
    status: "active",
    evidence: [item.note.path],
    created_by: WRITER,
    created_at: now,
    last_modified: item.mtime,
  });
  entities.add(item.note.entity_id);
  return true;
}

async function writeLinks(store: Store, model: ModelLoadResult, item: Prepared, findings: LinkFinding[], byPerson: boolean): Promise<number> {
  let added = 0;
  for (const link of item.note.links) {
    const finding = await writeLink(store, model, item, link, byPerson);
    if (finding === "added") added += 1;
    else if (finding) findings.push(finding);
  }
  return added;
}

/**
 * Write one link of an applied note. A person who applies the plan declares it, so it applies at
 * once, unrated (FEAT-070). An agent's apply is a pipeline, so the link is a proposal (AC-070.11).
 * The plan's score says only whether the link can be made; it is not the link's confidence.
 */
async function writeLink(store: Store, model: ModelLoadResult, item: Prepared, link: LinkProposal, byPerson: boolean): Promise<"added" | LinkFinding | undefined> {
  if (!(link.confidence > 0)) return undefined;
  const target = await store.graph.getNode(link.to);
  if (!target || target.kind !== "entity") return { path: item.note.path, to: link.to, reason: "The entity does not exist." };
  const result = await proposeEdge(store, model, DEFAULT_GRAPH_SETTINGS, {
    type: "DESCRIBES",
    from: item.noteId,
    to: link.to,
    state: target.state === "target" ? "target" : "baseline",
    evidence: link.evidence.length > 0 ? link.evidence : [item.note.path],
    created_by: WRITER,
    props: { role: link.role },
    by_person: byPerson,
    ...(byPerson ? {} : { propose: true }),
  });
  if (target.state === "target" && target.props.realization_rejected !== true && result.outcome !== "refused" && result.outcome !== "dropped") {
    await store.graph.updateNode(target.id, { props: { realization_candidate: { evidence: item.note.path, note: item.noteId } } });
  }
  if (result.outcome === "add") return "added";
  if (result.outcome === "refused" || result.outcome === "dropped") return { path: item.note.path, to: link.to, reason: result.reason };
  return undefined;
}

function vaultAbs(root: string, rel: string): string {
  return join(root, ...rel.split("/"));
}

function repoRel(workspace: string, abs: string): string {
  return posixRelative(workspace, abs);
}

function reviewMark(note: PlanNote): "ambiguous" | "unclassified" | undefined {
  if (note.status !== "review") return undefined;
  const text = note.review_reasons.join(" ");
  if (text.includes("ambiguous") || text.includes("more than one type")) return "ambiguous";
  return "unclassified";
}

async function storeWaitingNote(store: Store, note: PlanNote, existing: Map<string, string>, now: string, queued: boolean): Promise<void> {
  const mark = reviewMark(note);
  if (!queued && mark === undefined) return;
  const previousId = existing.get(note.path);
  if (previousId) {
    const previous = await store.graph.getNode(previousId);
    if (previous?.props.classification_rejected === true) return;
  }
  const props: Record<string, unknown> = queued
    ? { ingest_proposal: { placement: note.placement.value, type: note.type.value, score: note.type.confidence } }
    : mark === "ambiguous"
      ? {
          ambiguous_classification: {
            domain: note.domain.value,
            type: note.type.value,
            confidence: note.domain.confidence,
            reasons: note.review_reasons,
          },
          unclassified: null,
        }
      : { unclassified: true, review_reasons: note.review_reasons, ambiguous_classification: null };
  // A note in the graph keeps its title, columns and props: only the review keys merge in. A note has no confidence (FEAT-070).
  if (previousId) {
    await store.graph.updateNode(previousId, { props });
    return;
  }
  const id = newNoteId();
  const input: NodeInput = {
    id,
    kind: "note",
    layer: "core",
    title: note.path,
    status: "active",
    evidence: [note.path],
    created_by: WRITER,
    created_at: now,
    last_modified: now,
    props,
    note: { path: note.path },
  };
  await store.graph.writeNode(input);
  existing.set(note.path, id);
}

/** Refuse the plan before the first move when two notes share a placement or a different file holds one (FEAT-023 behaviour 16). */
async function checkPlacements(vaultRoot: string, notes: readonly PlanNote[]): Promise<void> {
  const key = (path: string) => (process.platform === "win32" ? path.toLowerCase() : path);
  const seen = new Map<string, string>();
  for (const note of notes) {
    const dest = note.placement.value;
    const other = seen.get(key(dest));
    if (other !== undefined) throw new IngestBatchError("conflict", `${other} and ${note.path} share the placement ${dest}. Apply moved no file.`);
    seen.set(key(dest), note.path);
    if (key(dest) === key(note.path)) continue;
    const taken = await stat(vaultAbs(vaultRoot, dest)).then(
      () => true,
      () => false,
    );
    if (taken) throw new IngestBatchError("conflict", `A file is already at ${dest}, the placement of ${note.path}. Apply moved no file.`);
  }
}

/** Move the note to its placement and write the front matter. Return the repo paths in the commit. */
async function writePlacement(workspace: string, vaultRoot: string, note: PlanNote): Promise<{ vaultPath: string; files: string[] } | undefined> {
  const sourceAbs = vaultAbs(vaultRoot, note.path);
  const destRel = note.placement.value;
  const destAbs = vaultAbs(vaultRoot, destRel);
  const original = await readFile(sourceAbs, "utf8");
  const next = note.diff.length === 0 ? original : renderNote(original, note.front_matter);
  const moved = destRel !== note.path;
  if (!moved && next === original) return undefined;
  if (moved) await mkdir(dirname(destAbs), { recursive: true });
  if (moved) await rename(sourceAbs, destAbs);
  await writeFile(destAbs, next, "utf8");
  const files = [repoRel(workspace, destAbs)];
  if (moved) files.unshift(repoRel(workspace, sourceAbs));
  return { vaultPath: destRel, files };
}

async function existingNotes(store: Store): Promise<Map<string, string>> {
  const rows = await store.graph.listNotes();
  const out = new Map<string, string>();
  for (const row of rows) {
    if (row.status === "archived" || typeof row.path !== "string" || typeof row.id !== "string") continue;
    out.set(row.path, row.id);
  }
  return out;
}

/**
 * Apply the approved part of the plan.
 * A dry run writes nothing. Each approved note is executed or queued.
 * An executed note moves into the domain tree. One Git commit records the batch.
 * Ambiguous and unclassified notes are stored in the graph. The file is not written.
 */
export async function applyVault(workspaceDir: string, model: ModelLoadResult, store: Store, options: ApplyOptions = {}): Promise<ApplyResult> {
  const workspace = resolve(workspaceDir);
  const plan = await planVault(workspace, model, { ...options, store });
  const requested = options.dry_run === false;
  const base: ApplyResult = {
    dry_run: !requested,
    applied: false,
    ...(requested ? {} : { held: "Apply is a dry run." }),
    plan,
    batch: null,
    written: [],
    notes_created: [],
    entities_created: [],
    links_created: 0,
    link_findings: [],
    queued: [],
  };
  if (!requested) return base;

  const admit = options.admit ?? ((note: PlanNote) => (options.actor === "user" ? "execute" : "queue"));
  const executeNotes: PlanNote[] = [];
  const queueNotes: PlanNote[] = [];
  for (const note of plan.notes.filter(approved)) {
    if (admit(note) === "execute") executeNotes.push(note);
    else queueNotes.push(note);
  }

  const vault = readVaultConfig(workspace);
  const existing = await existingNotes(store);
  const now = new Date().toISOString();
  if (options.storeReview !== false) {
    for (const note of plan.notes) {
      if (reviewMark(note) === undefined) continue;
      await storeWaitingNote(store, note, existing, now, false);
    }
  }
  // The queued proposals are review-queue entries: they are written only when proposals.queue executes.
  if (options.storeReview !== false) for (const note of queueNotes) await storeWaitingNote(store, note, existing, now, true);
  await checkPlacements(vault.root, executeNotes);

  const written: string[] = [];
  const commitFiles: string[] = [];
  const prepared: Prepared[] = [];
  const notes_created: string[] = [];
  const entities_created: string[] = [];
  const link_findings: LinkFinding[] = [];
  let links_created = 0;
  let batch: IngestBatchRecord | null;
  try {
    for (const note of executeNotes) {
      const moved = await writePlacement(workspace, vault.root, note);
      const vaultPath = moved?.vaultPath ?? note.path;
      if (moved) {
        written.push(moved.vaultPath);
        for (const file of moved.files) if (!commitFiles.includes(file)) commitFiles.push(file);
      }
      const sourceId = existing.get(note.path);
      if (sourceId && vaultPath !== note.path) existing.set(vaultPath, sourceId);
      prepared.push(await prepare(store, vault.root, { ...note, path: vaultPath }, existing));
    }
    const knownEntities = new Set<string>();
    for (const item of prepared) {
      if (!makesEntity(item.note)) continue;
      const node = await store.graph.getTypedNode(item.note.entity_id);
      if (node?.kind === "entity") knownEntities.add(item.note.entity_id);
    }

    await store.graph.atomic(async () => {
      for (const item of prepared) {
        const created = await writeNoteAndEntity(store, item, now, knownEntities);
        if (item.createdNote) notes_created.push(item.noteId);
        if (created && makesEntity(item.note)) entities_created.push(item.note.entity_id);
      }
      for (const item of prepared) links_created += await writeLinks(store, model, item, link_findings, options.actor === "user");
    });

    batch = commitFiles.length > 0 ? await recordIngestBatch(workspace, { id: mintId("BATCH"), files: commitFiles }, new Date(now)) : null;
  } catch (e) {
    // FEAT-026 behaviour 11: keep the moved files, append a record with commit null, and report the failure.
    if (commitFiles.length === 0) throw e;
    let pending: string;
    try {
      pending = `Batch ${appendPendingBatch(workspace, commitFiles, new Date(now)).id} lists the moved files with no commit.`;
    } catch (inner) {
      pending = `The pending batch record was not written either: ${(inner as Error).message}`;
    }
    throw new IngestBatchError("conflict", `Apply did not complete: ${(e as Error).message} ${pending}`);
  }
  const queued = queueNotes.map((note) => note.path);
  const applied = executeNotes.length > 0;
  return {
    ...base,
    dry_run: false,
    applied,
    ...(applied ? {} : { held: "Apply waits for a person." }),
    written,
    notes_created,
    entities_created,
    links_created,
    link_findings,
    queued,
    batch,
  };
}
