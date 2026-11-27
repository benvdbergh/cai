import { useId, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { buttonName, statusRole } from "./a11y.ts";

const highlight = "var(--cai-highlight, var(--vscode-focusBorder))";

const focusCss = [
  ".cai-state-action {",
  "  color: var(--vscode-button-foreground);",
  "  background: var(--cai-highlight, var(--vscode-button-background));",
  "  border: 1px solid " + highlight + ";",
  "  font-family: var(--vscode-font-family);",
  "  font-size: var(--vscode-font-size);",
  "  padding: 4px 12px;",
  "}",
  ".cai-state-action:focus,",
  ".cai-state-action:focus-visible {",
  "  outline: 2px solid " + highlight + ";",
  "  outline-offset: 2px;",
  "}",
].join("\n");

const frameStyle: CSSProperties = {
  boxSizing: "border-box",
  margin: 0,
  padding: "16px",
  color: "var(--vscode-foreground)",
  background: "var(--vscode-editor-background)",
  fontFamily: "var(--vscode-font-family)",
  fontSize: "var(--vscode-font-size)",
};

const titleStyle: CSSProperties = {
  margin: "0 0 8px",
  color: "var(--vscode-foreground)",
  fontSize: "1.1em",
  fontWeight: 600,
};

const detailStyle: CSSProperties = {
  margin: "0 0 12px",
  color: "var(--vscode-descriptionForeground)",
};

const errorTitleStyle: CSSProperties = {
  ...titleStyle,
  color: "var(--vscode-errorForeground)",
};

const labelStyle: CSSProperties = {
  margin: 0,
  color: "var(--vscode-foreground)",
};

export interface EmptyStateProps {
  title: string;
  detail: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ErrorStateProps {
  title: string;
  detail: string;
  onRetry?: () => void;
}

export interface LoadingStateProps {
  label: string;
}

export function emptyViewContent(): { title: string; detail: string } {
  return {
    title: "This view is empty",
    detail: "This view has no items yet.",
  };
}

export function caidUnreachableContent(): { title: string; detail: string } {
  return {
    title: "caid is unreachable",
    detail: "The Studio cannot reach caid on this computer. Start caid, then try again.",
  };
}

export function invalidModelContent(finding: string): { title: string; detail: string } {
  const quote = finding.trim();
  const detail =
    quote.length === 0
      ? "The model is invalid. Fix the model, then try again."
      : `The model is invalid. ${quote}`;
  return { title: "caid refused to start", detail };
}

export function longRunningContent(task: string): { label: string } {
  const name = task.trim().replace(/\.+$/, "");
  if (name.length === 0) return { label: "This task is still running." };
  return { label: `${name} is still running.` };
}

export function retryLabel(): string {
  return "Try again";
}

function FocusStyle(): ReactElement {
  return <style>{focusCss}</style>;
}

function StateHeading(props: { id: string; title: string; style: CSSProperties }): ReactElement {
  return (
    <h2 id={props.id} style={props.style}>
      {props.title}
    </h2>
  );
}

function ActionButton(props: { actionLabel: string; title: string; onClick?: () => void }): ReactElement {
  return (
    <button
      type="button"
      className="cai-button-primary cai-state-action"
      aria-label={buttonName(props.actionLabel, props.title)}
      onClick={() => {
        props.onClick?.();
      }}
    >
      {props.actionLabel}
    </button>
  );
}

function StateFrame(props: { children: ReactNode; titleId?: string; live?: boolean }): ReactElement {
  return (
    <div className="cai-state">
      <FocusStyle />
      <section
        aria-labelledby={props.live ? undefined : props.titleId}
        aria-live={props.live ? "polite" : undefined}
        style={frameStyle}
      >
        {props.children}
      </section>
    </div>
  );
}

export function EmptyState(props: EmptyStateProps): ReactElement {
  const titleId = useId();
  const action = props.actionLabel?.trim() ?? "";
  return (
    <StateFrame titleId={titleId}>
      <StateHeading id={titleId} title={props.title} style={titleStyle} />
      <p className="cai-muted" style={detailStyle}>
        {props.detail}
      </p>
      {action.length > 0 ? (
        <ActionButton actionLabel={action} title={props.title} onClick={props.onAction} />
      ) : null}
    </StateFrame>
  );
}

export function ErrorState(props: ErrorStateProps): ReactElement {
  const titleId = useId();
  return (
    <StateFrame titleId={titleId} live>
      <StateHeading id={titleId} title={props.title} style={errorTitleStyle} />
      <p className="cai-muted" style={detailStyle}>
        {props.detail}
      </p>
      {props.onRetry ? (
        <ActionButton actionLabel={retryLabel()} title={props.title} onClick={props.onRetry} />
      ) : null}
    </StateFrame>
  );
}

export function LoadingState(props: LoadingStateProps): ReactElement {
  return (
    <div className="cai-state" role={statusRole()} aria-live="polite" aria-busy="true" style={frameStyle}>
      <p style={labelStyle}>{props.label}</p>
    </div>
  );
}
