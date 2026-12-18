// Notifications feed (02 · Notifications, 05 · HTTP API: GET /notifications).
// Distinct from the review queue: reports results of completed work and notify-level actions.
// FEAT-062: plain-language titles, named targets (nodes, notes, edges, files) and a seen state.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { LogEntry } from "../autonomy/index.ts";
import type { IngestReport } from "../ingest/index.ts";
import { listIngestBatches } from "../ingest/batch/batch.ts";
import type { Handler } from "./dispatch.ts";
import { toPosix } from "../paths.ts";

/** A jump target. `label` is the name the user knows it by, when the graph has one (FEAT-062). */
export type NotificationTarget =
  | { kind: "node"; id: string; label?: string }
  | { kind: "note"; id: string; label?: string }
  | { kind: "edge"; id: string; label?: string; from?: string }
  | { kind: "file"; path: string };

export interface NotificationItem {
  id: string;
  /** Short reference shown in the list: NT- plus the action-log line, the batch id, or INGEST. */
  ref: string;
  title: string;
  detail: string;
  kind: "notify" | "result";
  at: string;
  /** True once the user marked it seen (FEAT-062). */
  seen: boolean;
  targets: NotificationTarget[];
}

/** What the list needs from the graph to name its targets. Without it, targets carry ids only. */
export interface NotificationLookup {
  nodes: (ids: string[]) => Promise<{ id: string; title: string }[]>;
  edge: (id: string) => Promise<{ id: string; type: string; from: string; to: string } | undefined>;
}

export interface NotificationsContext {
  workspaceDir: string;
  actionLogPath?: string;
  lastIngest?: () => { report?: IngestReport; error?: string; finished_at: string } | undefined;
  lookup?: NotificationLookup;
}

/** The newest items the list returns by default; the unseen count covers every item. */
export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 500;
const MAX_SEEN_IDS = 5000;

const MAX_TARGETS = 20;
const RESULT_ACTION_CLASSES = new Set<string>(["review.decide", "model.change"]);

function toNotificationTarget(raw: string): NotificationTarget | undefined {
  const value = raw.trim();
  if (value === "" || value === "bulk" || value.startsWith("BATCH-")) return undefined;
  if (value.startsWith("edge:")) {
    const id = value.slice("edge:".length);
    return id ? { kind: "edge", id } : undefined;
  }
  if (value.startsWith("EDG-")) return { kind: "edge", id: value };
  for (const prefix of ["note:", "unclassified:", "ambiguous:"]) {
    if (value.startsWith(prefix)) {
      const id = value.slice(prefix.length);
      return id ? { kind: "note", id } : undefined;
    }
  }
  for (const prefix of ["promotion:", "merge:", "model:", "realization:"]) {
    if (value.startsWith(prefix)) {
      const id = value.slice(prefix.length);
      return id ? { kind: "node", id } : undefined;
    }
  }
  if (value.startsWith("NOTE-")) return { kind: "note", id: value };
  if (value.includes("/") || value.includes("\\") || /\.[A-Za-z0-9]{1,8}$/.test(value)) {
    return { kind: "file", path: toPosix(value) };
  }
  return { kind: "node", id: value };
}

function dedupeTargets(targets: NotificationTarget[]): NotificationTarget[] {
  const seen = new Set<string>();
  const out: NotificationTarget[] = [];
  for (const target of targets) {
    const key = target.kind === "file" ? `file:${target.path}` : `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(target);
    if (out.length >= MAX_TARGETS) break;
  }
  return out;
}

const REVIEW_KIND_LABEL: Record<string, string> = {
  edge: "Edge",
  node: "Node",
  unlinked_note: "Unlinked note",
  unclassified: "Unclassified note",
  ambiguous: "Classification",
  promotion: "Promotion",
  merge: "Merge",
  model_proposal: "Model proposal",
  realization: "Realization",
};
const DECISION_PAST: Record<string, string> = { confirm: "confirmed", reject: "rejected", merge: "merged", reassign: "reassigned" };
const CLASS_TITLE: Record<string, string> = {
  "notes.edit": "Note edited",
  "nodes.organize": "Nodes organized",
  "core.write": "Graph updated",
  "working.write": "Working memory updated",
  "proposals.queue": "Proposal queued",
  "ingest.apply": "Ingest applied",
  "ingest.run": "Notes re-read",
  "review.decide": "Review decided",
  "edge.supersede": "Edge superseded",
  "working.promote": "Working item promoted",
  "working.merge": "Working items merged",
  "node.retire": "Node retired",
  "bulk.change": "Bulk change applied",
  "model.change": "Model change applied",
  "viewpoint.change": "Viewpoint changed",
  "target.realize": "Target realized",
};

function sentence(text: string): string {
  const trimmed = text.trim();
  if (trimmed === "") return "";
  const first = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(first) ? first : `${first}.`;
}

/**
 * Plain-language title and detail for one action-log entry (FEAT-062). The user reads what happened and
 * who did it; the action class and the gate's reason stay in the log. `agent` is the profile of an agent
 * caller ("" without one) and undefined for the user.
 */
export function describeAction(cls: string, summary: string, agent: string | undefined, notify: boolean): { title: string; detail: string } {
  const who = agent === undefined ? "You" : agent ? `Agent ${agent}` : "An agent";
  const tail = notify ? " It ran at notify level, so no review item was opened." : "";
  const review = cls === "review.decide" ? /^(confirm|reject|merge|reassign) ([a-z_]+):(.+)$/.exec(summary) : null;
  if (review) {
    const [, decision = "", kind = ""] = review;
    const label = REVIEW_KIND_LABEL[kind] ?? "Review item";
    const past = DECISION_PAST[decision] ?? decision;
    return { title: `${label} ${past}`, detail: `${who} ${past} this ${label.toLowerCase()} in the review queue.${tail}` };
  }
  const bulk = cls === "review.decide" ? /^bulk-accept above (.+)$/.exec(summary) : null;
  if (bulk) return { title: "Review items accepted in bulk", detail: `${who} accepted every item at or above confidence ${bulk[1]}.${tail}` };
  const title = CLASS_TITLE[cls] ?? sentence(cls).replace(/\.$/, "");
  const body = summary !== "" && summary !== cls ? sentence(summary) : "";
  return { title, detail: `${who}${body ? `: ${body}` : " did this."}${tail}` };
}

function actionLogNotifications(logPath: string): NotificationItem[] {
  if (!existsSync(logPath)) return [];
  let text: string;
  try {
    text = readFileSync(logPath, "utf8");
  } catch {
    return [];
  }
  const items: NotificationItem[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]?.trim();
    if (!line) continue;
    let entry: Partial<LogEntry>;
    try {
      entry = JSON.parse(line) as Partial<LogEntry>;
    } catch {
      continue;
    }
    if (entry.outcome !== "execute" || typeof entry.at !== "string" || typeof entry.class !== "string") continue;
    const isNotify = entry.notify === true;
    const isResult = !isNotify && RESULT_ACTION_CLASSES.has(entry.class);
    if (!isNotify && !isResult) continue;
    const summary = typeof entry.summary === "string" && entry.summary.trim() !== "" ? entry.summary.trim() : "";
    const { title, detail } = describeAction(entry.class, summary, entry.actor === "agent" ? (entry.profile ?? "") : undefined, isNotify);
    const rawTargets = Array.isArray(entry.targets) ? entry.targets.filter((t): t is string => typeof t === "string") : [];
    items.push({
      id: `${isNotify ? "notify" : "action"}:${entry.at}:${i}`,
      ref: `NT-${String(i + 1).padStart(4, "0")}`,
      title,
      detail,
      kind: isNotify ? "notify" : "result",
      at: entry.at,
      seen: false,
      targets: dedupeTargets(rawTargets.flatMap((raw) => {
        const target = toNotificationTarget(raw);
        return target ? [target] : [];
      })),
    });
  }
  return items;
}

function batchNotifications(workspaceDir: string): NotificationItem[] {
  let batches;
  try {
    batches = listIngestBatches(workspaceDir);
  } catch {
    return [];
  }
  const items: NotificationItem[] = [];
  for (const batch of batches) {
    const count = batch.files.length;
    const fileLabel = `${count} file${count === 1 ? "" : "s"}`;
    const targets: NotificationTarget[] = batch.files.slice(0, MAX_TARGETS).map((path) => ({ kind: "file", path }));
    items.push({
      id: `batch:applied:${batch.id}`,
      ref: batch.id,
      seen: false,
      title: batch.commit ? `Ingest batch ${batch.id} applied` : `Ingest batch ${batch.id} recorded`,
      detail: batch.commit ? `${fileLabel} (${batch.commit.slice(0, 7)})` : fileLabel,
      kind: "result",
      at: batch.createdAt,
      targets,
    });
    if (batch.revertedAt) {
      items.push({
        id: `batch:reverted:${batch.id}`,
        ref: batch.id,
        seen: false,
        title: `Ingest batch ${batch.id} reverted`,
        detail: `Reverted ${fileLabel}`,
        kind: "result",
        at: batch.revertedAt,
        targets,
      });
    }
  }
  return items;
}

function ingestRunNotifications(last: { report?: IngestReport; error?: string; finished_at: string } | undefined): NotificationItem[] {
  if (!last) return [];
  if (last.error) {
    return [
      {
        id: `ingest:error:${last.finished_at}`,
        ref: "INGEST",
        seen: false,
        title: "Vault ingest failed",
        detail: last.error,
        kind: "result",
        at: last.finished_at,
        targets: [],
      },
    ];
  }
  const r = last.report;
  if (!r) return [];
  const parts: string[] = [];
  if (r.added.length > 0) parts.push(`${r.added.length} added`);
  if (r.updated.length > 0) parts.push(`${r.updated.length} updated`);
  if (r.renamed.length > 0) parts.push(`${r.renamed.length} renamed`);
  if (r.archived.length > 0) parts.push(`${r.archived.length} archived`);
  if (r.entities_created.length > 0) parts.push(`${r.entities_created.length} entities created`);
  if (r.edges_added > 0) parts.push(`${r.edges_added} edges added`);
  if (r.edges_closed > 0) parts.push(`${r.edges_closed} edges closed`);
  if (r.findings.length > 0) parts.push(`${r.findings.length} finding${r.findings.length === 1 ? "" : "s"}`);
  if (parts.length === 0) return [];
  const fileTargets: NotificationTarget[] = [
    ...r.added,
    ...r.updated,
    ...r.renamed.map((item) => item.to),
    ...r.archived,
    ...r.findings.map((item) => item.path),
  ].map((path) => ({ kind: "file", path }));
  return [
    {
      id: `ingest:run:${last.finished_at}`,
      ref: "INGEST",
      seen: false,
      title: r.full ? "Full vault ingest completed" : "Vault ingest completed",
      detail: parts.join(", "),
      kind: "result",
      at: last.finished_at,
      targets: dedupeTargets(fileTargets),
    },
  ];
}

/** Which items the user marked seen: every item at or before `seen_through`, plus single ids. */
export interface SeenState {
  seen_through: string | null;
  ids: string[];
}

export function seenPath(workspaceDir: string): string {
  return join(workspaceDir, ".state", "notifications", "seen.json");
}

export function readSeen(workspaceDir: string): SeenState {
  try {
    const raw = JSON.parse(readFileSync(seenPath(workspaceDir), "utf8")) as Partial<SeenState>;
    return {
      seen_through: typeof raw.seen_through === "string" ? raw.seen_through : null,
      ids: Array.isArray(raw.ids) ? raw.ids.filter((id): id is string => typeof id === "string") : [],
    };
  } catch {
    return { seen_through: null, ids: [] };
  }
}

function writeSeen(workspaceDir: string, state: SeenState): void {
  const file = seenPath(workspaceDir);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

function isSeen(item: Pick<NotificationItem, "id" | "at">, state: SeenState, ids: ReadonlySet<string>): boolean {
  if (ids.has(item.id)) return true;
  if (state.seen_through === null) return false;
  const at = Date.parse(item.at);
  const through = Date.parse(state.seen_through);
  return Number.isFinite(at) && Number.isFinite(through) && at <= through;
}

/** Aggregate real workspace and service notification items, sorted newest-first by `at`, with their seen state. */
export function listNotifications(ctx: NotificationsContext): NotificationItem[] {
  const logPath = ctx.actionLogPath ?? join(ctx.workspaceDir, ".state", "logs", "actions.jsonl");
  const items: NotificationItem[] = [
    ...actionLogNotifications(logPath),
    ...batchNotifications(ctx.workspaceDir),
    ...ingestRunNotifications(ctx.lastIngest?.()),
  ];
  const seen = readSeen(ctx.workspaceDir);
  const seenIds = new Set(seen.ids);
  for (const item of items) item.seen = isSeen(item, seen, seenIds);
  return items.sort((a, b) => {
    const ta = Date.parse(a.at);
    const tb = Date.parse(b.at);
    const diff = (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    if (diff !== 0) return diff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Mark items seen (FEAT-062). `all` marks every item that exists now; an item that arrives later is unseen.
 * Returns the number of items still unseen.
 */
export function markSeen(ctx: NotificationsContext, request: { ids?: string[]; all?: boolean }): number {
  const items = listNotifications(ctx);
  const state = readSeen(ctx.workspaceDir);
  let next: SeenState;
  if (request.all) {
    let newest = state.seen_through !== null && Number.isFinite(Date.parse(state.seen_through)) ? Date.parse(state.seen_through) : Number.NEGATIVE_INFINITY;
    for (const item of items) {
      const at = Date.parse(item.at);
      if (Number.isFinite(at) && at > newest) newest = at;
    }
    const through = Number.isFinite(newest) ? new Date(newest).toISOString() : state.seen_through;
    // Items without a usable time cannot fall under the watermark, so they are kept by id.
    const undated = items.filter((item) => !Number.isFinite(Date.parse(item.at))).map((item) => item.id);
    next = { seen_through: through, ids: undated };
  } else {
    const known = new Set(items.map((item) => item.id));
    const ids = new Set(state.ids.filter((id) => known.has(id)));
    for (const id of request.ids ?? []) if (known.has(id)) ids.add(id);
    next = { seen_through: state.seen_through, ids: [...ids].slice(-MAX_SEEN_IDS) };
  }
  writeSeen(ctx.workspaceDir, next);
  const seenIds = new Set(next.ids);
  return items.filter((item) => !isSeen(item, next, seenIds)).length;
}

/** Name each target from the graph: a node's or note's title, and an edge as "from RELATION to". */
export async function nameTargets(items: NotificationItem[], lookup: NotificationLookup | undefined): Promise<void> {
  if (!lookup) return;
  const edges = new Map<string, { id: string; type: string; from: string; to: string }>();
  const edgeIds = new Set<string>();
  for (const item of items) for (const t of item.targets) if (t.kind === "edge") edgeIds.add(t.id);
  for (const id of edgeIds) {
    try {
      const edge = await lookup.edge(id);
      if (edge) edges.set(id, edge);
    } catch {
      // An edge that cannot be read keeps its id.
    }
  }
  const nodeIds = new Set<string>();
  for (const item of items) {
    for (const t of item.targets) {
      if (t.kind === "node" || t.kind === "note") nodeIds.add(t.id);
    }
  }
  for (const edge of edges.values()) {
    nodeIds.add(edge.from);
    nodeIds.add(edge.to);
  }
  const titles = new Map<string, string>();
  if (nodeIds.size > 0) {
    try {
      for (const node of await lookup.nodes([...nodeIds])) if (node.title) titles.set(node.id, node.title);
    } catch {
      // Without names, targets keep their ids.
    }
  }
  for (const item of items) {
    for (const t of item.targets) {
      if (t.kind === "node" || t.kind === "note") {
        const title = titles.get(t.id);
        if (title) t.label = title;
      } else if (t.kind === "edge") {
        const edge = edges.get(t.id);
        if (!edge) continue;
        t.from = edge.from;
        t.label = `${titles.get(edge.from) ?? edge.from} ${edge.type} ${titles.get(edge.to) ?? edge.to}`;
      }
    }
  }
}

function limitOf(raw: unknown): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(n, MAX_LIMIT);
}

export function notificationHandlers(ctx: NotificationsContext): Record<string, Handler> {
  return {
    "notifications.list": async (req) => {
      const all = listNotifications(ctx);
      const items = all.slice(0, limitOf(req.query.limit));
      await nameTargets(items, ctx.lookup);
      return { items, unseen: all.filter((item) => !item.seen).length, total: all.length };
    },
    "notifications.seen": async (req) => {
      const ids = Array.isArray(req.body.ids) ? req.body.ids.filter((id): id is string => typeof id === "string") : [];
      return { unseen: markSeen(ctx, { ids, all: req.body.all === true }) };
    },
  };
}
