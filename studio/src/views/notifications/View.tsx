import { useCallback, useEffect, useMemo, useState } from "react";
import { browserCall, openNodeNote, openStudioView, openVaultNote, type CaidCall } from "../../caid/browser.ts";
import { OfflineFixtureNotice, Page, Segmented } from "../../ui/kit/index.tsx";
import { ViewFrame } from "../../ui/kit/ViewFrame.tsx";
import { useCaidLoad, type ConnectionMode } from "../../ui/useCaidLoad.ts";
import {
  FIXTURE_NOTIFICATIONS,
  type JumpTarget,
  type NotificationKind,
  type NotificationRow,
} from "./fixture.ts";
import { SAMPLES } from "../../samples.ts";
import "./view.css";

export type { JumpTarget, NotificationKind, NotificationRow } from "./fixture.ts";

export const LIST_TITLE = "Notifications";
export const SEPARATION_TEXT = "Separate from the review queue.";
export const EMPTY_TITLE = "No notifications";
export const EMPTY_DETAIL =
  "A notify-level action appears here. Follow-on work after a decision appears here.";
export const UNSEEN_EMPTY_TITLE = "All caught up";
export const UNSEEN_EMPTY_DETAIL = "Every notification is marked as seen.";
export const ERROR_TITLE = "Notifications did not load";
export const ERROR_DETAIL = "The list could not be read. Try again.";
export const LOADING_LABEL = "Loading notifications";
export const MARK_ALL_LABEL = "Mark all as seen";
/** Targets shown before the row offers "more". */
export const VISIBLE_TARGETS = 3;

export interface NotificationsModel {
  status: "loading" | "ready" | "error";
  items: NotificationRow[];
  /** Unseen items in the whole feed; the list may hold only the newest. Defaults to the unseen rows. */
  unseen?: number;
  detail?: string;
}

export interface ViewProps {
  model?: NotificationsModel;
  call?: CaidCall;
  connection?: ConnectionMode;
  onRetry?: () => void;
  onJump?: (target: JumpTarget) => void;
}

const LEDE =
  "Results of work the agent or platform does after a decision, and where a notify-level action is reported. " +
  SEPARATION_TEXT;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Format an ISO-8601 timestamp into a concise relative/calendar label. */
export function formatWhen(at: string, now: Date = new Date()): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const time = `${hh}:${mm}`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfDate) / 86_400_000);
  if (dayDiff === 0) return `today ${time}`;
  if (dayDiff === 1) return `yesterday ${time}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()] ?? ""} ${time}`;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

function parseTarget(raw: unknown): JumpTarget | undefined {
  const row = asRecord(raw);
  if (!row) return undefined;
  const label = text(row.label);
  if (row.kind === "file") {
    const path = text(row.path);
    return path ? { kind: "file", path } : undefined;
  }
  const id = text(row.id);
  if (!id) return undefined;
  if (row.kind === "edge") {
    const from = text(row.from);
    return { kind: "edge", id, ...(label ? { label } : {}), ...(from ? { from } : {}) };
  }
  if (row.kind === "node" || row.kind === "note") return { kind: row.kind, id, ...(label ? { label } : {}) };
  return undefined;
}

export interface NotificationsFeed {
  items: NotificationRow[];
  unseen: number;
}

export function parseNotifications(body: unknown): NotificationsFeed {
  const record = asRecord(body);
  if (!record || !Array.isArray(record.items)) {
    throw new Error("The notifications response has no items array.");
  }
  const items: NotificationRow[] = [];
  for (const entry of record.items) {
    const item = asRecord(entry);
    if (!item || typeof item.id !== "string" || typeof item.title !== "string") continue;
    const kind: NotificationKind = item.kind === "result" ? "result" : "notify";
    const at = typeof item.at === "string" ? item.at : "";
    const targets = Array.isArray(item.targets)
      ? item.targets.map(parseTarget).filter((target): target is JumpTarget => target !== undefined)
      : [];
    items.push({
      id: item.id,
      ref: text(item.ref) ?? item.id,
      title: item.title,
      detail: typeof item.detail === "string" ? item.detail : "",
      kind,
      at,
      when: formatWhen(at),
      seen: item.seen === true,
      targets,
    });
  }
  const unseen =
    typeof record.unseen === "number" && Number.isInteger(record.unseen)
      ? record.unseen
      : items.filter((row) => !row.seen).length;
  return { items, unseen };
}

function baseName(path: string): string {
  const parts = path.split("/").filter((part) => part !== "");
  return parts[parts.length - 1] ?? path;
}

/** The short text on a target chip: the name the user knows, or the id as a fallback. */
export function targetText(target: JumpTarget): string {
  if (target.kind === "file") return baseName(target.path);
  return target.label ?? target.id;
}

/** Where a target leads, for its accessible name and tooltip. */
export function jumpLabel(target: JumpTarget): string {
  if (target.kind === "file") return `Open file ${target.path}`;
  if (target.kind === "note") return `Open note ${target.label ? `${target.label} (${target.id})` : target.id}`;
  if (target.kind === "edge")
    return `Show edge ${target.label ? `${target.label} (${target.id})` : target.id} in the Graph explorer`;
  return `Show ${target.label ? `${target.label} (${target.id})` : target.id} in the Graph explorer`;
}

function targetKey(target: JumpTarget): string {
  return target.kind === "file" ? `file:${target.path}` : `${target.kind}:${target.id}`;
}

/** Nodes and edges open in the Graph explorer; notes and files open in the editor. */
function openTarget(target: JumpTarget, onJump?: (target: JumpTarget) => void): void {
  if (onJump) return onJump(target);
  if (target.kind === "file") openVaultNote(target.path);
  else if (target.kind === "note") openNodeNote(target.id);
  else openStudioView("graph-explorer", target.id);
}

function TargetChip({ target, onOpen }: { target: JumpTarget; onOpen: (target: JumpTarget) => void }) {
  const label = jumpLabel(target);
  return (
    <button
      type="button"
      className="nt-target"
      data-kind={target.kind}
      aria-label={label}
      title={label}
      onClick={() => onOpen(target)}
    >
      <span className="nt-target-kind" aria-hidden="true">
        {target.kind}
      </span>
      <span className="nt-target-text">{targetText(target)}</span>
    </button>
  );
}

function NotificationRowView({
  row,
  onOpen,
  onSeen,
}: {
  row: NotificationRow;
  onOpen: (row: NotificationRow, target: JumpTarget) => void;
  onSeen: (row: NotificationRow) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const extra = row.targets.length - VISIBLE_TARGETS;
  const shown = expanded || extra <= 0 ? row.targets : row.targets.slice(0, VISIBLE_TARGETS);
  return (
    <li className="nt-row" data-seen={row.seen ? "true" : "false"}>
      <span className="nt-ref">
        <span className="nt-dot" aria-hidden="true" />
        <span className="cai-id">{row.ref}</span>
      </span>
      <span className="nt-body">
        <span className="nt-title">
          <span className="nt-title-text">{row.title}</span>
          <span className={`nt-pill nt-pill-${row.kind}`}>{row.kind}</span>
          {row.seen ? null : <span className="nt-hidden">, unseen</span>}
        </span>
        {row.detail ? <span className="nt-detail">{row.detail}</span> : null}
        {row.targets.length > 0 ? (
          <span className="nt-targets" role="group" aria-label={`Links for ${row.ref}`}>
            {shown.map((target) => (
              <TargetChip key={targetKey(target)} target={target} onOpen={(next) => onOpen(row, next)} />
            ))}
            {extra > 0 ? (
              <button
                type="button"
                className="nt-more"
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? "Show fewer" : `+${extra} more`}
              </button>
            ) : null}
          </span>
        ) : null}
      </span>
      <span className="nt-side">
        <time className="nt-time" dateTime={row.at}>
          {row.when}
        </time>
        {row.seen ? null : (
          <button
            type="button"
            className="nt-seen"
            aria-label={`Mark ${row.ref} as seen`}
            title="Mark as seen"
            onClick={() => onSeen(row)}
          >
            ✓
          </button>
        )}
      </span>
    </li>
  );
}

const FIXTURE_FEED: NotificationsFeed | undefined = SAMPLES
  ? { items: FIXTURE_NOTIFICATIONS, unseen: FIXTURE_NOTIFICATIONS.filter((row) => !row.seen).length }
  : undefined;

type Filter = "all" | "unseen";

/** Notifications list for work that already ran (FEAT-039), with seen state and links (FEAT-062). */
export function View({ model, call, connection = "probe", onRetry, onJump }: ViewProps = {}) {
  const loadNotifications = useCallback(
    async (run: CaidCall) => parseNotifications(await run("GET", "/notifications")),
    [],
  );
  const loaded = useCaidLoad<NotificationsFeed>({
    connection: model !== undefined ? "offline" : connection,
    call,
    load: loadNotifications,
    fixture: FIXTURE_FEED,
  });

  const sourceItems = model !== undefined ? model.items : loaded.status === "ready" ? loaded.data.items : undefined;
  const base: NotificationsModel =
    model !== undefined
      ? model
      : loaded.status === "ready"
        ? { status: "ready", items: loaded.data.items, unseen: loaded.data.unseen }
        : { status: loaded.status, items: [], detail: loaded.detail || undefined };
  const live = model === undefined && loaded.status === "ready" && loaded.source === "live";

  // Seen marks made on this screen, before or without caid's answer.
  const [marked, setMarked] = useState<{ ids: ReadonlySet<string>; all: boolean }>({ ids: new Set(), all: false });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  // A new read from caid carries the stored seen state, so the local marks start over.
  useEffect(() => {
    setMarked({ ids: new Set(), all: false });
  }, [sourceItems]);

  const items = useMemo(
    () => base.items.map((row) => (row.seen || marked.all || marked.ids.has(row.id) ? { ...row, seen: true } : row)),
    [base.items, marked],
  );
  const unseenRows = items.filter((row) => !row.seen).length;
  const listedUnseen = base.items.filter((row) => !row.seen).length;
  const unseen = marked.all ? 0 : Math.max(0, (base.unseen ?? listedUnseen) - (listedUnseen - unseenRows));
  const shown = filter === "unseen" ? items.filter((row) => !row.seen) : items;

  const save = (body: { ids?: string[]; all?: boolean }): void => {
    if (!live) return;
    setSaveError(null);
    (call ?? browserCall)("POST", "/notifications/seen", body).catch(() => {
      setSaveError("The seen state was not saved. It shows here until the list reloads.");
    });
  };
  const markRow = (row: NotificationRow): void => {
    if (row.seen) return;
    setMarked((current) => ({ ids: new Set([...current.ids, row.id]), all: current.all }));
    save({ ids: [row.id] });
  };
  const markAll = (): void => {
    setMarked((current) => ({ ids: current.ids, all: true }));
    save({ all: true });
  };
  const open = (row: NotificationRow, target: JumpTarget): void => {
    markRow(row);
    openTarget(target, onJump);
  };

  const ready = base.status === "ready";
  const showOfflineNotice = model === undefined && loaded.status === "ready" && loaded.source === "fixture";
  const emptyUnseen = ready && items.length > 0 && shown.length === 0;

  return (
    <Page title={LIST_TITLE} lede={LEDE}>
      {showOfflineNotice ? <OfflineFixtureNotice /> : null}
      {ready && items.length > 0 ? (
        <div className="nt-bar">
          <Segmented
            label="Show"
            value={filter}
            onChange={(id) => setFilter(id === "unseen" ? "unseen" : "all")}
            options={[
              { id: "all", label: "All" },
              { id: "unseen", label: "Unseen", count: unseen },
            ]}
          />
          <span className="nt-bar-gap" />
          <button type="button" className="cai-button" disabled={unseen === 0} onClick={markAll}>
            {MARK_ALL_LABEL}
          </button>
        </div>
      ) : null}
      {saveError ? (
        <p className="cai-notice cai-band-warn" role="status">
          {saveError}
        </p>
      ) : null}
      <ViewFrame
        status={base.status}
        loading={LOADING_LABEL}
        errorTitle={ERROR_TITLE}
        errorDetail={base.detail ?? ERROR_DETAIL}
        onRetry={() => {
          if (onRetry) onRetry();
          else loaded.reload();
        }}
        empty={(ready && items.length === 0) || emptyUnseen}
        emptyTitle={emptyUnseen ? UNSEEN_EMPTY_TITLE : EMPTY_TITLE}
        emptyDetail={emptyUnseen ? UNSEEN_EMPTY_DETAIL : EMPTY_DETAIL}
      >
        <ul className="nt-list" aria-label={LIST_TITLE}>
          {shown.map((row) => (
            <NotificationRowView key={row.id} row={row} onOpen={open} onSeen={markRow} />
          ))}
        </ul>
      </ViewFrame>
    </Page>
  );
}

export default View;
