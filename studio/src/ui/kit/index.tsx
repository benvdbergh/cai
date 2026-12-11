import type { DragEvent, ReactElement, ReactNode } from "react";
import "./kit.css";

const CHART_VARS = [
  "var(--vscode-charts-blue)",
  "var(--vscode-charts-purple)",
  "var(--vscode-charts-red)",
  "var(--vscode-charts-orange)",
  "var(--vscode-charts-yellow)",
  "var(--vscode-charts-green)",
] as const;

/** Cycle the VS Code chart colors. Index 0 is blue. */
export function domainTint(index: number): string {
  const count = CHART_VARS.length;
  const slot = ((Math.trunc(index) % count) + count) % count;
  return CHART_VARS[slot] ?? CHART_VARS[0];
}

export function Page(props: {
  title: string;
  lede?: string;
  actions?: ReactNode;
  /** Mark the header as a banner. */
  banner?: boolean;
  children?: ReactNode;
}): ReactElement {
  return (
    <div className="cai-page">
      <header className="cai-page-head" role={props.banner ? "banner" : undefined}>
        <div>
          <h1 className="cai-page-title">{props.title}</h1>
          {props.lede ? <p className="cai-page-lede">{props.lede}</p> : null}
        </div>
        {props.actions ? <div className="cai-page-actions">{props.actions}</div> : null}
      </header>
      {props.children}
    </div>
  );
}

export function SectionLabel(props: { children: ReactNode; as?: "h2" | "h3" | "p" }): ReactElement {
  const Tag = props.as ?? "p";
  return <Tag className="cai-section-label">{props.children}</Tag>;
}

export function Card(props: { children: ReactNode; pad?: boolean }): ReactElement {
  const pad = props.pad === false ? "" : " cai-card-pad";
  return <div className={`cai-card${pad}`}>{props.children}</div>;
}

export function Toolbar(props: { children: ReactNode; label?: string }): ReactElement {
  return (
    <div className="cai-toolbar" role={props.label ? "group" : undefined} aria-label={props.label}>
      {props.children}
    </div>
  );
}

export interface SegmentOption {
  id: string;
  label: string;
  tint?: number;
  count?: number;
  disabled?: boolean;
  title?: string;
}

export function Segmented(props: {
  label: string;
  value: string;
  options: readonly SegmentOption[];
  onChange: (id: string) => void;
  /** Prefix each button name with the group label. */
  prefixNames?: boolean;
}): ReactElement {
  return (
    <div className="cai-segmented" role="group" aria-label={props.label}>
      {props.options.map((option) => {
        const selected = option.id === props.value;
        return (
          <button
            key={option.id}
            type="button"
            className="cai-segmented-item"
            aria-pressed={selected}
            disabled={option.disabled}
            title={option.title}
            aria-label={
              props.prefixNames
                ? `${props.label} ${option.label}`
                : option.count === undefined
                  ? undefined
                  : `${option.label}, ${option.count}`
            }
            onClick={() => props.onChange(option.id)}
          >
            {option.tint === undefined ? (
              option.label
            ) : (
              <span style={{ color: domainTint(option.tint) }}>{option.label}</span>
            )}
            {option.count === undefined ? null : <span className="cai-muted">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function ChoiceChips(props: {
  label: string;
  value: string;
  options: readonly { id: string; label: string }[];
  onChange: (id: string) => void;
}): ReactElement {
  return (
    <div className="cai-choice" role="group" aria-label={props.label}>
      <SectionLabel>{props.label}</SectionLabel>
      <div className="cai-choice-row">
        {props.options.map((option) => {
          const selected = option.id === props.value;
          return (
            <button
              key={option.id === "" ? "__empty" : option.id}
              type="button"
              className={selected ? "cai-button-primary" : "cai-button"}
              aria-pressed={selected}
              onClick={() => props.onChange(option.id)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const PILL_CLASS = {
  neutral: "cai-pill",
  ok: "cai-pill cai-band-ok",
  warn: "cai-pill cai-band-warn",
  fail: "cai-pill cai-band-fail",
  accent: "cai-pill cai-pill-accent",
  target: "cai-pill cai-pill-target",
} as const;

export function Pill(props: {
  tone: "neutral" | "ok" | "warn" | "fail" | "accent" | "target";
  children: ReactNode;
}): ReactElement {
  return <span className={PILL_CLASS[props.tone]}>{props.children}</span>;
}

export function Notice(props: {
  tone: "ok" | "warn" | "fail" | "info";
  children: ReactNode;
  status?: boolean;
}): ReactElement {
  const tone = props.tone === "info" ? "cai-notice-info" : `cai-band-${props.tone}`;
  return (
    <p className={`cai-notice ${tone}`} role={props.status === false ? undefined : "status"}>
      {props.children}
    </p>
  );
}

export const SAMPLE_LABEL = "Sample data. These rows are examples.";

/** Put this label above fixture rows in views without a backend route. */
export function SampleNotice(props: { children?: ReactNode }): ReactElement {
  return (
    <Notice tone="info" status={false}>
      {SAMPLE_LABEL}
      {props.children ? <> {props.children}</> : null}
    </Notice>
  );
}

export const OFFLINE_FIXTURE_LABEL = "caid is down. The rows are fixture data.";

/** Put this notice above fixture rows when a live-capable view is offline. */
export function OfflineFixtureNotice(props: { children?: ReactNode; status?: boolean }): ReactElement {
  return (
    <Notice tone="warn" status={props.status}>
      {props.children ?? OFFLINE_FIXTURE_LABEL}
    </Notice>
  );
}

export function Field(props: { label: string; children: ReactNode }): ReactElement {
  return (
    <label className="cai-field">
      <span className="cai-field-label">{props.label}</span>
      {props.children}
    </label>
  );
}

export function Id(props: { children: ReactNode }): ReactElement {
  return <span className="cai-id">{props.children}</span>;
}

export function Split(props: { main: ReactNode; side: ReactNode; sideFirst?: boolean }): ReactElement {
  const main = <div className="cai-split-main">{props.main}</div>;
  const side = <div className="cai-split-side">{props.side}</div>;
  return <div className="cai-split">{props.sideFirst ? <>{side}{main}</> : <>{main}{side}</>}</div>;
}

export function DataRow(props: { selected?: boolean; children: ReactNode }): ReactElement {
  return (
    <div className="cai-data-row" data-selected={props.selected ? "true" : "false"}>
      {props.children}
    </div>
  );
}

export function Meter(props: { value: number; tone: "ok" | "warn" | "fail"; label?: string }): ReactElement {
  const clamped = Math.min(1, Math.max(0, props.value));
  return (
    <div
      className="cai-meter"
      role="meter"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={clamped}
      aria-label={props.label}
    >
      <div className="cai-meter-track">
        <div className={`cai-meter-fill cai-meter-${props.tone}`} style={{ width: `${clamped * 100}%` }} />
      </div>
    </div>
  );
}

function diffLineClass(line: string): string | undefined {
  if (line.startsWith("+")) return "cai-diff-add";
  if (line.startsWith("-")) return "cai-diff-remove";
  if (line.startsWith("~")) return "cai-diff-change";
  return undefined;
}

export function DiffBlock(props: { lines: readonly string[] }): ReactElement {
  return (
    <pre className="cai-diff">
      {props.lines.map((line, index) => (
        <div key={`${index}-${line}`} className={diffLineClass(line)}>
          {line}
        </div>
      ))}
    </pre>
  );
}

/** The browser opens a dropped file unless both events call preventDefault. */
export function DropZone(props: {
  children: ReactNode;
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void;
  onDrop?: (event: DragEvent<HTMLDivElement>) => void;
}): ReactElement {
  return (
    <div
      className="cai-drop"
      onDragOver={(event) => {
        event.preventDefault();
        props.onDragOver?.(event);
      }}
      onDrop={(event) => {
        event.preventDefault();
        props.onDrop?.(event);
      }}
    >
      {props.children}
    </div>
  );
}
