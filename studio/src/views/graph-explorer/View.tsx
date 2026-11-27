// The Graph explorer shows one node neighborhood and is not a saved viewpoint.
import { useState, type ReactElement } from "react";
import { caidUnreachableContent, EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import {
  choiceLabels,
  DEFAULT_FILTERS,
  domainChoices,
  FIXTURE,
  findPath,
  LEDGER_ID,
  neighborhoodRows,
  nodeById,
  nodeLabel,
  openIncident,
  PATH_TARGET_IDS,
  PICKER_IDS,
  type Filters,
  type GraphEdge,
  type GraphSnapshot,
  type NeighborhoodRow,
} from "./fixture.ts";
import "./view.css";

export const GRAPH_TITLE = "Graph explorer";
export const NOT_VIEWPOINT = "This is not a saved viewpoint.";
export const LOADING_LABEL = "Loading the neighborhood.";
export const EMPTY_TITLE = "No edges match these filters.";
export const EMPTY_DETAIL = "Change a filter to see the neighborhood.";
export const NO_PATH = "No path within the current filters.";
export const NO_NOTE = "No note is linked.";
export const NO_SOURCE = "No source is linked.";

export interface ViewProps {
  status?: "loading" | "ready" | "error";
  detail?: string;
  onRetry?: () => void;
  snapshot?: GraphSnapshot;
}

function statusClass(status: NeighborhoodRow["status"]): string {
  if (status === "confirmed") return "cai-band-ok";
  if (status === "proposed") return "cai-band-warn";
  return "cai-muted";
}

function copyNodeId(id: string): void {
  try {
    const write = navigator.clipboard?.writeText(id);
    if (write) void write.catch(() => undefined);
  } catch {
    // The status line still reports the ID when the clipboard is closed.
  }
}

export function View({
  status = "ready",
  detail,
  onRetry,
  snapshot = FIXTURE,
}: ViewProps = {}): ReactElement {
  const [selectedId, setSelectedId] = useState(LEDGER_ID);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [pathTo, setPathTo] = useState("");
  const [message, setMessage] = useState("");

  if (status === "loading") return <LoadingState label={LOADING_LABEL} />;
  if (status === "error") {
    const unreachable = caidUnreachableContent();
    return (
      <ErrorState
        title={unreachable.title}
        detail={detail ?? unreachable.detail}
        onRetry={() => {
          onRetry?.();
        }}
      />
    );
  }

  const selected = nodeById(snapshot, selectedId) ?? snapshot.nodes[0];
  if (!selected) {
    return (
      <section className="graph-explorer cai-shell" aria-label={GRAPH_TITLE}>
        <h1>{GRAPH_TITLE}</h1>
        <EmptyState title="No node to explore" detail="The graph has no node to open." />
      </section>
    );
  }

  const pool = openIncident(snapshot, selected.id, filters);
  const rows = neighborhoodRows(snapshot, selected.id, filters);
  const notes = snapshot.notes[selected.id] ?? [];
  const sources = snapshot.sources[selected.id] ?? [];
  const hops = pathTo ? findPath(snapshot.edges, selected.id, pathTo, filters.minConfidence, filters.asOf) : [];
  const types = choiceLabels(pool.map((item) => nodeById(snapshot, item.from === selected.id ? item.to : item.from)?.typeLabel ?? ""));
  const relations = choiceLabels(pool.map((item) => item.relation));
  const domains = domainChoices(snapshot.nodes);
  const pickers = PICKER_IDS.flatMap((id) => {
    const item = nodeById(snapshot, id);
    return item ? [item] : [];
  });
  const targets = PATH_TARGET_IDS.flatMap((id) => {
    if (id === selected.id) return [];
    const item = nodeById(snapshot, id);
    return item ? [item] : [];
  });

  function patch(next: Partial<Filters>): void {
    setFilters((current) => ({ ...current, ...next }));
  }

  function selectNode(id: string): void {
    setSelectedId(id);
    setPathTo("");
    setMessage("");
  }

  function openNote(): void {
    const note = notes[0];
    if (!note) {
      setMessage("This node has no note to open.");
      return;
    }
    setMessage(`Open note ${note.path}.`);
  }

  return (
    <section className="graph-explorer cai-shell" aria-label={GRAPH_TITLE}>
      <div>
        <h1>{GRAPH_TITLE}</h1>
        <p className="cai-muted graph-lead">Neighborhood of one node.</p>
        <p className="cai-muted graph-lead">
          Filter by type, domain, layer, relation, minimum confidence, and as-of date.
        </p>
        <p className="cai-muted graph-lead">{NOT_VIEWPOINT}</p>
      </div>
      <div className="graph-chips" aria-label="Nodes">
        {pickers.map((item) => (
          <button
            key={item.id}
            type="button"
            className="cai-button"
            aria-pressed={item.id === selected.id}
            onClick={() => selectNode(item.id)}
          >
            {nodeLabel(item)}
          </button>
        ))}
      </div>
      <div className="graph-panel graph-filters">
        <fieldset>
          <legend className="cai-muted">Type</legend>
          <FilterButton pressed={filters.type === "all"} onClick={() => patch({ type: "all" })}>
            All types
          </FilterButton>
          {types.map((label) => (
            <FilterButton key={label} pressed={filters.type === label} onClick={() => patch({ type: label })}>
              {label}
            </FilterButton>
          ))}
        </fieldset>
        <fieldset>
          <legend className="cai-muted">Domain</legend>
          <FilterButton pressed={filters.domain === "all"} onClick={() => patch({ domain: "all" })}>
            All domains
          </FilterButton>
          {domains.map((item) => (
            <FilterButton key={item.id} pressed={filters.domain === item.id} onClick={() => patch({ domain: item.id })}>
              {item.label}
            </FilterButton>
          ))}
        </fieldset>
        <fieldset>
          <legend className="cai-muted">Relation</legend>
          <FilterButton pressed={filters.relation === "all"} onClick={() => patch({ relation: "all" })}>
            All relations
          </FilterButton>
          {relations.map((label) => (
            <FilterButton key={label} pressed={filters.relation === label} onClick={() => patch({ relation: label })}>
              {label}
            </FilterButton>
          ))}
        </fieldset>
        <fieldset>
          <legend className="cai-muted">Minimum confidence</legend>
          <FilterButton pressed={filters.minConfidence === 0.4} onClick={() => patch({ minConfidence: 0.4 })}>
            from 0.4
          </FilterButton>
          <FilterButton pressed={filters.minConfidence === 0.7} onClick={() => patch({ minConfidence: 0.7 })}>
            from 0.7
          </FilterButton>
        </fieldset>
        <fieldset>
          <legend className="cai-muted">Layer</legend>
          <FilterButton pressed={!filters.includeWorking} onClick={() => patch({ includeWorking: false })}>
            core
          </FilterButton>
          <FilterButton pressed={filters.includeWorking} onClick={() => patch({ includeWorking: true })}>
            core + working
          </FilterButton>
        </fieldset>
        <fieldset>
          <legend className="cai-muted">As of</legend>
          <FilterButton pressed={filters.asOf === "today"} onClick={() => patch({ asOf: "today" })}>
            today
          </FilterButton>
          <FilterButton pressed={filters.asOf === "2026-06-30"} onClick={() => patch({ asOf: "2026-06-30" })}>
            as of 2026-06-30
          </FilterButton>
        </fieldset>
      </div>
      {message ? (
        <p role="status" className="cai-muted">
          {message}
        </p>
      ) : null}
      <div className="graph-layout">
        <div className="graph-main">
          <h2 className="graph-id" aria-label="Selected node">
            {selected.id} {selected.title}
          </h2>
          <p className="cai-muted">
            {selected.typeLabel} · {selected.domainLabel}
          </p>
          <section aria-label="Neighborhood">
            <div className="graph-columns cai-muted" aria-hidden="true">
              <span>Dir</span>
              <span>Relation</span>
              <span>Node</span>
              <span>Confidence</span>
              <span>Status</span>
            </div>
            {rows.length === 0 ? (
              <EmptyState title={EMPTY_TITLE} detail={EMPTY_DETAIL} />
            ) : (
              <ul className="cai-list">
                {rows.map((row) => (
                  <li key={row.edgeId} className="cai-row edge-row">
                    <span>{row.direction}</span>
                    <span className="graph-id">{row.relation}</span>
                    <span>
                      <button type="button" className="cai-button" onClick={() => selectNode(row.otherId)}>
                        <span className="graph-id">{row.otherId}</span> {row.otherTitle}
                      </button>
                      <span className="cai-muted graph-meta">
                        {row.typeLabel} · {row.domainLabel}
                      </span>
                    </span>
                    <span className="graph-id">{row.confidenceText}</span>
                    <span className={statusClass(row.status)}>{row.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <div className="graph-side">
          <div className="graph-actions">
            <button type="button" className="cai-button" onClick={openNote}>
              Open note
            </button>
            <button
              type="button"
              className="cai-button"
              onClick={() => {
                copyNodeId(selected.id);
                setMessage(`Copied ${selected.id} to the clipboard.`);
              }}
            >
              Copy node ID
            </button>
          </div>
          <section className="graph-panel" aria-label="Notes">
            <h2>Notes</h2>
            {notes.length === 0 ? <p className="cai-muted">{NO_NOTE}</p> : null}
            {notes.map((note) => (
              <p key={note.id}>
                <span className="graph-id">{note.path}</span> <span className="cai-muted">{note.role}</span>
              </p>
            ))}
          </section>
          <section className="graph-panel" aria-label="Sources">
            <h2>Sources (HAS_SOURCE)</h2>
            {sources.length === 0 ? <p className="cai-muted">{NO_SOURCE}</p> : null}
            {sources.map((source) => (
              <p key={source.id}>
                <span className="graph-id">{source.locator}</span> <span className="cai-muted">{source.direction}</span>
              </p>
            ))}
          </section>
          <section className="graph-panel" aria-label="Path">
            <h2>Show path to</h2>
            <div className="graph-chips">
              {targets.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="cai-button"
                  aria-pressed={pathTo === item.id}
                  onClick={() => setPathTo(item.id)}
                >
                  {nodeLabel(item)}
                </button>
              ))}
            </div>
            {hops.map((hop) => (
              <p key={hop.id} className="graph-id">
                {hopText(hop)}
              </p>
            ))}
            {pathTo && hops.length === 0 ? <p>{NO_PATH}</p> : null}
          </section>
        </div>
      </div>
    </section>
  );
}

function hopText(hop: GraphEdge): string {
  return `${hop.from} ${hop.relation} ${hop.to}`;
}

function FilterButton(props: { pressed: boolean; onClick: () => void; children: string }): ReactElement {
  return (
    <button type="button" className="cai-button" aria-pressed={props.pressed} onClick={props.onClick}>
      {props.children}
    </button>
  );
}
