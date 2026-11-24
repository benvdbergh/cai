// Apply an approved cold-start plan (FEAT-023; 01 · Cold start, step 3).
// A write runs only when dry_run is false and the caller is a user.
// Apply does not move files and does not commit Git.
import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { stringify } from "yaml";
import { readVaultConfig } from "../../../connectors/vault/index.ts";
import { DEFAULT_GRAPH_SETTINGS, proposeEdge } from "../../graph/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import { newNoteId, WRITER } from "../ingest.ts";
import type { NodeInput, Store, StoredNode } from "../../store/index.ts";
import { appendIngestBatch } from "./batch.ts";
import { planVault, type PlanOptions } from "./plan.ts";
import type { IngestBatchRecord, LinkProposal, PlanNote, PlanReport } from "./types.ts";

export interface ApplyOptions extends PlanOptions {
  /** Omit it, or pass true, to write nothing. Only false can write. */
  dry_run?: boolean;
  /** Only "user" can write. An agent call returns the plan and writes nothing. */
  actor?: "user" | "agent";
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
}

const STATUSES = new Set(["draft", "active", "deprecated", "archived"]);

/** Write front matter and keep the note body. Existing keys stay unless the diff removed them. */
export function renderNote(original: string, fm: Record<string, unknown>): string {
  const nl = original.includes("\r\n") ? "\r\n" : "\n";
  const text = original.replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);
  let body = lines;
  if (lines[0]?.trim() === "---") {
    const close = lines.findIndex((line, i) => i > 0 && (line.trim() === "---" || line.trim() === "..."));
    if (close > 0) body = lines.slice(close + 1);
  }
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
    confidence: 1,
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
    confidence: item.note.type.confidence,
    status: "active",
    evidence: [item.note.path],
    created_by: WRITER,
    created_at: now,
    last_modified: item.mtime,
  });
  entities.add(item.note.entity_id);
  return true;
}

async function writeLinks(store: Store, model: ModelLoadResult, item: Prepared, findings: LinkFinding[]): Promise<number> {
  let added = 0;
  for (const link of item.note.links) {
    const finding = await writeLink(store, model, item, link);
    if (finding === "added") added += 1;
    else if (finding) findings.push(finding);
  }
  return added;
}

async function writeLink(store: Store, model: ModelLoadResult, item: Prepared, link: LinkProposal): Promise<"added" | LinkFinding | undefined> {
  if (!(link.confidence > 0)) return undefined;
  const target = await store.graph.getNode(link.to);
  if (!target || target.kind !== "entity") return { path: item.note.path, to: link.to, reason: "The entity does not exist." };
  const result = await proposeEdge(store, model, DEFAULT_GRAPH_SETTINGS, {
    type: "DESCRIBES",
    from: item.noteId,
    to: link.to,
    state: target.state === "target" ? "target" : "baseline",
    confidence: link.confidence,
    evidence: link.evidence.length > 0 ? link.evidence : [item.note.path],
    created_by: WRITER,
    props: { role: link.role },
    by_person: true,
  });
  if (result.outcome === "add") return "added";
  if (result.outcome === "refused" || result.outcome === "dropped") return { path: item.note.path, to: link.to, reason: result.reason };
  return undefined;
}

async function existingNotes(store: Store): Promise<Map<string, string>> {
  const rows = await store.graph.readQuery("MATCH (n:Note) RETURN n.id AS id, n.path AS path, n.status AS status");
  const out = new Map<string, string>();
  for (const row of rows) {
    if (row.status === "archived" || typeof row.path !== "string" || typeof row.id !== "string") continue;
    out.set(row.path, row.id);
  }
  return out;
}

/**
 * Apply the approved part of the plan.
 * The call writes only when `dry_run` is false and `actor` is `user`.
 * Ambiguous notes are not written. Existing front matter keys change only when the diff lists the change.
 */
export async function applyVault(workspaceDir: string, model: ModelLoadResult, store: Store, options: ApplyOptions = {}): Promise<ApplyResult> {
  const workspace = resolve(workspaceDir);
  const plan = await planVault(workspace, model, { ...options, store });
  const write = options.dry_run === false && options.actor === "user";
  const held = write ? undefined : options.dry_run === false && options.actor !== "user" ? "Only a user can apply." : "Apply is a dry run.";
  const base: ApplyResult = {
    dry_run: !write,
    applied: write,
    ...(held ? { held } : {}),
    plan,
    batch: null,
    written: [],
    notes_created: [],
    entities_created: [],
    links_created: 0,
    link_findings: [],
  };
  if (!write) return base;

  const vault = readVaultConfig(workspace);
  const targets = plan.notes.filter(approved);
  const written: string[] = [];
  for (const note of targets) {
    if (note.diff.length === 0) continue;
    const abs = join(vault.root, ...note.path.split("/"));
    const original = await readFile(abs, "utf8");
    const next = renderNote(original, note.front_matter);
    if (next === original) continue;
    await writeFile(abs, next, "utf8");
    written.push(note.path);
  }

  const existing = await existingNotes(store);
  const prepared: Prepared[] = [];
  for (const note of targets) prepared.push(await prepare(store, vault.root, note, existing));
  const knownEntities = new Set<string>();
  for (const item of prepared) {
    if (!makesEntity(item.note)) continue;
    const node = await store.graph.getTypedNode(item.note.entity_id);
    if (node?.kind === "entity") knownEntities.add(item.note.entity_id);
  }

  const now = new Date().toISOString();
  const notes_created: string[] = [];
  const entities_created: string[] = [];
  await store.graph.atomic(async () => {
    for (const item of prepared) {
      const created = await writeNoteAndEntity(store, item, now, knownEntities);
      if (item.createdNote) notes_created.push(item.noteId);
      if (created && makesEntity(item.note)) entities_created.push(item.note.entity_id);
    }
  });

  const link_findings: LinkFinding[] = [];
  let links_created = 0;
  for (const item of prepared) links_created += await writeLinks(store, model, item, link_findings);

  const batch = written.length > 0 ? await appendIngestBatch(workspace, written) : null;
  return { ...base, written, notes_created, entities_created, links_created, link_findings, batch };
}
