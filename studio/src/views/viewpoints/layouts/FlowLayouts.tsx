/**
 * The tree, graph and diagram layouts on the shared 2D canvas (FEAT-067): node cards, ELK.js
 * layouts, the FEAT-062 hover and selection, and the shared detail panel for a selected element.
 */
import { useState, type ReactElement } from "react";
import { openStudioView, type CaidCall } from "../../../caid/browser.ts";
import {
  DetailPanel,
  EXPLORER_ONLY_IN_VS_CODE,
  GraphCanvas,
  NodeDetailPanel,
  OPEN_IN_EXPLORER_LABEL,
  type DetailState,
  type LayoutDirection,
  type LayoutKind,
  type LayoutService,
} from "../../../graph/index.ts";
import { localDetail, pinnedPositions, type Cards, type DiagramCards } from "./cards.ts";

export interface ElementPanelProps {
  nodeId: string;
  cards: Cards;
  /** caid is up, so a node with an ID reads `GET /node/{id}`. */
  live: boolean;
  call: CaidCall;
  /** A staged element has no ID in caid yet: the panel shows its staged values. */
  staged: boolean;
  onSelect(id: string | null): void;
}

/** Mount with `key={nodeId}`, so that the panel's report starts empty for each element. */
export function ElementPanel({ nodeId, cards, live, call, staged, onSelect }: ElementPanelProps): ReactElement {
  const [report, setReport] = useState<string | null>(null);
  const drawn = (id: string) => cards.nodes.some((node) => node.id === id);
  if (live && !staged) {
    return (
      <NodeDetailPanel
        nodeId={nodeId}
        call={call}
        onClose={() => onSelect(null)}
        onNavigate={(id) => {
          if (drawn(id)) onSelect(id);
        }}
      />
    );
  }
  const detail = localDetail(nodeId, cards);
  const state: DetailState = detail ? { status: "ready", detail } : { status: "missing", id: nodeId };
  const openInExplorer = () => {
    if (!openStudioView("graph-explorer", nodeId)) setReport(EXPLORER_ONLY_IN_VS_CODE);
  };
  return (
    <DetailPanel
      state={state}
      actions={staged ? [] : [{ id: "explorer", label: OPEN_IN_EXPLORER_LABEL, run: openInExplorer }]}
      onFollow={(id) => {
        if (drawn(id)) onSelect(id);
      }}
      onClose={() => onSelect(null)}
      report={report}
      onReport={setReport}
    />
  );
}

interface FlowLayoutProps {
  cards: Cards;
  live: boolean;
  call: CaidCall;
  layoutService?: LayoutService;
}

function FlowLayout(props: FlowLayoutProps & { label: string; layout: LayoutKind; direction: LayoutDirection; edgeLabels: boolean }): ReactElement {
  const { cards, label } = props;
  const [selected, setSelected] = useState<string | null>(null);
  const shown = selected !== null && cards.nodes.some((node) => node.id === selected) ? selected : null;
  return (
    <section aria-label={label}>
      <div className="vp-split">
        <div className="vp-main vp-flow">
          <GraphCanvas
            nodes={cards.nodes}
            edges={cards.edges}
            label={`${label} drawing`}
            layout={props.layout}
            direction={props.direction}
            edgeLabels={props.edgeLabels}
            selectedId={shown}
            onSelect={setSelected}
            layoutService={props.layoutService}
          />
        </div>
        {shown ? (
          <div className="vp-side">
            <ElementPanel key={shown} nodeId={shown} cards={cards} live={props.live} call={props.call} staged={false} onSelect={setSelected} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Parents above children, laid out by ELK.js mrtree (AC-067.1). */
export function TreeLayout(props: FlowLayoutProps): ReactElement {
  return <FlowLayout {...props} label="Tree" layout="mrtree" direction="DOWN" edgeLabels={false} />;
}

/** The whole scope, fitted to the view, laid out by ELK.js layered (AC-067.2). */
export function GraphLayout(props: FlowLayoutProps): ReactElement {
  return <FlowLayout {...props} label="Graph" layout="layered" direction="RIGHT" edgeLabels />;
}

export interface DiagramCanvasProps {
  cards: DiagramCards;
  /** Saved or moved positions, in the coordinates the viewpoint file stores. */
  positions: Record<string, { x: number; y: number }>;
  /** False while the Connect tool is on. */
  movable: boolean;
  selectedId: string | null;
  onSelect(id: string | null): void;
  onMove(id: string, position: { x: number; y: number }): void;
  onConnect(from: string, to: string): void;
  layoutService?: LayoutService;
}

/** One column per domain (ELK.js layered partitions); a moved position wins over the layout. */
export function DiagramCanvas(props: DiagramCanvasProps): ReactElement {
  const { cards } = props;
  return (
    <div className="vp-flow" data-testid="diagram-canvas">
      <GraphCanvas
        nodes={cards.nodes}
        edges={cards.edges}
        label="Diagram drawing"
        size="full"
        columns={cards.columns}
        positions={pinnedPositions(props.positions)}
        draggable={props.movable}
        onMove={props.onMove}
        onConnect={props.onConnect}
        edgeLabels
        edgeRouting="orthogonal"
        selectedId={props.selectedId}
        onSelect={props.onSelect}
        layoutService={props.layoutService}
      />
    </div>
  );
}
