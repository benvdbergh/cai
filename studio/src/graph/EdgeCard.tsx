import type { KeyboardEvent, ReactElement } from "react";
import "./graph.css";
import { nodeSubtitle, type EdgeView, type NodeView } from "./model.ts";
import { ChangeBadge, type CardSize } from "./NodeCard.tsx";
import { isDashedEdge, statusMark } from "./rules.ts";

/** A confidence as the Studio shows it: two decimals, or "Not rated" when nobody rated the item (FEAT-070). */
export function formatConfidence(value: number | null | undefined): string {
  return typeof value === "number" ? value.toFixed(2) : NOT_RATED;
}

export const NOT_RATED = "Not rated";

export interface EdgeCardProps {
  edge: EdgeView;
  /** The node at the other end, when the card lists an edge of one node. */
  other?: NodeView;
  direction?: "out" | "in";
  size?: CardSize;
  /** The edge card shows confidence only when the host view asks for it (FEAT-062 data audit). */
  showConfidence?: boolean;
  onActivate?: () => void;
  /** With `onActivate`: the card is a choice, and this says if it is the one picked. */
  pressed?: boolean;
  /** Pointer or focus on (true) and off (false) the card. */
  onHover?: (on: boolean) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

/** The accessible name of an edge row: relation, direction, the other end and the marks in words. */
export function edgeAccessibleName(props: Pick<EdgeCardProps, "edge" | "other" | "direction" | "showConfidence">): string {
  const { edge, other, direction } = props;
  const toward = direction === "in" ? "from" : "to";
  const parts = [other ? `${edge.relation} ${toward} ${other.title}` : edge.relation];
  if (other) parts.push(...(other.kind === "source" ? [nodeSubtitle(other)] : [other.typeLabel, other.domainTitle]));
  if (edge.state === "target") parts.push("target");
  const mark = statusMark(edge.status);
  if (mark) parts.push(mark);
  if (edge.change) parts.push(edge.change);
  if (props.showConfidence) parts.push(`confidence ${formatConfidence(edge.confidence)}`);
  return parts.join(", ");
}

/**
 * One edge, the same way in every list (FEAT-062): the line style says proposed or target, the
 * relation name and, in a node's edge list, the node at the other end by name, type and domain.
 */
export function EdgeCard(props: EdgeCardProps): ReactElement {
  const { edge, other, size = "compact" } = props;
  const mark = statusMark(edge.status);
  const marks = [
    edge.state === "target" ? "target" : null,
    mark,
    props.showConfidence ? formatConfidence(edge.confidence) : null,
  ].filter((text): text is string => text !== null);
  const content = (
    <>
      <span className="cai-edge-card-line" data-dashed={isDashedEdge(edge) ? "true" : undefined} aria-hidden="true" />
      <span className="cai-edge-card-body">
        <span className="cai-edge-card-relation">{edge.relation}</span>
        {other ? (
          <>
            <span className="cai-edge-card-other">{other.title}</span>
            <span className="cai-edge-card-meta">
              {nodeSubtitle(other)}
            </span>
          </>
        ) : null}
      </span>
      {marks.length > 0 || edge.change ? (
        <span className="cai-graph-marks">
          {marks.map((text) => (
            <span key={text} className="cai-graph-badge">
              {text}
            </span>
          ))}
          {edge.change ? <ChangeBadge tone={edge.change} /> : null}
        </span>
      ) : null}
    </>
  );
  const attrs = {
    className: "cai-edge-card",
    "data-edge": edge.id,
    "data-size": size,
    "aria-label": edgeAccessibleName(props),
  };
  if (!props.onActivate) {
    return (
      <div role="group" {...attrs}>
        {content}
      </div>
    );
  }
  const on = () => props.onHover?.(true);
  const off = () => props.onHover?.(false);
  return (
    <button
      type="button"
      {...attrs}
      aria-pressed={props.pressed}
      onClick={props.onActivate}
      onMouseEnter={on}
      onMouseLeave={off}
      onFocus={on}
      onBlur={off}
      onKeyDown={props.onKeyDown}
    >
      {content}
    </button>
  );
}
