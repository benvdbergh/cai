import { useCallback } from "react";
import { openNodeNote, openVaultNote, type CaidCall } from "../../caid/browser.ts";
import { Id, OfflineFixtureNotice, Page, Pill, Toolbar } from "../../ui/kit/index.tsx";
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
export const SEPARATION_TEXT = "This list is separate from the review queue.";
export const EMPTY_TITLE = "No notifications";
export const EMPTY_DETAIL =
  "A notify-level action appears here. Follow-on work after a decision appears here.";
export const ERROR_TITLE = "Notifications did not load";
export const ERROR_DETAIL = "The list could not be read. Try again.";
export const LOADING_LABEL = "Loading notifications";

export interface NotificationsModel {
  status: "loading" | "ready" | "error";
  items: NotificationRow[];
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
  "The list shows work that the agent or the platform already did. The list shows a notify-level action. " +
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

function parseTarget(raw: unknown): JumpTarget | undefined {
  const row = asRecord(raw);
  if (!row) return undefined;
  if (row.kind === "file" && typeof row.path === "string" && row.path !== "") {
    return { kind: "file", path: row.path };
  }
  if ((row.kind === "node" || row.kind === "note") && typeof row.id === "string" && row.id !== "") {
    return { kind: row.kind, id: row.id };
  }
  return undefined;
}

export function parseNotifications(body: unknown): NotificationRow[] {
  const record = asRecord(body);
  if (!record || !Array.isArray(record.items)) {
    throw new Error("The notifications response has no items array.");
  }
  const rows: NotificationRow[] = [];
  for (const entry of record.items) {
    const item = asRecord(entry);
    if (!item || typeof item.id !== "string" || typeof item.title !== "string") continue;
    const kind: NotificationKind = item.kind === "result" ? "result" : "notify";
    const detail = typeof item.detail === "string" ? item.detail : "";
    const at = typeof item.at === "string" ? item.at : "";
    const targets = Array.isArray(item.targets)
      ? item.targets.map(parseTarget).filter((target): target is JumpTarget => target !== undefined)
      : [];
    rows.push({
      id: item.id,
      title: item.title,
      detail,
      kind,
      at,
      when: formatWhen(at),
      targets,
    });
  }
  return rows;
}

/** Visible name for a jump link. The target is a node, a note, or a file. */
export function jumpLabel(target: JumpTarget): string {
  if (target.kind === "file") return `Open file ${target.path}`;
  if (target.kind === "note") return `Open note ${target.id}`;
  return `Open node ${target.id}`;
}

function openTarget(target: JumpTarget, onJump?: (target: JumpTarget) => void): void {
  if (onJump) onJump(target);
  else if (target.kind === "file") openVaultNote(target.path);
  else openNodeNote(target.id);
}

function NotificationRowView({
  row,
  onJump,
}: {
  row: NotificationRow;
  onJump?: (target: JumpTarget) => void;
}) {
  return (
    <li className="cai-row note-row">
      <Id>{row.id}</Id>
      <span className="note-body">
        <span className="note-title">
          <span>{row.title}</span>
          <Pill tone={row.kind === "result" ? "ok" : "accent"}>{row.kind}</Pill>
        </span>
        <span className="cai-muted">{row.detail}</span>
        <Toolbar label={`Jump links for ${row.id}`}>
          {row.targets.map((target) => (
            <button
              key={jumpLabel(target)}
              type="button"
              className="cai-button"
              onClick={() => openTarget(target, onJump)}
            >
              {jumpLabel(target)}
            </button>
          ))}
        </Toolbar>
      </span>
      <time className="cai-muted note-time" dateTime={row.at}>
        {row.when}
      </time>
    </li>
  );
}

/** Notifications list for work that already ran. */
export function View({ model, call, connection = "probe", onRetry, onJump }: ViewProps = {}) {
  const loadNotifications = useCallback(
    async (run: CaidCall) => parseNotifications(await run("GET", "/notifications")),
    [],
  );
  const loaded = useCaidLoad<NotificationRow[]>({
    connection: model !== undefined ? "offline" : connection,
    call,
    load: loadNotifications,
    fixture: SAMPLES ? FIXTURE_NOTIFICATIONS : undefined,
  });

  const current: NotificationsModel =
    model !== undefined
      ? model
      : loaded.status === "ready"
        ? { status: "ready", items: loaded.data }
        : { status: loaded.status, items: [], detail: loaded.detail || undefined };

  const ready = current.status === "ready";
  const showOfflineNotice = model === undefined && loaded.status === "ready" && loaded.source === "fixture";

  return (
    <Page title={LIST_TITLE} lede={LEDE}>
      {showOfflineNotice ? <OfflineFixtureNotice /> : null}
      <ViewFrame
        status={current.status}
        loading={LOADING_LABEL}
        errorTitle={ERROR_TITLE}
        errorDetail={current.detail ?? ERROR_DETAIL}
        onRetry={() => {
          if (onRetry) onRetry();
          else loaded.reload();
        }}
        empty={ready && current.items.length === 0}
        emptyTitle={EMPTY_TITLE}
        emptyDetail={EMPTY_DETAIL}
      >
        <ul className="cai-list" aria-label={LIST_TITLE}>
          {current.items.map((row) => (
            <NotificationRowView key={row.id} row={row} onJump={onJump} />
          ))}
        </ul>
      </ViewFrame>
    </Page>
  );
}

export default View;
