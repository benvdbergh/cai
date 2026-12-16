/**
 * The change graph (FEAT-064): a change set drawn on the shared 2D canvas with node cards, the
 * legend of the tones in use, each edge's note on its line, and its edges as edge cards. Read-only:
 * nothing moves (AC-064.12).
 * A click or Enter on a node opens it, or makes the choice it stands for.
 */
import { useMemo, type ReactElement } from "react";
import { EdgeCard } from "../EdgeCard.tsx";
import { GraphCanvas } from "../flow/GraphCanvas.tsx";
import type { LayoutService } from "../layout/service.ts";
import { CARD_SIZE } from "../NodeCard.tsx";
import { changeLayout, describeChange, type ChangeNode, type ChangeSet } from "./model.ts";
import "./change.css";

export const CHANGE_GRAPH_LABEL = "Change graph";
export const CHANGE_EDGES_LABEL = "Edges in the change";
/** The mark on the pick the user made (AC-059.12). */
export const CHOSEN_BADGE = "chosen";

export interface ChangeGraphProps {
  change: ChangeSet;
  /** A node with a `ref` or proposed values was chosen (AC-064.7, AC-064.8). */
  onOpen?: (node: ChangeNode) => void;
  /** A node with a `pick` was chosen (AC-064.10). */
  onPick?: (value: string) => void;
  layoutService?: LayoutService;
}

const ROW_HEIGHT = CARD_SIZE.full.height + 24;

function drawingHeight(change: ChangeSet, layout: string): number {
  const count = change.nodes.length;
  const rows = layout === "fan" ? count - 1 : layout === "grid" ? Math.ceil(count / Math.ceil(Math.sqrt(count))) : layout === "layered" ? Math.ceil(count / 2) : 1;
  return Math.max(240, 150 + Math.max(1, rows) * ROW_HEIGHT);
}

export function ChangeGraph({ change, onOpen, onPick, layoutService }: ChangeGraphProps): ReactElement {
  const layout = changeLayout(change);
  const nodes = useMemo(() => change.nodes.map((node) => (node.chosen ? { ...node, badge: CHOSEN_BADGE } : node)), [change.nodes]);
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);

  function choose(node: ChangeNode | undefined): void {
    if (!node) return;
    if (node.pick !== undefined) onPick?.(node.pick);
    else if (node.ref !== null || node.proposed) onOpen?.(node);
  }

  return (
    <figure className="cai-change-graph cai-graph" aria-label={`Change: ${describeChange(change)}`}>
      <div className="cai-change-graph-drawing" style={{ height: drawingHeight(change, layout) }}>
        <GraphCanvas
          nodes={nodes}
          edges={change.edges}
          label={CHANGE_GRAPH_LABEL}
          layout={layout}
          size="full"
          edgeLabels
          selectedId={null}
          onSelect={(id) => choose(id ? byId.get(id) : undefined)}
          layoutService={layoutService}
        />
      </div>
      {change.edges.length > 0 ? (
        <ul className="cai-change-edges" aria-label={CHANGE_EDGES_LABEL}>
          {change.edges.map((edge) => {
            const from = byId.get(edge.from);
            const to = byId.get(edge.to);
            return (
              <li key={edge.id} className="cai-change-edge">
                <span className="cai-change-edge-from">{from?.title ?? edge.from}</span>
                <EdgeCard
                  edge={edge}
                  other={to}
                  onActivate={to?.pick !== undefined ? () => choose(to) : undefined}
                  pressed={to?.pick !== undefined ? to.chosen === true : undefined}
                />
                {edge.note ? <span className="cai-graph-badge">{edge.note}</span> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </figure>
  );
}
