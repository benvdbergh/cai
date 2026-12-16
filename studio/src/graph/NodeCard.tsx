import type { ReactElement } from "react";
import "./graph.css";
import type { NodeView } from "./model.ts";
import { CHANGE_TONES, isTarget, KIND_RULES, nodeAccessibleName, statusMark } from "./rules.ts";

/** Compact: title, type label and domain. Full: adds the state, status and change marks (FEAT-062 default). */
export type CardSize = "compact" | "full";

/** The card sizes the layout service plans with. */
export const CARD_SIZE: Readonly<Record<CardSize, { width: number; height: number }>> = {
  compact: { width: 180, height: 52 },
  full: { width: 220, height: 78 },
};

export interface NodeCardProps {
  node: NodeView;
  size?: CardSize;
  selected?: boolean;
  /** Stands out without being selected, such as a neighbor of the selection. */
  highlighted?: boolean;
  dimmed?: boolean;
  /** Renders a button, as in a list or a detail panel; otherwise a plain element. */
  onActivate?: () => void;
  /** The button's accessible name; defaults to the card's own. */
  label?: string;
  /** With `onActivate`: the card is a choice, and this says if it is the one picked. */
  pressed?: boolean;
}

/**
 * One node, the same way in every drawing and list (FEAT-062). The shape says the kind, a dashed
 * outline says target, and the domain is text. No color on the card comes from the node's
 * domain or type (AC-062.7); a change tone colors the outline and adds a text badge (AC-062.8).
 */
export function NodeCard(props: NodeCardProps): ReactElement {
  const { node, size = "compact" } = props;
  const rule = KIND_RULES[node.kind];
  const mark = statusMark(node.status);
  const full = size === "full";
  const attrs = {
    className: "cai-node-card",
    "data-kind": node.kind,
    "data-shape": rule.shape2d,
    "data-size": size,
    "data-target": isTarget(node) ? "true" : undefined,
    "data-change": node.change,
    "data-selected": props.selected ? "true" : undefined,
    "data-highlighted": props.highlighted ? "true" : undefined,
    "data-dimmed": props.dimmed ? "true" : undefined,
    "aria-label": props.label ?? nodeAccessibleName(node),
  };
  const badge = node.badge ? <span className="cai-graph-badge">{node.badge}</span> : null;
  const body = (
    <>
      <span className="cai-node-card-head">
        {rule.shape2d === "diamond" ? <span className="cai-node-card-mark" aria-hidden="true" /> : null}
        <span className="cai-node-card-title" data-id={node.named ? undefined : "true"}>
          {node.title}
        </span>
      </span>
      <span className="cai-node-card-meta">
        {node.typeLabel} · {node.domainTitle}
      </span>
      {full && (isTarget(node) || mark || node.change || badge) ? (
        <span className="cai-graph-marks">
          {isTarget(node) ? <span className="cai-graph-badge">target</span> : null}
          {mark ? <span className="cai-graph-badge">{mark}</span> : null}
          {node.change ? <ChangeBadge tone={node.change} /> : null}
          {badge}
        </span>
      ) : !full && (node.change || badge) ? (
        <span className="cai-graph-marks">
          {node.change ? <ChangeBadge tone={node.change} /> : null}
          {badge}
        </span>
      ) : null}
    </>
  );
  if (props.onActivate) {
    return (
      <button type="button" {...attrs} aria-pressed={props.pressed} onClick={props.onActivate}>
        {body}
      </button>
    );
  }
  return (
    <div role="group" {...attrs}>
      {body}
    </div>
  );
}

export function ChangeBadge(props: { tone: NonNullable<NodeView["change"]> }): ReactElement {
  return (
    <span className="cai-graph-badge" data-tone={props.tone}>
      {CHANGE_TONES[props.tone].badge}
    </span>
  );
}
