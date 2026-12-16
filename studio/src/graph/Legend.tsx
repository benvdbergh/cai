import type { ReactElement } from "react";
import "./graph.css";
import type { ChangeTone, ElementState, NodeKind } from "./model.ts";
import { legendEntries } from "./rules.ts";

export interface LegendProps {
  nodes: readonly { kind: NodeKind; state: ElementState; change?: ChangeTone }[];
  edges?: readonly { status?: string | null; state: ElementState; change?: ChangeTone }[];
  label?: string;
}

/** Names the shapes, outlines, lines and tones one drawing uses, and only those (AC-062.20). */
export function Legend(props: LegendProps): ReactElement | null {
  const entries = legendEntries(props.nodes, props.edges);
  if (entries.length === 0) return null;
  return (
    <ul className="cai-graph-legend" aria-label={props.label ?? "Shapes and lines"}>
      {entries.map((entry) => (
        <li key={entry.key} data-legend={entry.key}>
          <span className="cai-graph-glyph" data-glyph={entry.glyph} aria-hidden="true" />
          {entry.text}
        </li>
      ))}
    </ul>
  );
}
