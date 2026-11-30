import { openNodeNote, openVaultNote } from "../../caid/browser.ts";
import { Id, Page, Pill, SampleNotice, Toolbar } from "../../ui/kit/index.tsx";
import { ViewFrame } from "../../ui/kit/ViewFrame.tsx";
import {
  FIXTURE_NOTIFICATIONS,
  type JumpTarget,
  type NotificationRow,
} from "./fixture.ts";
import "./view.css";

export type { JumpTarget, NotificationKind, NotificationRow } from "./fixture.ts";
export { FIXTURE_NOTIFICATIONS } from "./fixture.ts";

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
  onRetry?: () => void;
  onJump?: (target: JumpTarget) => void;
}

const LEDE =
  "The list shows work that the agent or the platform already did. The list shows a notify-level action. " +
  SEPARATION_TEXT;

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
export function View({ model, onRetry, onJump }: ViewProps = {}) {
  const current: NotificationsModel = model ?? {
    status: "ready",
    items: FIXTURE_NOTIFICATIONS,
  };
  const ready = current.status === "ready";

  return (
    <Page title={LIST_TITLE} lede={LEDE}>
      {model === undefined ? <SampleNotice>No route lists notifications.</SampleNotice> : null}
      <ViewFrame
        status={current.status}
        loading={LOADING_LABEL}
        errorTitle={ERROR_TITLE}
        errorDetail={current.detail ?? ERROR_DETAIL}
        onRetry={() => onRetry?.()}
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
