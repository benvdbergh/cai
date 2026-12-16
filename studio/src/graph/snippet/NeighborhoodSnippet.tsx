/**
 * The neighborhood snippet (FEAT-065): a drawing of one node, or the nodes of one change, and
 * their direct neighbors on the 2D canvas, with a way to the Graph explorer. It shows outside the
 * Graph explorer only (D55). A click on a neighbor selects it and leaves the start node as it is;
 * the panel's edge rows stay the keyboard path through the neighbors.
 */
import { useCallback, useMemo, useState, type ReactElement } from "react";
import type { CaidCall } from "../../caid/browser.ts";
import { ErrorState, LoadingState } from "../../ui/states.tsx";
import { useCaidLoad } from "../../ui/useCaidLoad.ts";
import type { ChangeSet } from "../change/model.ts";
import { directionLabel, loadNodeDetail, type DetailEdge } from "../detail/data.ts";
import { GraphCanvas } from "../flow/GraphCanvas.tsx";
import type { NodeView } from "../model.ts";
import { buildNeighborhood, snippetLayout, snippetSummary, withChange, type Neighborhood, type SnippetGroup } from "./data.ts";
import "./snippet.css";

export const SNIPPET_HEADING = "Neighborhood";
export const OPEN_SNIPPET_IN_EXPLORER = "Open neighborhood in Graph explorer";
export const SNIPPET_NO_EDGES = "This node has no edges to draw.";
export const SNIPPET_LOADING = "Loading the neighborhood.";
export const SNIPPET_LOAD_FAILED = "The neighborhood did not load.";
export const SNIPPET_NOT_IN_GRAPH = "This node is not in the graph.";

type Include = { include_working?: boolean; include_target?: boolean };

export interface NeighborhoodSnippetProps {
  start: NodeView;
  /** The start node's direct edges, as the shared detail panel reads them. */
  edges: readonly DetailEdge[];
  /** What the host view shows beyond caid's default read (AC-065.10). */
  include?: Include;
  /** Opens the explorer's local view with the start node selected (AC-065.3, AC-055.4). */
  onOpenInExplorer(id: string): void;
}

function groupLabel(group: SnippetGroup): string {
  return `${directionLabel(group.direction)} ${group.relation} (${group.count})`;
}

export function NeighborhoodSnippet(props: NeighborhoodSnippetProps): ReactElement {
  const { start, edges } = props;
  const starts = useMemo(() => [{ start, edges }], [start, edges]);
  return <SnippetDrawing starts={starts} include={props.include} onOpenInExplorer={props.onOpenInExplorer} />;
}

function SnippetDrawing(props: { starts: readonly Neighborhood[]; change?: ChangeSet; include?: Include; onOpenInExplorer(id: string): void }): ReactElement {
  const { starts, change, onOpenInExplorer } = props;
  const includeTarget = props.include?.include_target === true;
  const includeWorking = props.include?.include_working === true;
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const snippet = useMemo(() => {
    const built = buildNeighborhood(starts, { includeTarget, includeWorking, unfolded });
    return change ? withChange(built, change) : built;
  }, [starts, change, includeTarget, includeWorking, unfolded]);
  const layout = useMemo(() => snippetLayout(snippet.side), [snippet]);
  const summary = snippetSummary(snippet);
  const first = snippet.starts[0];

  function toggle(id: string): void {
    setSelectedId(null);
    setUnfolded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function select(id: string | null): void {
    if (id !== null && snippet.groups.some((group) => group.id === id && !group.unfolded)) toggle(id);
    else setSelectedId(id);
  }

  return (
    <section className="cai-snippet" aria-label={summary}>
      <div className="cai-snippet-head">
        <h3>{SNIPPET_HEADING}</h3>
        {first ? (
          <button type="button" className="cai-button" onClick={() => onOpenInExplorer(first.id)}>
            {OPEN_SNIPPET_IN_EXPLORER}
          </button>
        ) : null}
      </div>
      {snippet.edges.length === 0 ? (
        <p className="cai-detail-empty">{SNIPPET_NO_EDGES}</p>
      ) : (
        <GraphCanvas
          nodes={snippet.nodes}
          edges={snippet.edges}
          label={summary}
          layout="fan"
          layoutService={layout}
          edgeLabels
          selectedId={selectedId}
          onSelect={select}
        />
      )}
      {snippet.groups.length > 0 ? (
        <ul className="cai-snippet-groups" aria-label="Groups">
          {snippet.groups.map((group) => (
            <li key={group.id}>
              <button type="button" className="cai-detail-link" aria-expanded={group.unfolded} onClick={() => toggle(group.id)}>
                {`${group.unfolded ? "Fold" : "Unfold"} ${groupLabel(group)}`}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export interface NodeSnippetProps {
  nodeId: string;
  /** How the snippet calls caid. Defaults to the extension host. */
  call?: CaidCall;
  include?: Include;
  onOpenInExplorer(id: string): void;
}

/** A snippet that reads its start node itself, for a host without the shared detail panel. A failed read stays inside the snippet (AC-065.12). */
export function NodeSnippet(props: NodeSnippetProps): ReactElement {
  const nodeIds = useMemo(() => [props.nodeId], [props.nodeId]);
  return <ChangeSnippet nodeIds={nodeIds} call={props.call} include={props.include} onOpenInExplorer={props.onOpenInExplorer} />;
}

export interface ChangeSnippetProps {
  /** The current nodes the change names, usually one or two. */
  nodeIds: readonly string[];
  /** The proposed change, drawn in its change tone over the current edges (AC-065.8). */
  change?: ChangeSet;
  call?: CaidCall;
  include?: Include;
  onOpenInExplorer(id: string): void;
}

/** The current direct edges of the nodes a change names (AC-065.8). It reads each node itself; a failed read stays inside the snippet (AC-065.12). */
export function ChangeSnippet(props: ChangeSnippetProps): ReactElement {
  const { call } = props;
  const key = props.nodeIds.join("\n");
  const includeWorking = props.include?.include_working === true;
  const includeTarget = props.include?.include_target === true;
  const load = useCallback(
    (caid: CaidCall) =>
      Promise.all(key.split("\n").map((id) => loadNodeDetail(caid, id, { include_working: includeWorking, include_target: includeTarget }))),
    [key, includeWorking, includeTarget],
  );
  const loaded = useCaidLoad({ connection: "live", call, load });
  const starts = useMemo(
    () => (loaded.data ?? []).flatMap((read): Neighborhood[] => (read.found ? [{ start: read.detail.node, edges: read.detail.edges }] : [])),
    [loaded.data],
  );

  if (loaded.status === "error") {
    return (
      <section className="cai-snippet" aria-label={SNIPPET_HEADING}>
        <ErrorState title={SNIPPET_LOAD_FAILED} detail={loaded.detail} onRetry={loaded.reload} />
      </section>
    );
  }
  if (loaded.data === undefined) {
    return (
      <section className="cai-snippet" aria-label={SNIPPET_HEADING}>
        <LoadingState label={SNIPPET_LOADING} />
      </section>
    );
  }
  if (starts.length === 0) {
    return (
      <section className="cai-snippet" aria-label={SNIPPET_HEADING}>
        <p className="cai-detail-empty">{SNIPPET_NOT_IN_GRAPH}</p>
      </section>
    );
  }
  return <SnippetDrawing key={key} starts={starts} change={props.change} include={props.include} onOpenInExplorer={props.onOpenInExplorer} />;
}
