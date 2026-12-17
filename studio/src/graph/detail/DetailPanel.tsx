/**
 * The shared detail panel (FEAT-063): what a node is, what it connects to, where its detail lives
 * and where to look next, and the same for one edge. For a proposed node with no ID yet, it shows
 * the proposed values and no action that needs an ID. Every host view feeds it the same data shape
 * and keeps its own selection; the panel is also the keyboard and screen reader path through the
 * graph, since every edge row, linked node and action is a named button (AC-063.16).
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { openVaultNote } from "../../caid/browser.ts";
import { Id } from "../../ui/kit/index.tsx";
import { ErrorState, LoadingState } from "../../ui/states.tsx";
import { EdgeCard, formatConfidence } from "../EdgeCard.tsx";
import { ENGINE_RELATIONS, type NodeView } from "../model.ts";
import { ChangeBadge, NodeCard } from "../NodeCard.tsx";
import { isTarget, statusMark } from "../rules.ts";
import { directionLabel, groupEdges, noteToOpen, type DetailEdge, type DetailNote, type NodeDetail } from "./data.ts";
import "./detail.css";

export const PANEL_LABEL = "Node details";
export const EDGE_PANEL_LABEL = "Edge details";
export const PROPOSED_PANEL_LABEL = "Proposed node";
export const NO_ID_YET = "Proposed: no ID until accept.";
export const CLOSE_LABEL = "Close details";
export const BACK_LABEL = "Back";
export const OPEN_NOTE_LABEL = "Open note";
export const COPY_ID_LABEL = "Copy ID";
export const OPEN_IN_EXPLORER_LABEL = "Open in Graph explorer";
export const LOADING_LABEL = "Loading the node.";
export const LOAD_FAILED = "The node did not load.";
export const NO_NOTE = "No note linked to this node.";
export const NO_SOURCE = "No source linked to this node.";
export const NO_EDGES = "This node has no edges.";
export const NOTE_ONLY_IN_VS_CODE = "The note opens only in VS Code.";
export const NOT_IN_GRAPH = "This node is not in the graph.";
export const PICK_NOTE = "Pick the note to open.";
export const UNMAPPED = "This relation is unmapped: it has no vocabulary term.";
export const ENGINE_RELATION = "A link between a node and its note or source.";
export const EVIDENCE_NOT_AVAILABLE = "The evidence is not available.";
export const NO_EVIDENCE = "No evidence is recorded.";

export function copiedReport(id: string): string {
  return `Copied ${id}.`;
}

export function copyFailedReport(id: string): string {
  return `The clipboard is not available here. The ID is ${id}.`;
}

/** An action in the panel's toolbar, such as Open in Graph explorer, or the explorer's Local view. */
export interface DetailAction {
  id: string;
  label: string;
  /** Pressed state for a toggle, such as the local view being on. */
  pressed?: boolean;
  title?: string;
  run(): void;
}

export type DetailState =
  | { status: "loading" }
  | { status: "error"; detail: string; onRetry: () => void }
  | { status: "missing"; id: string }
  | { status: "ready"; detail: NodeDetail }
  /** A node that a proposal adds and that has no ID yet: its proposed values, and no action that needs an ID (AC-064.8). */
  | { status: "proposed"; node: NodeView; values: readonly { label: string; value: string }[] };

export interface DetailPanelProps {
  state: DetailState;
  /** The host's actions. Outside the explorer: Open in Graph explorer. In the explorer: Local view, Path and Impact (AC-063.8). */
  actions?: readonly DetailAction[];
  /** Move to the node at the other end of an edge (AC-063.3). */
  onFollow?: (id: string) => void;
  /** Present when there is a node to go back to (AC-063.4). */
  onBack?: () => void;
  onClose(): void;
  /** The panel's last message, such as the copied ID (AC-063.11). */
  report?: string | null;
  onReport?: (text: string | null) => void;
  /** Pointer or focus on an edge row, so a host that draws the graph can make the linked node stand out (AC-063.19). */
  onEdgeHover?: (edge: DetailEdge | null) => void;
  /** Opens a vault note; false when no editor is bound. Defaults to the extension host. */
  openNote?: (path: string) => boolean;
  /** Shown instead of the edge list, such as when the explorer's filters hide the node. */
  edgesNote?: string | null;
  /** Shown when the node has no edges. */
  noEdgesText?: string;
  /** Where a neighborhood drawing goes (FEAT-065). */
  snippet?: ReactNode;
}

export function DetailPanel(props: DetailPanelProps): ReactElement {
  const { state } = props;
  if (state.status === "loading") {
    return (
      <aside className="cai-detail" aria-label={PANEL_LABEL}>
        <PanelHead onClose={props.onClose} />
        <LoadingState label={LOADING_LABEL} />
      </aside>
    );
  }
  if (state.status === "error") {
    return (
      <aside className="cai-detail" aria-label={PANEL_LABEL}>
        <PanelHead onClose={props.onClose} />
        <ErrorState title={LOAD_FAILED} detail={state.detail} onRetry={state.onRetry} />
      </aside>
    );
  }
  if (state.status === "missing") {
    return (
      <aside className="cai-detail" aria-label={PANEL_LABEL}>
        <PanelHead onClose={props.onClose} onBack={props.onBack}>
          <Id>{state.id}</Id>
        </PanelHead>
        <p className="cai-detail-empty">{NOT_IN_GRAPH}</p>
      </aside>
    );
  }
  if (state.status === "proposed") return <ProposedPanel node={state.node} values={state.values} onClose={props.onClose} />;
  return <ReadyPanel {...props} detail={state.detail} />;
}

function ProposedPanel(props: { node: NodeView; values: readonly { label: string; value: string }[]; onClose: () => void }): ReactElement {
  const { node } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [node.id]);

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    props.onClose();
  }

  return (
    <aside className="cai-detail" aria-label={PROPOSED_PANEL_LABEL} onKeyDown={onKeyDown}>
      <PanelHead onClose={props.onClose}>
        <span className="cai-detail-meta">{NO_ID_YET}</span>
        <h2 ref={heading} tabIndex={-1}>
          {node.title}
        </h2>
        <span className="cai-detail-meta">
          {node.typeLabel} · {node.domainTitle}
        </span>
        {node.change ? (
          <span className="cai-graph-marks">
            <ChangeBadge tone={node.change} />
          </span>
        ) : null}
      </PanelHead>
      <dl className="cai-detail-props">
        {props.values.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}

function PanelHead(props: { onClose: () => void; onBack?: () => void; children?: ReactNode }): ReactElement {
  return (
    <div className="cai-detail-head">
      <div className="cai-detail-title">{props.children}</div>
      {props.onBack ? (
        <button type="button" className="cai-button" onClick={props.onBack}>
          {BACK_LABEL}
        </button>
      ) : null}
      <button type="button" className="cai-detail-close" aria-label={CLOSE_LABEL} title={CLOSE_LABEL} onClick={props.onClose}>
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  );
}

function ReadyPanel(props: DetailPanelProps & { detail: NodeDetail }): ReactElement {
  const { detail } = props;
  const onReport = (text: string | null) => props.onReport?.(text);
  const { node } = detail;
  const openNote = props.openNote ?? openVaultNote;
  const [edgeId, setEdgeId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);

  // A move to another node starts on that node's detail, with the focus on its heading.
  useEffect(() => {
    setEdgeId(null);
    setPicking(false);
    if (focusNext.current) {
      focusNext.current = false;
      heading.current?.focus();
    }
  }, [node.id]);

  const openEdge = edgeId ? detail.edges.find((edge) => edge.id === edgeId) : undefined;

  function follow(id: string): void {
    props.onEdgeHover?.(null);
    focusNext.current = true;
    props.onFollow?.(id);
  }

  function back(): void {
    props.onEdgeHover?.(null);
    focusNext.current = true;
    props.onBack?.();
  }

  async function copyId(): Promise<void> {
    let copied = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(node.id);
        copied = true;
      }
    } catch {
      copied = false;
    }
    onReport(copied ? copiedReport(node.id) : copyFailedReport(node.id));
  }

  function open(note: DetailNote): void {
    setPicking(false);
    if (!note.path || !openNote(note.path)) onReport(NOTE_ONLY_IN_VS_CODE);
  }

  function onOpenNote(): void {
    const target = noteToOpen(detail.notes);
    if (target === "pick") setPicking(true);
    else if (target) open(target);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      if (openEdge) setEdgeId(null);
      else props.onClose();
    } else if (event.key === "ArrowLeft" && event.altKey && props.onBack) {
      event.preventDefault();
      back();
    }
  }

  if (openEdge) {
    return (
      <aside className="cai-detail" aria-label={EDGE_PANEL_LABEL} onKeyDown={onKeyDown}>
        <EdgeDetail
          edge={openEdge}
          node={detail}
          onFollow={follow}
          onOpenEdge={detail.edges.some((edge) => edge.id === openEdge.replaces || edge.id === openEdge.supersededBy) ? setEdgeId : undefined}
          onDone={() => setEdgeId(null)}
          onClose={props.onClose}
        />
      </aside>
    );
  }

  const note = noteToOpen(detail.notes);
  const mark = statusMark(node.status);
  const groups = groupEdges(detail.edges);

  return (
    <aside className="cai-detail" aria-label={PANEL_LABEL} onKeyDown={onKeyDown}>
      <div className="cai-detail-head">
        <div className="cai-detail-title">
          <h2 ref={heading} tabIndex={-1}>
            {node.named ? node.title : <Id>{node.id}</Id>}
          </h2>
          <span className="cai-detail-meta">
            {node.typeLabel} · {node.domainTitle}
          </span>
          {isTarget(node) || mark || node.layer === "working" ? (
            <span className="cai-graph-marks">
              {isTarget(node) ? <span className="cai-graph-badge">target</span> : null}
              {mark ? <span className="cai-graph-badge">{mark}</span> : null}
              {node.layer === "working" ? <span className="cai-graph-badge">working</span> : null}
            </span>
          ) : null}
        </div>
        <button type="button" className="cai-detail-close" aria-label={CLOSE_LABEL} title={CLOSE_LABEL} onClick={props.onClose}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>

      <div className="cai-detail-actions" role="toolbar" aria-label="Node actions">
        {props.onBack ? (
          <button type="button" className="cai-button" onClick={back} title="Back to the previous node (Alt+Left)">
            {BACK_LABEL}
          </button>
        ) : null}
        {(props.actions ?? []).map((action) => (
          <button key={action.id} type="button" className="cai-button" aria-pressed={action.pressed} title={action.title} onClick={action.run}>
            {action.label}
          </button>
        ))}
        <button type="button" className="cai-button" disabled={note === null} title={note === null ? NO_NOTE : undefined} onClick={onOpenNote}>
          {OPEN_NOTE_LABEL}
        </button>
        <button type="button" className="cai-button" onClick={() => void copyId()}>
          {COPY_ID_LABEL}
        </button>
      </div>

      {picking ? (
        <section className="cai-detail-pick" aria-label={PICK_NOTE}>
          <p>{PICK_NOTE}</p>
          <ul>
            {detail.notes
              .filter((item) => item.path)
              .map((item) => (
                <li key={item.id}>
                  <button type="button" className="cai-detail-link" onClick={() => open(item)}>
                    {item.path}
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      <p className="cai-detail-report" aria-live="polite" data-testid="panel-report">
        {props.report ?? ""}
      </p>

      {detail.summary ? <p className="cai-detail-summary">{detail.summary}</p> : null}

      <dl className="cai-detail-props">
        {node.kind === "entity" ? (
          // FEAT-070: an entity's confidence is its relevance. A note or a source has none, so no row.
          <div>
            <dt>Confidence</dt>
            <dd>{formatConfidence(node.confidence)}</dd>
          </div>
        ) : null}
        {detail.evidenceCount !== null ? (
          <div>
            <dt>Evidence</dt>
            <dd>{detail.evidenceCount === 0 ? "none recorded" : `${detail.evidenceCount} ${detail.evidenceCount === 1 ? "item" : "items"}`}</dd>
          </div>
        ) : null}
      </dl>

      {props.snippet ?? null}

      <section aria-labelledby="cai-detail-edges">
        <h3 id="cai-detail-edges">Edges and linked nodes · {detail.edges.length}</h3>
        {props.edgesNote ? (
          <p className="cai-detail-empty">{props.edgesNote}</p>
        ) : detail.edges.length === 0 ? (
          <p className="cai-detail-empty">{props.noEdgesText ?? NO_EDGES}</p>
        ) : (
          groups.map((group) => (
            <div key={`${group.direction} ${group.relation}`} className="cai-detail-group">
              <h4>
                {directionLabel(group.direction)} · {group.relation}
              </h4>
              <ul>
                {group.rows.map((edge) => (
                  <li key={edge.id} className="cai-detail-row">
                    <EdgeCard
                      edge={edge}
                      other={edge.other}
                      direction={edge.direction}
                      showConfidence
                      onActivate={() => follow(edge.other.id)}
                      onHover={(on) => props.onEdgeHover?.(on ? edge : null)}
                    />
                    <button
                      type="button"
                      className="cai-detail-link"
                      aria-label={`Details of ${edge.relation} ${edge.direction === "out" ? "to" : "from"} ${edge.other.title}`}
                      onClick={() => setEdgeId(edge.id)}
                    >
                      Details
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section aria-labelledby="cai-detail-notes">
        <h3 id="cai-detail-notes">Notes</h3>
        {detail.notes.length === 0 ? (
          <p className="cai-detail-empty">{NO_NOTE}</p>
        ) : (
          <ul className="cai-detail-files">
            {detail.notes.map((item) => (
              <li key={item.id}>
                <span className="cai-detail-path">{item.path ?? item.title}</span>
                {item.primary ? <span className="cai-graph-badge">primary</span> : null}
                {item.path ? (
                  <button type="button" className="cai-detail-link" aria-label={`Open ${item.path}`} onClick={() => open(item)}>
                    Open
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="cai-detail-sources">
        <h3 id="cai-detail-sources">Sources</h3>
        {detail.sources.length === 0 ? (
          <p className="cai-detail-empty">{NO_SOURCE}</p>
        ) : (
          <ul className="cai-detail-files">
            {detail.sources.map((source) => (
              <li key={source.id}>
                <span className="cai-detail-path">{source.locator ?? source.title}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}

/** How an edge reads, such as "Ticketing portal is part of Booking platform" (03 · Relation vocabulary). */
export function edgeReading(edge: DetailEdge, node: NodeDetail): string | null {
  if (!edge.term) return null;
  const reads = node.readings.get(edge.term);
  if (!reads) return null;
  const [from, to] = edge.direction === "out" ? [node.node, edge.other] : [edge.other, node.node];
  return `${from.title} ${reads} ${to.title}`;
}

/** A link to another edge of the node, by its ID; plain text when that edge is not in the read. */
function EdgeLink(props: { id: string; node: NodeDetail; onOpen: ((id: string) => void) | undefined }): ReactElement {
  const target = props.node.edges.find((edge) => edge.id === props.id);
  if (!target || !props.onOpen) return <span className="cai-detail-path">{props.id}</span>;
  return (
    <button type="button" className="cai-detail-link" onClick={() => props.onOpen!(props.id)} title={props.id}>
      {`${target.relation} ${target.other.title}`}
    </button>
  );
}

function EdgeDetail(props: {
  edge: DetailEdge;
  node: NodeDetail;
  onFollow: (id: string) => void;
  /** Open another edge of this node: the edge this one replaced or the edge that replaced it (FEAT-070). */
  onOpenEdge?: (id: string) => void;
  onDone: () => void;
  onClose: () => void;
}): ReactElement {
  const { edge, node } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [from, to] = edge.direction === "out" ? [node.node, edge.other] : [edge.other, node.node];
  const reading = edgeReading(edge, node);
  const mark = statusMark(edge.status);
  return (
    <>
      <div className="cai-detail-head">
        <div className="cai-detail-title">
          <span className="cai-detail-meta">Relation</span>
          <h2 ref={heading} tabIndex={-1}>
            {edge.relation}
          </h2>
          <p className="cai-detail-reading">
            {reading ? (
              <>
                {reading} <span className="cai-muted">({edge.term})</span>
              </>
            ) : ENGINE_RELATIONS.has(edge.relation) ? (
              ENGINE_RELATION
            ) : edge.term ? (
              edge.term
            ) : (
              UNMAPPED
            )}
          </p>
        </div>
        <button type="button" className="cai-detail-close" aria-label={CLOSE_LABEL} title={CLOSE_LABEL} onClick={props.onClose}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <div className="cai-detail-actions" role="toolbar" aria-label="Edge actions">
        <button type="button" className="cai-button" onClick={props.onDone}>
          {`Back to ${node.node.title}`}
        </button>
      </div>
      <section aria-label="Ends" className="cai-detail-ends">
        <span className="cai-detail-meta">From</span>
        <NodeCard node={from} size="full" label={`Open ${from.title}`} onActivate={() => props.onFollow(from.id)} />
        <span className="cai-detail-meta">To</span>
        <NodeCard node={to} size="full" label={`Open ${to.title}`} onActivate={() => props.onFollow(to.id)} />
      </section>
      <dl className="cai-detail-props">
        <div>
          <dt>State</dt>
          <dd>{edge.state}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{mark ?? edge.status ?? "not recorded"}</dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd>{formatConfidence(edge.confidence)}</dd>
        </div>
        <div>
          <dt>Valid from</dt>
          <dd>{edge.validFrom ? edge.validFrom.slice(0, 10) : "not recorded"}</dd>
        </div>
        {edge.validTo ? (
          <div>
            <dt>Valid to</dt>
            <dd>{edge.validTo.slice(0, 10)}</dd>
          </div>
        ) : null}
        {edge.replaces ? (
          <div>
            <dt>Replaces</dt>
            <dd>
              <EdgeLink id={edge.replaces} node={props.node} onOpen={props.onOpenEdge} />
            </dd>
          </div>
        ) : null}
        {edge.supersededBy ? (
          <div>
            <dt>Replaced by</dt>
            <dd>
              <EdgeLink id={edge.supersededBy} node={props.node} onOpen={props.onOpenEdge} />
            </dd>
          </div>
        ) : null}
      </dl>
      <section aria-labelledby="cai-detail-evidence">
        <h3 id="cai-detail-evidence">Evidence</h3>
        {edge.evidence === null ? (
          <p className="cai-detail-empty">{EVIDENCE_NOT_AVAILABLE}</p>
        ) : edge.evidence.length === 0 ? (
          <p className="cai-detail-empty">{NO_EVIDENCE}</p>
        ) : (
          <ul className="cai-detail-files">
            {edge.evidence.map((item) => (
              <li key={item}>
                <span className="cai-detail-path">{item}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
