// Notifications feed (02 · Notifications, 05 · HTTP API: GET /notifications).
// Distinct from the review queue: reports results of completed work and notify-level actions.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LogEntry } from "../autonomy/index.ts";
import type { IngestReport } from "../ingest/index.ts";
import { listIngestBatches } from "../ingest/batch/batch.ts";
import type { Handler } from "./dispatch.ts";
import { toPosix } from "../paths.ts";

export type NotificationTarget =
  | { kind: "node"; id: string }
  | { kind: "note"; id: string }
  | { kind: "file"; path: string };

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  kind: "notify" | "result";
  at: string;
  targets: NotificationTarget[];
}

export interface NotificationsContext {
  workspaceDir: string;
  actionLogPath?: string;
  lastIngest?: () => { report?: IngestReport; error?: string; finished_at: string } | undefined;
}

const MAX_TARGETS = 20;
const RESULT_ACTION_CLASSES = new Set<string>(["review.decide", "model.change"]);

function toNotificationTarget(raw: string): NotificationTarget | undefined {
  const value = raw.trim();
  if (value === "" || value === "bulk" || value.startsWith("edge:") || value.startsWith("BATCH-")) return undefined;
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
    const actor = entry.actor === "agent" ? (entry.profile ? `agent/${entry.profile}` : "agent") : "user";
    const summary = typeof entry.summary === "string" && entry.summary.trim() !== "" ? entry.summary.trim() : entry.class;
    const reason = typeof entry.reason === "string" && entry.reason.trim() !== "" ? entry.reason.trim() : "Executed.";
    const rawTargets = Array.isArray(entry.targets) ? entry.targets.filter((t): t is string => typeof t === "string") : [];
    items.push({
      id: `${isNotify ? "notify" : "action"}:${entry.at}:${i}`,
      title: summary,
      detail: `${entry.class} (${actor}): ${reason}`,
      kind: isNotify ? "notify" : "result",
      at: entry.at,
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
      title: batch.commit ? `Ingest batch ${batch.id} applied` : `Ingest batch ${batch.id} recorded`,
      detail: batch.commit ? `${fileLabel} (${batch.commit.slice(0, 7)})` : fileLabel,
      kind: "result",
      at: batch.createdAt,
      targets,
    });
    if (batch.revertedAt) {
      items.push({
        id: `batch:reverted:${batch.id}`,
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
      title: r.full ? "Full vault ingest completed" : "Vault ingest completed",
      detail: parts.join(", "),
      kind: "result",
      at: last.finished_at,
      targets: dedupeTargets(fileTargets),
    },
  ];
}

/** Aggregate real workspace and service notification items, sorted newest-first by `at`. */
export function listNotifications(ctx: NotificationsContext): NotificationItem[] {
  const logPath = ctx.actionLogPath ?? join(ctx.workspaceDir, ".state", "logs", "actions.jsonl");
  const items: NotificationItem[] = [
    ...actionLogNotifications(logPath),
    ...batchNotifications(ctx.workspaceDir),
    ...ingestRunNotifications(ctx.lastIngest?.()),
  ];
  return items.sort((a, b) => {
    const ta = Date.parse(a.at);
    const tb = Date.parse(b.at);
    const diff = (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    if (diff !== 0) return diff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function notificationHandlers(ctx: NotificationsContext): Record<string, Handler> {
  return {
    "notifications.list": async () => ({ items: listNotifications(ctx) }),
  };
}
