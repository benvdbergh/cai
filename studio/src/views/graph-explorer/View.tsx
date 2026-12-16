// The Graph explorer shows the graph itself in 3D (FEAT-045). It is a place to look around, not a saved view.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { Id } from "../../ui/kit/index.tsx";
import { AnalysisBanner } from "./analysis/Banner.tsx";
import { sampleImpact, type ImpactSource } from "./analysis/impact.ts";
import { requestPath } from "./analysis/path.ts";
import { browserCall, type CaidCall } from "../../caid/browser.ts";
import { hoverText } from "../../graph/index.ts";
import { caidUnreachableContent, EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { useCaidLoad, type ConnectionMode } from "../../ui/useCaidLoad.ts";
import { GraphCanvas, type CanvasHandle } from "./canvas/GraphCanvas.tsx";
import { FilteredEmpty, FiltersPanel } from "./filters/FiltersPanel.tsx";
import { useAsOfGraph, type ReadAsOf } from "./filters/useAsOfGraph.ts";
import { SAMPLES } from "../../samples.ts";
import { FIXTURE } from "./fixture.ts";
import { EMPTY_GRAPH, nodeIndex, type ExplorerGraph } from "./graph.ts";
import { emphasis as emphasisOf } from "./highlight/emphasis.ts";
import { displayOf } from "./layouts/display.ts";
import { loadExplorerGraph } from "./live/read.ts";
import { LayoutControls } from "./layouts/LayoutControls.tsx";
import { Legend } from "./layouts/Legend.tsx";
import { ScopeControls } from "./local/ScopeControls.tsx";
import { SaveViewpoint } from "./save/SaveViewpoint.tsx";
import { DetailPanel } from "./panel/DetailPanel.tsx";
import type { ExplorerSlotProps } from "./slots.ts";
import { explorerReducer, initialExplorerState } from "./state.ts";
import { visibleGraph } from "./visible.ts";
import "./view.css";

export const GRAPH_TITLE = "Graph explorer";
export const LOADING_LABEL = "Loading the graph.";
export const EMPTY_TITLE = "The graph has no nodes yet.";
export const EMPTY_DETAIL = "Nodes show here once ingest has written them to the graph.";
export const SAMPLE_GRAPH_LABEL = "Sample data";
export const SAMPLE_GRAPH_DETAIL = "This graph is sample data, not your workspace.";
export const TRUNCATED_LABEL = "Partial graph";
export const TRUNCATED_DETAIL =
  "The graph is larger than one read holds, so only its best-connected part shows. Use the local view to look at one area.";
export const NO_WEBGL_TITLE = "The 3D view cannot start.";
export const CANVAS_LABEL =
  "3D graph. Arrow keys rotate and zoom, Shift with arrow keys pans, F fits, Escape clears the selection.";

export interface ViewProps {
  status?: "loading" | "ready" | "error";
  detail?: string;
  onRetry?: () => void;
  /** The graph to show. Without one the view shows the sample graph and says so. */
  graph?: ExplorerGraph;
  /** Select this node on open, such as from Completeness (`?view=graph-explorer&node=<id>`). */
  initialNodeId?: string;
  /** Re-read the live graph for an as-of date (FEAT-052). Without it, as-of filters the loaded edges. */
  readAsOf?: ReadAsOf;
  /** Where impact comes from (FEAT-056). Defaults to caid for a live graph and to the sample graph otherwise. */
  impact?: ImpactSource;
  /** How the view calls caid, such as to save the filters as a viewpoint (FEAT-057). Defaults to the extension host. */
  call?: CaidCall;
}

export interface LiveViewProps {
  call?: CaidCall;
  connection?: ConnectionMode;
  initialNodeId?: string;
}

/** The Studio tab: reads the live graph from caid (FEAT-051), or shows the sample graph when caid is not running. */
export function LiveView({ call, connection = "probe", initialNodeId }: LiveViewProps = {}): ReactElement {
  const loaded = useCaidLoad({ connection, call, load: loadExplorerGraph, fixture: SAMPLES ? FIXTURE : undefined });
  const live = loaded.status === "ready" && loaded.source === "live";
  const readAsOf = useCallback((date: string) => loadExplorerGraph(call ?? browserCall, date), [call]);
  return (
    <View
      status={loaded.status}
      detail={loaded.status === "error" ? loaded.detail : undefined}
      onRetry={loaded.reload}
      graph={live ? loaded.data : undefined}
      initialNodeId={initialNodeId}
      readAsOf={live ? readAsOf : undefined}
      call={call}
    />
  );
}

export function View(props: ViewProps = {}): ReactElement {
  const { status = "ready", detail, onRetry } = props;
  if (status === "loading") return <LoadingState label={LOADING_LABEL} />;
  if (status === "error") {
    const unreachable = caidUnreachableContent();
    return <ErrorState title={unreachable.title} detail={detail ?? unreachable.detail} onRetry={() => onRetry?.()} />;
  }
  const graph = props.graph ?? (SAMPLES ? FIXTURE : EMPTY_GRAPH);
  if (graph.nodes.length === 0) {
    return (
      <section className="graph-explorer cai-shell" aria-label={GRAPH_TITLE}>
        <ExplorerHeader sample={props.graph === undefined} truncated={graph.truncated} />
        <EmptyState title={EMPTY_TITLE} detail={EMPTY_DETAIL} />
      </section>
    );
  }
  return (
    <Explorer
      graph={graph}
      sample={props.graph === undefined}
      initialNodeId={props.initialNodeId}
      impact={props.impact}
      readAsOf={props.graph === undefined ? undefined : props.readAsOf}
      call={props.call ?? browserCall}
    />
  );
}

function ExplorerHeader(props: {
  sample: boolean;
  truncated?: boolean;
  children?: ReactElement[];
  /** After the labels, at the end of the header. */
  actions?: ReactElement;
}): ReactElement {
  return (
    <header className="graph-header">
      <h1>{GRAPH_TITLE}</h1>
      {props.children}
      <span className="graph-spacer" />
      {props.truncated ? (
        <span className="graph-sample graph-truncated" role="status" title={TRUNCATED_DETAIL} aria-label={TRUNCATED_DETAIL}>
          {TRUNCATED_LABEL}
        </span>
      ) : null}
      {props.sample ? (
        <span className="graph-sample" role="note" title={SAMPLE_GRAPH_DETAIL} aria-label={SAMPLE_GRAPH_DETAIL}>
          {SAMPLE_GRAPH_LABEL}
        </span>
      ) : null}
      {props.actions}
    </header>
  );
}

/**
 * The node to select when the explorer opens from another view. An edge id selects the edge's from node,
 * whose detail panel lists the edge (FEAT-062). An id the graph does not hold selects nothing.
 */
export function initialSelectionOf(graph: ExplorerGraph, id: string | undefined): string | null {
  if (!id) return null;
  if (graph.nodes.some((node) => node.id === id)) return id;
  const edge = graph.edges.find((item) => item.id === id);
  return edge && graph.nodes.some((node) => node.id === edge.from) ? edge.from : null;
}

function Explorer(props: {
  graph: ExplorerGraph;
  sample: boolean;
  initialNodeId?: string;
  impact?: ImpactSource;
  readAsOf?: ReadAsOf;
  call: CaidCall;
}): ReactElement {
  const [state, dispatch] = useReducer(
    explorerReducer,
    initialSelectionOf(props.graph, props.initialNodeId),
    initialExplorerState,
  );
  const { graph, read: asOfRead } = useAsOfGraph(props.graph, state.filters.asOf, props.readAsOf);
  const byId = useMemo(() => nodeIndex(graph), [graph]);
  const visible = useMemo(() => visibleGraph(graph, state), [graph, state]);
  const emphasis = useMemo(() => emphasisOf(visible, state), [visible, state]);
  const display = useMemo(
    () => displayOf(graph, visible, state.layout, emphasis, state.selection.selectedId),
    [graph, visible, state.layout, emphasis, state.selection.selectedId],
  );
  const flat = state.layout.mode === "flat";
  const canvas = useRef<CanvasHandle>(null);
  const [orbiting, setOrbiting] = useState(false);
  // 2D does not rotate (AC-054.3), so it has no orbit either.
  useEffect(() => {
    if (flat) setOrbiting(false);
  }, [flat]);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // A new scope fits the view to what it shows (AC-055.1). The first render fits on its own.
  const scopeShown = useRef(state.scope);
  useEffect(() => {
    if (scopeShown.current === state.scope) return;
    scopeShown.current = state.scope;
    canvas.current?.fitWhenSettled();
  }, [state.scope]);

  const impact = useMemo(
    () => props.impact ?? (SAMPLES && props.sample ? sampleImpact(graph) : undefined),
    [props.impact, props.sample, graph],
  );
  const slot: ExplorerSlotProps = { graph, visible, state, dispatch, impact, asOfRead };
  const picking = state.analysis.picking;

  // While a path waits for its second node, a click in the graph picks it instead of selecting (FEAT-056).
  function onSelect(id: string | null): void {
    if (picking !== null) {
      if (id) requestPath(slot, picking, id);
      else dispatch({ type: "analysis/cancel" });
      return;
    }
    dispatch(id ? { type: "selection/select", id } : { type: "selection/clear" });
  }
  const selected = state.selection.selectedId ? byId.get(state.selection.selectedId) : undefined;
  const hovered = state.selection.hoverId ? byId.get(state.selection.hoverId) : undefined;
  const domainLabel = (id: string) => graph.domains.find((domain) => domain.id === id)?.label ?? id;

  function toggleOrbit(): void {
    const next = !orbiting;
    setOrbiting(next);
    canvas.current?.setAutoOrbit(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const view = canvas.current;
    if (!view) return;
    const keys: Record<string, () => void> = event.shiftKey
      ? {
          ArrowLeft: () => view.pan(-1, 0),
          ArrowRight: () => view.pan(1, 0),
          ArrowUp: () => view.pan(0, 1),
          ArrowDown: () => view.pan(0, -1),
        }
      : {
          ArrowLeft: () => view.rotate(-1),
          ArrowRight: () => view.rotate(1),
          ArrowUp: () => view.zoom(1),
          ArrowDown: () => view.zoom(-1),
          "+": () => view.zoom(1),
          "=": () => view.zoom(1),
          "-": () => view.zoom(-1),
          f: () => view.fit(),
          Escape: () => dispatch(picking !== null ? { type: "analysis/cancel" } : { type: "selection/clear" }),
        };
    const run = keys[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  }

  return (
    <section className="graph-explorer cai-shell" aria-label={GRAPH_TITLE}>
      <ExplorerHeader
        sample={props.sample}
        truncated={graph.truncated}
        actions={<SaveViewpoint graph={graph} state={state} live={!props.sample} call={props.call} />}
      >
        <ScopeControls key="scope" {...slot} />
        <LayoutControls key="layout" {...slot} />
      </ExplorerHeader>
      <div className="graph-body">
        <div className="graph-stage">
          {unavailable === null ? (
            <div
              className="graph-canvas-wrap"
              tabIndex={0}
              role="application"
              aria-label={CANVAS_LABEL}
              aria-describedby="graph-status"
              onKeyDown={onKeyDown}
            >
              <GraphCanvas
                key={attempt}
                ref={canvas}
                graph={visible}
                emphasis={emphasis}
                selectedId={state.selection.selectedId}
                display={display}
                onSelect={onSelect}
                onHover={(id, point) => {
                  setPointer(point);
                  dispatch({ type: "selection/hover", id });
                }}
                onUnavailable={setUnavailable}
              />
            </div>
          ) : (
            <ErrorState
              title={NO_WEBGL_TITLE}
              detail={`This window has no WebGL. ${unavailable}`}
              onRetry={() => {
                setUnavailable(null);
                setAttempt((value) => value + 1);
              }}
            />
          )}

          <div className="graph-slot-top">
            <AnalysisBanner {...slot} />
          </div>
          {visible.nodes.length === 0 ? <FilteredEmpty dispatch={dispatch} /> : null}

          <div className="graph-slot-left">
            <FiltersPanel {...slot} />
          </div>

          {hovered ? (
            <div
              className="graph-tooltip"
              role="tooltip"
              style={pointer ? { left: pointer.x + 14, top: pointer.y + 14 } : undefined}
            >
              <Id>{hovered.id}</Id>
              <span>{hoverText({ title: hovered.title, typeLabel: hovered.type, domainTitle: domainLabel(hovered.domain) })}{hovered.state === "target" ? " · target" : ""}</span>
            </div>
          ) : null}

          <div className="graph-camera" role="toolbar" aria-label="Camera">
            <CameraButton label="Rotate left" glyph="↺" disabled={flat} onClick={() => canvas.current?.rotate(-1)} />
            <CameraButton label="Rotate right" glyph="↻" disabled={flat} onClick={() => canvas.current?.rotate(1)} />
            <CameraButton label="Pan left" glyph="←" onClick={() => canvas.current?.pan(-1, 0)} />
            <CameraButton label="Pan right" glyph="→" onClick={() => canvas.current?.pan(1, 0)} />
            <CameraButton label="Pan up" glyph="↑" onClick={() => canvas.current?.pan(0, 1)} />
            <CameraButton label="Pan down" glyph="↓" onClick={() => canvas.current?.pan(0, -1)} />
            <CameraButton label="Zoom out" glyph="−" onClick={() => canvas.current?.zoom(-1)} />
            <CameraButton label="Zoom in" glyph="+" onClick={() => canvas.current?.zoom(1)} />
            <button type="button" className="graph-camera-button" onClick={() => canvas.current?.fit()}>
              Fit
            </button>
            <button type="button" className="graph-camera-button" aria-pressed={orbiting} disabled={flat} onClick={toggleOrbit}>
              Orbit
            </button>
          </div>

          <div className="graph-footer">
            <p id="graph-status" className="graph-counts" role="status">
              {visible.nodes.length} nodes · {visible.edges.length} edges · {graph.nodes.length - visible.nodes.length} hidden
              {selected ? (
                <>
                  {" · Selected "}
                  <Id>{selected.id}</Id> {selected.title}
                </>
              ) : null}
            </p>
            <Legend {...slot} />
          </div>
        </div>
        <DetailPanel {...slot} read={props.sample ? undefined : props.call} />
      </div>
    </section>
  );
}

function CameraButton(props: { label: string; glyph: string; disabled?: boolean; onClick: () => void }): ReactElement {
  return (
    <button
      type="button"
      className="graph-camera-button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <span aria-hidden="true">{props.glyph}</span>
    </button>
  );
}
