// The Graph explorer shows one node neighborhood and is not a saved viewpoint.
import { useState, type ReactElement } from "react";
import { openVaultNote } from "../../caid/browser.ts";
import { Card, Id, Notice, Page, Pill, SampleNotice, Segmented, Toolbar } from "../../ui/kit/index.tsx";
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
  snapshot: given,
}: ViewProps = {}): ReactElement {
  const snapshot = given ?? FIXTURE;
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
        <Page title={GRAPH_TITLE}>
          <EmptyState title="No node to explore" detail="The graph has no node to open." />
        </Page>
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
    openVaultNote(note.path);
  }

  return (
    <section className="graph-explorer cai-shell" aria-label={GRAPH_TITLE}>
      <Page
        title={GRAPH_TITLE}
        lede="Neighborhood of one node. Filter by type, domain, layer, relation, minimum confidence, and as-of date."
      >
        <p className="cai-muted">{NOT_VIEWPOINT}</p>
        {given === undefined ? <SampleNotice /> : null}
        <Segmented
          label="Nodes"
          value={selected.id}
          options={pickers.map((item) => ({ id: item.id, label: nodeLabel(item) }))}
          onChange={selectNode}
        />
        <Card>
          <div className="graph-filters">
            <Segmented
              label="Type"
              value={filters.type}
              options={[{ id: "all", label: "All types" }, ...types.map((label) => ({ id: label, label }))]}
              onChange={(id) => patch({ type: id })}
            />
            <Segmented
              label="Domain"
              value={filters.domain}
              options={[{ id: "all", label: "All domains" }, ...domains.map((item) => ({ id: item.id, label: item.label }))]}
              onChange={(id) => patch({ domain: id })}
            />
            <Segmented
              label="Relation"
              value={filters.relation}
              options={[{ id: "all", label: "All relations" }, ...relations.map((label) => ({ id: label, label }))]}
              onChange={(id) => patch({ relation: id })}
            />
            <Segmented
              label="Minimum confidence"
              value={String(filters.minConfidence)}
              options={[
                { id: "0.4", label: "from 0.4" },
                { id: "0.7", label: "from 0.7" },
              ]}
              onChange={(id) => patch({ minConfidence: Number(id) })}
            />
            <Segmented
              label="Layer"
              value={filters.includeWorking ? "working" : "core"}
              options={[
                { id: "core", label: "core" },
                { id: "working", label: "core + working" },
              ]}
              onChange={(id) => patch({ includeWorking: id === "working" })}
            />
            <Segmented
              label="As of"
              value={filters.asOf}
              options={[
                { id: "today", label: "today" },
                { id: "2026-06-30", label: "as of 2026-06-30" },
              ]}
              onChange={(id) => patch({ asOf: id })}
            />
          </div>
        </Card>
        {message ? <Notice tone="info">{message}</Notice> : null}
        <div className="graph-layout">
          <div className="graph-main">
            <h2 aria-label="Selected node">
              <Id>{selected.id}</Id> {selected.title}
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
                      <Id>{row.relation}</Id>
                      <span>
                        <button type="button" className="cai-button" onClick={() => selectNode(row.otherId)}>
                          <Id>{row.otherId}</Id> {row.otherTitle}
                        </button>
                        <span className="cai-muted graph-meta">
                          {row.typeLabel} · {row.domainLabel}
                        </span>
                      </span>
                      <Id>{row.confidenceText}</Id>
                      <Pill tone={row.status === "confirmed" ? "ok" : row.status === "proposed" ? "warn" : "neutral"}>
                        {row.status}
                      </Pill>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          <div className="graph-side">
            <Toolbar>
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
            </Toolbar>
            <section aria-label="Notes">
              <Card>
                <h2>Notes</h2>
                {notes.length === 0 ? <p className="cai-muted">{NO_NOTE}</p> : null}
                {notes.map((note) => (
                  <p key={note.id}>
                    <Id>{note.path}</Id> <span className="cai-muted">{note.role}</span>
                  </p>
                ))}
              </Card>
            </section>
            <section aria-label="Sources">
              <Card>
                <h2>Sources (HAS_SOURCE)</h2>
                {sources.length === 0 ? <p className="cai-muted">{NO_SOURCE}</p> : null}
                {sources.map((source) => (
                  <p key={source.id}>
                    <Id>{source.locator}</Id> <span className="cai-muted">{source.direction}</span>
                  </p>
                ))}
              </Card>
            </section>
            <section aria-label="Path">
              <Card>
                <h2>Show path to</h2>
                <Segmented
                  label="Path target"
                  value={pathTo}
                  options={targets.map((item) => ({ id: item.id, label: nodeLabel(item) }))}
                  onChange={setPathTo}
                />
                {hops.map((hop) => (
                  <p key={hop.id}>
                    <Id>{hopText(hop)}</Id>
                  </p>
                ))}
                {pathTo && hops.length === 0 ? <p>{NO_PATH}</p> : null}
              </Card>
            </section>
          </div>
        </div>
      </Page>
    </section>
  );
}

function hopText(hop: GraphEdge): string {
  return `${hop.from} ${hop.relation} ${hop.to}`;
}

