import { useEffect, useMemo, useRef, type KeyboardEvent, type ReactElement } from "react";
import { openVaultNote } from "../../../caid/browser.ts";
import { Id } from "../../../ui/kit/index.tsx";
import type { ExplorerNode } from "../graph.ts";
import type { HighlightState } from "../highlight/state.ts";
import type { ExplorerSlotProps } from "../slots.ts";
import { directionLabel, formatConfidence, nodeDetails, type EdgeGroup, type EdgeRow } from "./details.ts";
import { CHART_COLOR_VARS, domainColor } from "../canvas/appearance.ts";
import { PANEL_ENTRIES, type PanelEntry } from "./entries.ts";
import { previousNode } from "./state.ts";
import "./panel.css";

export const PANEL_LABEL = "Node details";
export const CLOSE_LABEL = "Close details";
export const BACK_LABEL = "Back";
export const OPEN_NOTE_LABEL = "Open note";
export const COPY_ID_LABEL = "Copy ID";
export const NO_NOTE = "No note linked to this node.";
export const NO_SOURCE = "No source linked to this node.";
export const NO_EDGES = "No edges match these filters. This node is an orphan in this view.";
export const HIDDEN_NODE = "The filters hide this node, so its edges do not show.";
export const NOTE_ONLY_IN_VS_CODE = "The note opens only in VS Code.";
/** The highlight kind the panel sets while an edge is hovered or focused. */
export const EDGE_HIGHLIGHT = "edge";

const DOT_PALETTE = CHART_COLOR_VARS.map(([name, fallback]) => `var(${name}, ${fallback})`);

function dotStyle(index: number): { background: string } {
  return { background: index < 0 ? "var(--vscode-descriptionForeground)" : domainColor(index, DOT_PALETTE) };
}

export function copiedReport(id: string): string {
  return `Copied ${id}.`;
}

export function copyFailedReport(id: string): string {
  return `The clipboard is not available here. The ID is ${id}.`;
}

export interface DetailPanelProps extends ExplorerSlotProps {
  /** Entry points from other features. Defaults to the registered ones. */
  entries?: readonly PanelEntry[];
}

/**
 * Right side panel slot (FEAT-053): what the selected node is, what it connects to and where its
 * detail lives. It is also the keyboard and screen reader path through the graph: every edge is a
 * button that moves the selection, and Back returns.
 */
export function DetailPanel(props: DetailPanelProps): ReactElement | null {
  const { graph, visible, state, dispatch } = props;
  const entries = props.entries ?? PANEL_ENTRIES;
  const selectedId = state.selection.selectedId;
  const details = useMemo(
    () => (selectedId ? nodeDetails(graph, visible, selectedId) : null),
    [graph, visible, selectedId],
  );
  const shown = useMemo(() => new Set(visible.nodes.map((node) => node.id)), [visible]);

  const heading = useRef<HTMLHeadingElement>(null);
  const lastSelected = useRef(selectedId);
  const goingBack = useRef(false);
  const focusAfterMove = useRef(false);
  // The highlight to put back when the pointer or focus leaves an edge; undefined when no edge holds it.
  const saved = useRef<HighlightState | undefined>(undefined);

  // Every move away from a node, from the panel, the canvas or search, can be undone with Back (AC-053.4).
  useEffect(() => {
    const from = lastSelected.current;
    lastSelected.current = selectedId;
    if (goingBack.current) {
      goingBack.current = false;
    } else if (from && selectedId && from !== selectedId) {
      dispatch({ type: "panel/visit", from });
    }
    if (focusAfterMove.current) {
      focusAfterMove.current = false;
      heading.current?.focus();
    }
  }, [selectedId, dispatch]);

  if (!details) return null;
  const { node } = details;
  const back = previousNode(state.panel);

  function restoreHighlight(): void {
    const before = saved.current;
    if (before === undefined) return;
    saved.current = undefined;
    dispatch(before ? { type: "highlight/set", highlight: before } : { type: "highlight/clear" });
  }

  function showEdge(row: EdgeRow): void {
    if (saved.current === undefined) {
      saved.current = state.highlight?.kind === EDGE_HIGHLIGHT ? null : state.highlight;
    }
    dispatch({
      type: "highlight/set",
      highlight: {
        kind: EDGE_HIGHLIGHT,
        label: `${row.edge.relation} · ${row.other.title}`,
        nodes: [node.id, row.other.id],
        edges: [row.edge.id],
      },
    });
  }

  function follow(row: EdgeRow): void {
    restoreHighlight();
    focusAfterMove.current = true;
    dispatch({ type: "selection/select", id: row.other.id });
  }

  function goBack(): void {
    if (!back) return;
    restoreHighlight();
    dispatch({ type: "panel/back" });
    if (back === node.id) return;
    goingBack.current = true;
    focusAfterMove.current = true;
    dispatch({ type: "selection/select", id: back });
  }

  function close(): void {
    restoreHighlight();
    dispatch({ type: "selection/clear" });
  }

  async function copyId(id: string): Promise<void> {
    let copied = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(id);
        copied = true;
      }
    } catch {
      copied = false;
    }
    dispatch({ type: "panel/report", text: copied ? copiedReport(id) : copyFailedReport(id) });
  }

  function openNote(note: ExplorerNode): void {
    if (!note.path || !openVaultNote(note.path)) dispatch({ type: "panel/report", text: NOTE_ONLY_IN_VS_CODE });
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowLeft" && event.altKey && back) {
      event.preventDefault();
      goBack();
    }
  }

  const firstNote = details.notes[0];
  const domainIndex = graph.domains.findIndex((domain) => domain.id === node.domain);
  const shownEntries = entries.filter((entry) => entry.available?.(props, node) ?? true);

  return (
    <aside className="graph-panel" aria-label={PANEL_LABEL} onKeyDown={onKeyDown}>
      <div className="graph-panel-head">
        <div className="graph-panel-title">
          <Id>{node.id}</Id>
          <h2 ref={heading} tabIndex={-1}>
            {node.title}
          </h2>
          <span className="graph-panel-meta">
            <span className="graph-panel-dot" style={dotStyle(domainIndex)} aria-hidden="true" />
            {node.type} · {details.properties[1]?.value}
          </span>
        </div>
        <button type="button" className="graph-panel-close" aria-label={CLOSE_LABEL} title={CLOSE_LABEL} onClick={close}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>

      <div className="graph-panel-actions" role="toolbar" aria-label="Node actions">
        {back ? (
          <button type="button" className="cai-button" onClick={goBack} title="Back to the previous node (Alt+Left)">
            {BACK_LABEL}
          </button>
        ) : null}
        {shownEntries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className="cai-button"
            aria-pressed={entry.pressed ? entry.pressed(props, node) : undefined}
            onClick={() => entry.run(props, node)}
          >
            {entry.label}
          </button>
        ))}
        <button
          type="button"
          className="cai-button"
          disabled={!firstNote}
          title={firstNote ? firstNote.path : NO_NOTE}
          onClick={() => firstNote && openNote(firstNote)}
        >
          {OPEN_NOTE_LABEL}
        </button>
        <button type="button" className="cai-button" onClick={() => void copyId(node.id)}>
          {COPY_ID_LABEL}
        </button>
      </div>

      <p className="graph-panel-report" aria-live="polite" data-testid="panel-report">
        {state.panel.report ?? ""}
      </p>

      <dl className="graph-panel-props">
        {details.properties.map((property) => (
          <div key={property.label}>
            <dt>{property.label}</dt>
            <dd>{property.value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="graph-panel-edges">
        <h3 id="graph-panel-edges">Edges and linked nodes · {details.edgeCount}</h3>
        {!shown.has(node.id) ? (
          <p className="graph-panel-empty">{HIDDEN_NODE}</p>
        ) : details.edgeCount === 0 ? (
          <p className="graph-panel-empty">{NO_EDGES}</p>
        ) : (
          details.groups.map((group) => (
            <EdgeGroupList
              key={`${group.direction} ${group.relation}`}
              group={group}
              domainOf={(other) => graph.domains.findIndex((domain) => domain.id === other.domain)}
              onFollow={follow}
              onShow={showEdge}
              onHide={restoreHighlight}
            />
          ))
        )}
      </section>

      <section aria-labelledby="graph-panel-notes">
        <h3 id="graph-panel-notes">Notes</h3>
        {details.notes.length === 0 ? (
          <p className="graph-panel-empty">{NO_NOTE}</p>
        ) : (
          <ul className="graph-panel-files">
            {details.notes.map((note) => (
              <li key={note.id}>
                <span className="graph-panel-path">{note.path ?? note.title}</span>
                <button
                  type="button"
                  className="graph-panel-link"
                  aria-label={`Open ${note.path ?? note.title}`}
                  onClick={() => openNote(note)}
                >
                  Open
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="graph-panel-sources">
        <h3 id="graph-panel-sources">Sources</h3>
        {details.sources.length === 0 ? (
          <p className="graph-panel-empty">{NO_SOURCE}</p>
        ) : (
          <ul className="graph-panel-files">
            {details.sources.map((source) => (
              <li key={source.id}>
                <span className="graph-panel-path">{source.path ?? source.title}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}

function edgeBadge(row: EdgeRow): string {
  const { edge } = row;
  if (edge.layer === "working") return "working";
  const parts = [edge.state === "target" ? "target" : null, edge.status === "proposed" ? "proposed" : null];
  return [...parts.filter(Boolean), formatConfidence(edge.confidence)].join(" ");
}

function EdgeGroupList(props: {
  group: EdgeGroup;
  domainOf: (node: ExplorerNode) => number;
  onFollow: (row: EdgeRow) => void;
  onShow: (row: EdgeRow) => void;
  onHide: () => void;
}): ReactElement {
  const { group } = props;
  const label = `${directionLabel(group.direction)} · ${group.relation}`;
  const toward = group.direction === "out" ? "to" : "from";
  return (
    <div className="graph-panel-group">
      <h4>{label}</h4>
      <ul>
        {group.rows.map((row) => (
          <li key={row.edge.id}>
            <button
              type="button"
              className="graph-panel-edge"
              data-edge={row.edge.id}
              aria-label={`${group.relation} ${toward} ${row.other.title}, ${row.other.id}, ${row.other.type}, confidence ${formatConfidence(row.edge.confidence)}`}
              onClick={() => props.onFollow(row)}
              onMouseEnter={() => props.onShow(row)}
              onMouseLeave={props.onHide}
              onFocus={() => props.onShow(row)}
              onBlur={props.onHide}
            >
              <span className="graph-panel-dot" style={dotStyle(props.domainOf(row.other))} aria-hidden="true" />
              <span className="graph-panel-edge-text">
                <span className="graph-panel-edge-title">{row.other.title}</span>
                <span className="graph-panel-edge-sub">
                  {row.other.id} · {row.other.type}
                </span>
              </span>
              <span className={`graph-panel-badge${row.edge.confidence < 0.7 ? " graph-panel-badge-low" : ""}`}>
                {edgeBadge(row)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
