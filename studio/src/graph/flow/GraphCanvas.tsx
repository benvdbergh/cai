/**
 * The 2D canvas (FEAT-062, D55): React Flow draws node cards and edges, the layout service places
 * them, and the shared interaction rules apply. Read-only by default; only a host view that edits a
 * diagram lets the user move nodes (FEAT-067).
 */
import "@xyflow/react/dist/base.css";
import "../graph.css";
import {
  BaseEdge,
  Controls,
  getBezierPath,
  getSmoothStepPath,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactElement } from "react";
import { useGraphSelection, type Emphasis } from "../interaction.ts";
import type { FlatNode, PlacedNode } from "../layout/elk-layout.ts";
import { fixedLayout } from "../layout/fixed.ts";
import { layoutService as defaultLayoutService, type LayoutDirection, type LayoutKind, type LayoutService } from "../layout/service.ts";
import { Legend } from "../Legend.tsx";
import type { EdgeView, NodeView } from "../model.ts";
import { CARD_SIZE, NodeCard, type CardSize } from "../NodeCard.tsx";
import { CHANGE_TONES, hoverText, isDashedEdge, nodeAccessibleName } from "../rules.ts";

export const LAYING_OUT = "Laying out the drawing.";
export const LAYOUT_FAILED = "The layout failed, so the nodes show in a grid.";
/** How far an arrow key moves the selected node on a draggable canvas; Shift moves five steps. */
export const KEY_MOVE_STEP = 8;

const ARROW_STEPS: Readonly<Record<string, { x: number; y: number }>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export interface GraphCanvasProps {
  nodes: readonly NodeView[];
  edges: readonly EdgeView[];
  /** The accessible name of the drawing. */
  label: string;
  /** Default: layered. Pair, fan, row and grid are fixed layouts that need no ELK.js. */
  layout?: LayoutKind;
  direction?: LayoutDirection;
  /** Compound parents: child ID to parent ID. */
  parents?: ReadonlyMap<string, string>;
  size?: CardSize;
  /** Default false: the canvas is read-only (AC-062.15). */
  draggable?: boolean;
  /** Where a moved node ends up, when `draggable`: after a drag, or after an arrow key on the selected node. */
  onMove?: (id: string, position: { x: number; y: number }) => void;
  /**
   * Positions the host set by hand, such as a diagram's moved nodes. They win over the layout.
   * With this prop the host owns every move: report it through `onMove` and pass it back here.
   */
  positions?: ReadonlyMap<string, { x: number; y: number }>;
  /**
   * One column per value, left to right, with ELK.js layered partitions. The layout ignores the
   * edges, so that each column holds all of its nodes; the edges still draw.
   */
  columns?: ReadonlyMap<string, number>;
  /** With this, the user drags a connection from one card to another. */
  onConnect?: (from: string, to: string) => void;
  /** Default curved. Orthogonal draws each edge in horizontal and vertical segments. */
  edgeRouting?: "curved" | "orthogonal";
  /** Show each edge's relation name on the line. Default: with full cards. An edge's `note` shows either way. */
  edgeLabels?: boolean;
  /** Default true: a legend of what the drawing uses (AC-062.20). */
  legend?: boolean;
  /** With `onSelect`, the host owns the selection. */
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** What stands out instead of the selection's neighborhood, such as an edge row the user hovers (AC-063.19). */
  highlight?: Emphasis | null;
  layoutService?: LayoutService;
}

type CardData = {
  node: NodeView;
  size: CardSize;
  vertical: boolean;
  connectable: boolean;
  selected: boolean;
  highlighted: boolean;
  dimmed: boolean;
};
type CardNode = Node<CardData, "card">;
type LineData = { label: string | null; orthogonal: boolean };
type LineEdge = Edge<LineData, "line">;

function CardNodeView(props: NodeProps<CardNode>): ReactElement {
  const { data } = props;
  return (
    <>
      <Handle type="target" position={data.vertical ? Position.Top : Position.Left} isConnectable={data.connectable} />
      <NodeCard node={data.node} size={data.size} selected={data.selected} highlighted={data.highlighted} dimmed={data.dimmed} />
      <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} isConnectable={data.connectable} />
    </>
  );
}

function LineEdgeView(props: EdgeProps<LineEdge>): ReactElement {
  const [path, labelX, labelY] = props.data?.orthogonal ? getSmoothStepPath(props) : getBezierPath(props);
  const label = props.data?.label ?? undefined;
  return <BaseEdge path={path} labelX={labelX} labelY={labelY} label={label} />;
}

/** The edge's own text: the relation name when labels show, and the edge's note always. */
export function edgeLabel(edge: Pick<EdgeView, "relation" | "note">, showLabels: boolean): string | null {
  const parts = [showLabels ? edge.relation : null, edge.note || null].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The text on an edge's line: its own text, then its change tone, so the tone is never color alone (AC-062.8). */
export function lineText(edge: Pick<EdgeView, "relation" | "note" | "change">, showLabels: boolean): string | null {
  const parts = [edgeLabel(edge, showLabels), edge.change ? CHANGE_TONES[edge.change].badge : null].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

const NODE_TYPES = { card: CardNodeView };
const EDGE_TYPES = { line: LineEdgeView };

/** Parents before children, as React Flow wants. A child whose parent is not drawn sits on the root. */
export function parentsFirst(nodes: readonly NodeView[], parents?: ReadonlyMap<string, string>): { node: NodeView; parentId?: string }[] {
  if (!parents || parents.size === 0) return nodes.map((node) => ({ node }));
  const ids = new Set(nodes.map((node) => node.id));
  const parentOf = (id: string) => {
    const parent = parents.get(id);
    return parent !== undefined && ids.has(parent) && parent !== id ? parent : undefined;
  };
  const depth = new Map<string, number>();
  const depthOf = (id: string, seen: Set<string>): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const parent = parentOf(id);
    const value = parent === undefined || seen.has(parent) ? 0 : depthOf(parent, seen.add(id)) + 1;
    depth.set(id, value);
    return value;
  };
  return nodes
    .map((node, index) => ({ node, index, depth: depthOf(node.id, new Set()) }))
    .sort((a, b) => a.depth - b.depth || a.index - b.index)
    .map(({ node }) => {
      const parentId = parentOf(node.id);
      return parentId === undefined ? { node } : { node, parentId };
    });
}

function FitOnLayout(props: { version: number }): null {
  const flow = useReactFlow();
  useEffect(() => {
    void flow.fitView({ padding: 0.15 }).catch(() => undefined);
  }, [flow, props.version]);
  return null;
}

export function GraphCanvas(props: GraphCanvasProps): ReactElement {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

interface Placement {
  positions: ReadonlyMap<string, PlacedNode>;
  pending: boolean;
  failed: boolean;
  version: number;
}

function Canvas(props: GraphCanvasProps): ReactElement {
  const { nodes, edges, label, size = "compact", layout = "layered", direction = "RIGHT", draggable = false, legend = true } = props;
  const service = props.layoutService ?? defaultLayoutService;
  const vertical = direction === "DOWN";
  const showLabels = props.edgeLabels ?? size === "full";
  const selection = useGraphSelection(edges, { selectedId: props.selectedId, onSelect: props.onSelect, highlight: props.highlight });
  const { emphasis, selectedId, hoverId } = selection;

  const { columns, positions: pinned, onMove, onConnect } = props;
  const ordered = useMemo(() => parentsFirst(nodes, props.parents), [nodes, props.parents]);
  const flatNow = useMemo<FlatNode[]>(
    () =>
      ordered.map(({ node, parentId }) => {
        const partition = columns?.get(node.id);
        return {
          id: node.id,
          ...(parentId ? { parentId } : {}),
          ...CARD_SIZE[size],
          ...(partition === undefined ? {} : { partition }),
        };
      }),
    [ordered, size, columns],
  );
  const flatEdges = useMemo(() => {
    const ids = new Set(nodes.map((node) => node.id));
    return edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)).map((edge) => ({ id: edge.id, source: edge.from, target: edge.to }));
  }, [nodes, edges]);
  // A new title or a new selection in the host must not lay the drawing out again: only a new shape does.
  const flat = useSameWhile(flatNow, JSON.stringify(flatNow));
  const layoutEdges = useSameWhile(columns ? [] : flatEdges, columns ? "" : JSON.stringify(flatEdges));

  const [placement, setPlacement] = useState<Placement>(() => ({
    positions: new Map(fixedLayout("grid", flat).map((node) => [node.id, node])),
    pending: true,
    failed: false,
    version: 0,
  }));
  const [moved, setMoved] = useState<ReadonlyMap<string, { x: number; y: number }>>(new Map());

  useEffect(() => {
    let cancelled = false;
    setPlacement((current) => (current.pending ? current : { ...current, pending: true }));
    const settle = (placed: PlacedNode[], failed: boolean) => {
      if (cancelled) return;
      setMoved(new Map());
      setPlacement((current) => ({ positions: new Map(placed.map((node) => [node.id, node])), pending: false, failed, version: current.version + 1 }));
    };
    service.layout({ kind: layout, nodes: flat, edges: layoutEdges, direction }).then(
      (result) => settle(result.nodes, result.failed),
      () => settle(fixedLayout("grid", flat), true),
    );
    return () => {
      cancelled = true;
    };
  }, [service, layout, direction, flat, layoutEdges]);

  const rfNodes = useMemo<CardNode[]>(
    () =>
      ordered.map(({ node, parentId }) => {
        const at = placement.positions.get(node.id);
        const width = at?.width ?? CARD_SIZE[size].width;
        const height = at?.height ?? CARD_SIZE[size].height;
        const inFocus = emphasis?.nodes.has(node.id) ?? false;
        return {
          id: node.id,
          type: "card",
          position: moved.get(node.id) ?? pinned?.get(node.id) ?? at?.position ?? { x: 0, y: 0 },
          ...(parentId ? { parentId } : {}),
          width,
          height,
          style: { width, height },
          draggable,
          ariaLabel: nodeAccessibleName(node),
          data: {
            node,
            size,
            vertical,
            connectable: onConnect !== undefined,
            selected: node.id === selectedId,
            highlighted: inFocus && node.id !== selectedId,
            dimmed: emphasis !== null && !inFocus,
          },
        };
      }),
    [ordered, placement, moved, pinned, size, draggable, vertical, onConnect, emphasis, selectedId],
  );

  const edgeById = useMemo(() => new Map(edges.map((edge) => [edge.id, edge])), [edges]);
  const rfEdges = useMemo<LineEdge[]>(
    () =>
      flatEdges.map(({ id, source, target }) => {
        const edge = edgeById.get(id)!;
        const classes = [
          isDashedEdge(edge) ? "cai-edge-dashed" : "",
          emphasis?.edges.has(id) ? "cai-edge-highlighted" : emphasis ? "cai-edge-dimmed" : "",
          edge.change ? `cai-edge-${edge.change}` : "",
        ].filter(Boolean);
        return {
          id,
          source,
          target,
          type: "line",
          className: classes.join(" "),
          ariaLabel: [edge.relation, isDashedEdge(edge) ? (edge.status === "proposed" ? "proposed" : "target") : null, edge.change ? CHANGE_TONES[edge.change].badge : null]
            .filter(Boolean)
            .join(", "),
          focusable: false,
          data: { label: lineText(edge, showLabels), orthogonal: props.edgeRouting === "orthogonal" },
        };
      }),
    [flatEdges, edgeById, emphasis, showLabels, props.edgeRouting],
  );

  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const hovered = hoverId ? byId.get(hoverId) : undefined;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Escape") {
      selection.select(null);
      return;
    }
    const arrow = ARROW_STEPS[event.key];
    if (arrow) {
      const at = draggable && selectedId ? rfNodes.find((node) => node.id === selectedId)?.position : undefined;
      if (!at || !selectedId) return;
      event.preventDefault();
      const by = event.shiftKey ? KEY_MOVE_STEP * 5 : KEY_MOVE_STEP;
      moveTo(selectedId, { x: at.x + arrow.x * by, y: at.y + arrow.y * by });
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    const id = nodeIdOf(event.target);
    if (!id) return;
    event.preventDefault();
    selection.select(id);
  }

  function onFocus(event: FocusEvent<HTMLDivElement>): void {
    const id = nodeIdOf(event.target);
    if (id) selection.hover(id);
  }

  function onNodeDrag(node: CardNode): void {
    if (!draggable) return;
    setMoved((current) => new Map(current).set(node.id, node.position));
  }

  /** The end of a move. When the host owns the positions, the canvas lets go of its own copy. */
  function moveTo(id: string, position: { x: number; y: number }): void {
    setMoved((current) => {
      const next = new Map(current);
      if (pinned) next.delete(id);
      else next.set(id, position);
      return next;
    });
    onMove?.(id, position);
  }

  return (
    <div
      className="cai-graph-canvas cai-graph"
      role="group"
      aria-label={label}
      data-connectable={onConnect ? "true" : undefined}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={() => selection.hover(null)}
    >
      <div className="cai-graph-canvas-flow">
        <ReactFlow<CardNode, LineEdge>
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          nodesDraggable={draggable}
          nodesConnectable={onConnect !== undefined}
          elementsSelectable={false}
          deleteKeyCode={null}
          onConnect={(connection) => {
            if (connection.source !== connection.target) onConnect?.(connection.source, connection.target);
          }}
          onNodeDrag={(_event, node) => onNodeDrag(node)}
          onNodeDragStop={(_event, node) => {
            if (draggable) moveTo(node.id, node.position);
          }}
          onNodeClick={(_event, node) => selection.select(node.id)}
          onPaneClick={() => selection.select(null)}
          onNodeMouseEnter={(_event, node) => selection.hover(node.id)}
          onNodeMouseLeave={() => selection.hover(null)}
          minZoom={0.2}
          fitView
        >
          <Controls showInteractive={false} />
          <FitOnLayout version={placement.version} />
        </ReactFlow>
        {hovered ? (
          <div className="cai-graph-tooltip" role="tooltip">
            {hoverText(hovered)}
          </div>
        ) : null}
      </div>
      {placement.failed ? (
        <p className="cai-graph-status" role="status" data-failed="true">
          {LAYOUT_FAILED}
        </p>
      ) : placement.pending ? (
        <p className="cai-graph-status" role="status">
          {LAYING_OUT}
        </p>
      ) : null}
      {legend ? <Legend nodes={nodes} edges={edges} /> : null}
    </div>
  );
}

/** The same value as long as `key` stays the same. */
function useSameWhile<T>(value: T, key: string): T {
  const kept = useRef({ key, value });
  if (kept.current.key !== key) kept.current = { key, value };
  return kept.current.value;
}

function nodeIdOf(target: EventTarget): string | null {
  if (!(target instanceof Element)) return null;
  return target.closest(".react-flow__node")?.getAttribute("data-id") ?? null;
}
