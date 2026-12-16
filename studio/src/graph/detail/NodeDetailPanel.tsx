/**
 * The shared detail panel for every host view outside the Graph explorer (FEAT-063): it reads
 * `GET /node/{id}` and `GET /model`, keeps the Back history, draws the neighborhood snippet (FEAT-065) and offers Open in Graph explorer.
 */
import { useCallback, useEffect, useState, type ReactElement } from "react";
import { openStudioView, type CaidCall } from "../../caid/browser.ts";
import { useCaidLoad } from "../../ui/useCaidLoad.ts";
import type { NodeView } from "../model.ts";
import { NeighborhoodSnippet } from "../snippet/NeighborhoodSnippet.tsx";
import { loadNodeDetail, type DetailEdge } from "./data.ts";
import { DetailPanel, OPEN_IN_EXPLORER_LABEL, type DetailAction, type DetailState } from "./DetailPanel.tsx";

export const EXPLORER_ONLY_IN_VS_CODE = "The Graph explorer opens only in VS Code.";

export interface NodeDetailPanelProps {
  nodeId: string;
  /** How the panel calls caid. Defaults to the extension host. */
  call?: CaidCall;
  /** Edges outside caid's default read (FEAT-063 default: baseline and core). */
  include?: { include_working?: boolean; include_target?: boolean };
  onClose(): void;
  /** The panel moved to another node; a host that draws the node selects it (AC-063.3). */
  onNavigate?: (id: string) => void;
  /** Opens the explorer's local view of the node (AC-063.7). Defaults to asking the extension host. */
  onOpenInExplorer?: (id: string) => void;
  onEdgeHover?: (edge: DetailEdge | null) => void;
  /** More host actions after Open in Graph explorer. */
  actions?: (node: NodeView) => DetailAction[];
  /** Default true: the neighborhood snippet of the shown node (FEAT-065). The Graph explorer does not use this panel, so it never shows one. */
  snippet?: boolean;
}

export function NodeDetailPanel(props: NodeDetailPanelProps): ReactElement {
  const { nodeId, call, onNavigate } = props;
  const includeWorking = props.include?.include_working === true;
  const includeTarget = props.include?.include_target === true;
  const [trail, setTrail] = useState<readonly string[]>([nodeId]);
  const [report, setReport] = useState<string | null>(null);

  // The host picked another node: start a new trail there.
  useEffect(() => {
    setTrail((current) => (current[current.length - 1] === nodeId ? current : [nodeId]));
    setReport(null);
  }, [nodeId]);

  const current = trail[trail.length - 1] ?? nodeId;
  const load = useCallback(
    (caid: CaidCall) => loadNodeDetail(caid, current, { include_working: includeWorking, include_target: includeTarget }),
    [current, includeWorking, includeTarget],
  );
  const loaded = useCaidLoad({ connection: "live", call, load });

  function move(next: readonly string[]): void {
    setTrail(next);
    setReport(null);
    const id = next[next.length - 1];
    if (id) onNavigate?.(id);
  }

  function openInExplorer(id: string): void {
    if (props.onOpenInExplorer) props.onOpenInExplorer(id);
    else if (!openStudioView("graph-explorer", id)) setReport(EXPLORER_ONLY_IN_VS_CODE);
  }

  const data = loaded.status === "ready" ? loaded.data : undefined;
  let state: DetailState;
  if (loaded.status === "error") state = { status: "error", detail: loaded.detail, onRetry: loaded.reload };
  else if (!data) state = { status: "loading" };
  else if (data.found) state = { status: "ready", detail: data.detail };
  else state = { status: "missing", id: data.id };
  const node = state.status === "ready" ? state.detail.node : null;

  return (
    <DetailPanel
      state={state}
      actions={node ? [{ id: "explorer", label: OPEN_IN_EXPLORER_LABEL, run: () => openInExplorer(node.id) }, ...(props.actions?.(node) ?? [])] : []}
      onFollow={(id) => move([...trail, id])}
      onBack={trail.length > 1 ? () => move(trail.slice(0, -1)) : undefined}
      onClose={props.onClose}
      report={report}
      onReport={setReport}
      onEdgeHover={props.onEdgeHover}
      snippet={
        state.status === "ready" && props.snippet !== false ? (
          <NeighborhoodSnippet key={state.detail.node.id} start={state.detail.node} edges={state.detail.edges} include={props.include} onOpenInExplorer={openInExplorer} />
        ) : undefined
      }
    />
  );
}
