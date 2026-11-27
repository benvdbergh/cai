import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import {
  FIXTURE_NOTIFICATIONS,
  type JumpTarget,
  type NotificationRow,
} from "./fixture.ts";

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

const pageStyle = {
  display: "flex",
  flexDirection: "column" as const,
  gap: 12,
  padding: 16,
};

const listStyle = {
  border: "1px solid var(--vscode-panel-border, transparent)",
  borderRadius: 8,
  listStyle: "none" as const,
  margin: 0,
  padding: 0,
};

const rowStyle = {
  display: "flex",
  gap: 12,
  alignItems: "flex-start" as const,
  padding: "10px 14px",
  borderTop: "1px solid var(--vscode-widget-border, var(--vscode-panel-border, transparent))",
};

const idStyle = {
  flex: "none" as const,
  fontFamily: "var(--vscode-editor-font-family, monospace)",
};

const bodyStyle = {
  flex: "1 1 auto",
  minWidth: 0,
};

const titleLineStyle = {
  display: "flex",
  gap: 8,
  alignItems: "center" as const,
  flexWrap: "wrap" as const,
};

const kindStyle = {
  border: "1px solid var(--vscode-panel-border, transparent)",
  borderRadius: 999,
  padding: "1px 8px",
  fontSize: 11,
};

const timeStyle = {
  flex: "none" as const,
  whiteSpace: "nowrap" as const,
};

const leadStyle = { margin: "2px 0 0", maxWidth: 680 };

/** Visible name for a jump link. The target is a node, a note, or a file. */
export function jumpLabel(target: JumpTarget): string {
  if (target.kind === "file") return `Open file ${target.path}`;
  if (target.kind === "note") return `Open note ${target.id}`;
  return `Open node ${target.id}`;
}

function openTarget(target: JumpTarget, onJump?: (target: JumpTarget) => void): void {
  onJump?.(target);
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("cai-open", { detail: target }));
}

function NotificationRowView({
  row,
  onJump,
}: {
  row: NotificationRow;
  onJump?: (target: JumpTarget) => void;
}) {
  return (
    <li className="cai-row" style={rowStyle}>
      <span className="cai-muted" style={idStyle}>
        {row.id}
      </span>
      <span style={bodyStyle}>
        <span style={titleLineStyle}>
          <span>{row.title}</span>
          <span className="cai-muted" style={kindStyle}>
            {row.kind}
          </span>
        </span>
        <span className="cai-muted" style={{ display: "block", marginTop: 3, fontSize: 12 }}>
          {row.detail}
        </span>
        <span role="group" aria-label={`Jump links for ${row.id}`} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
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
        </span>
      </span>
      <time className="cai-muted" dateTime={row.at} style={timeStyle}>
        {row.when}
      </time>
    </li>
  );
}

function ListIntro() {
  return (
    <div>
      <h1 style={{ margin: 0 }}>{LIST_TITLE}</h1>
      <p className="cai-muted" style={leadStyle}>
        The list shows work that the agent or the platform already did. The list shows a notify-level action. {SEPARATION_TEXT}
      </p>
    </div>
  );
}

/** Notifications list for work that already ran. */
export function View({ model, onRetry, onJump }: ViewProps = {}) {
  const current: NotificationsModel = model ?? {
    status: "ready",
    items: FIXTURE_NOTIFICATIONS,
  };

  let body;
  if (current.status === "loading") {
    body = <LoadingState label={LOADING_LABEL} />;
  } else if (current.status === "error") {
    body = (
      <ErrorState
        title={ERROR_TITLE}
        detail={current.detail ?? ERROR_DETAIL}
        onRetry={() => onRetry?.()}
      />
    );
  } else if (current.items.length === 0) {
    body = <EmptyState title={EMPTY_TITLE} detail={EMPTY_DETAIL} />;
  } else {
    body = (
      <ul className="cai-list" style={listStyle} aria-label={LIST_TITLE}>
        {current.items.map((row) => (
          <NotificationRowView key={row.id} row={row} onJump={onJump} />
        ))}
      </ul>
    );
  }

  return (
    <div className="cai-shell" style={pageStyle}>
      <ListIntro />
      {body}
    </div>
  );
}

export default View;
