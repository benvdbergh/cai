import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import type { CaidCall } from "../../../caid/browser.ts";
import { DetailPanel as SharedPanel, loadNodeDetail, type DetailEdge, type NodeDetail } from "../../../graph/index.ts";
import type { HighlightState } from "../highlight/state.ts";
import type { ExplorerSlotProps } from "../slots.ts";
import { nodeDetails, withNodeRead } from "./details.ts";
import { PANEL_ENTRIES, type PanelEntry } from "./entries.ts";
import { previousNode } from "./state.ts";

export {
  BACK_LABEL,
  CLOSE_LABEL,
  copiedReport,
  copyFailedReport,
  COPY_ID_LABEL,
  NO_NOTE,
  NO_SOURCE,
  NOTE_ONLY_IN_VS_CODE,
  OPEN_NOTE_LABEL,
  PANEL_LABEL,
} from "../../../graph/index.ts";

export const NO_EDGES = "No edges match these filters. This node is an orphan in this view.";
export const HIDDEN_NODE = "The filters hide this node, so its edges do not show.";
/** The highlight kind the panel sets while an edge is hovered or focused. */
export const EDGE_HIGHLIGHT = "edge";

export interface DetailPanelProps extends ExplorerSlotProps {
  /** Entry points from other features. Defaults to the registered ones. */
  entries?: readonly PanelEntry[];
  /** caid, on live data: the panel also reads the node's summary and edge evidence from `GET /node/{id}` (FEAT-063). */
  read?: CaidCall;
}

/**
 * Right side panel slot: the explorer hosts the shared detail panel (FEAT-063). It reads the
 * explorer's graph, so the edges follow the filters; it keeps Back in the explorer state, makes the
 * linked node of a hovered edge stand out in the graph (AC-053.3), and offers the explorer's own
 * entries (Local view, Path, Impact) instead of Open in Graph explorer (AC-063.8).
 */
export function DetailPanel(props: DetailPanelProps): ReactElement | null {
  const { graph, visible, state, dispatch, read } = props;
  const entries = props.entries ?? PANEL_ENTRIES;
  const selectedId = state.selection.selectedId;
  const base = useMemo(() => (selectedId ? nodeDetails(graph, visible, selectedId) : null), [graph, visible, selectedId]);
  const shown = useMemo(() => new Set(visible.nodes.map((node) => node.id)), [visible]);
  const [live, setLive] = useState<NodeDetail | null>(null);

  const lastSelected = useRef(selectedId);
  const goingBack = useRef(false);
  // The highlight to put back when the pointer or focus leaves an edge; undefined when no edge holds it.
  const saved = useRef<HighlightState | null | undefined>(undefined);

  // Every move away from a node, from the panel, the canvas or search, can be undone with Back (AC-053.4).
  useEffect(() => {
    const from = lastSelected.current;
    lastSelected.current = selectedId;
    if (goingBack.current) {
      goingBack.current = false;
    } else if (from && selectedId && from !== selectedId) {
      dispatch({ type: "panel/visit", from });
    }
  }, [selectedId, dispatch]);

  // On live data, the node read adds the summary and the edge evidence. A failed read leaves the graph's view.
  useEffect(() => {
    setLive(null);
    if (!read || !selectedId) return undefined;
    let cancelled = false;
    loadNodeDetail(read, selectedId, { include_working: true, include_target: true }).then(
      (answer) => {
        if (!cancelled && answer.found) setLive(answer.detail);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [read, selectedId]);

  if (!base) return null;
  const detail = withNodeRead(base, live);
  const node = graph.nodes.find((item) => item.id === detail.node.id)!;
  const back = previousNode(state.panel);

  function restoreHighlight(): void {
    const before = saved.current;
    if (before === undefined) return;
    saved.current = undefined;
    dispatch(before ? { type: "highlight/set", highlight: before } : { type: "highlight/clear" });
  }

  function showEdge(edge: DetailEdge | null): void {
    if (!edge) {
      restoreHighlight();
      return;
    }
    if (saved.current === undefined) {
      saved.current = state.highlight?.kind === EDGE_HIGHLIGHT ? null : state.highlight;
    }
    dispatch({
      type: "highlight/set",
      highlight: { kind: EDGE_HIGHLIGHT, label: `${edge.relation} · ${edge.other.title}`, nodes: [detail.node.id, edge.other.id], edges: [edge.id] },
    });
  }

  function goBack(): void {
    if (!back) return;
    restoreHighlight();
    dispatch({ type: "panel/back" });
    if (back === detail.node.id) return;
    goingBack.current = true;
    dispatch({ type: "selection/select", id: back });
  }

  return (
    <SharedPanel
      state={{ status: "ready", detail }}
      actions={entries
        .filter((entry) => entry.available?.(props, node) ?? true)
        .map((entry) => ({ id: entry.id, label: entry.label, pressed: entry.pressed?.(props, node), run: () => entry.run(props, node) }))}
      onFollow={(id) => {
        restoreHighlight();
        dispatch({ type: "selection/select", id });
      }}
      onBack={back ? goBack : undefined}
      onClose={() => {
        restoreHighlight();
        dispatch({ type: "selection/clear" });
      }}
      report={state.panel.report}
      onReport={(text) => dispatch({ type: "panel/report", text })}
      onEdgeHover={showEdge}
      edgesNote={shown.has(detail.node.id) ? null : HIDDEN_NODE}
      noEdgesText={NO_EDGES}
    />
  );
}
