import { useId, useMemo, useState, type KeyboardEvent, type ReactElement } from "react";
import { Id } from "../../../ui/kit/index.tsx";
import { CHART_COLOR_VARS, domainColor } from "../canvas/appearance.ts";
import type { ExplorerNode } from "../graph.ts";
import type { ExplorerDispatch } from "../state.ts";
import type { ExplorerSlotProps } from "../slots.ts";
import "./filters.css";
import { filtersTouched, UNMAPPED_TERM, type ShowSwitch } from "./state.ts";
import { domainOptions, searchNodes, termOptions, typeOptions } from "./step.ts";

export const FILTERS_TITLE = "Filters";
export const SEARCH_LABEL = "Find a node";
export const SEARCH_PLACEHOLDER = "Find a node by title or ID";
export const NO_HITS = "No node matches.";
export const RESET_LABEL = "Reset filters";
export const FILTERED_EMPTY_TITLE = "No nodes match these filters.";

const SHOW_SWITCHES: readonly { id: ShowSwitch; label: string }[] = [
  { id: "target", label: "Target state" },
  { id: "working", label: "Working layer" },
  { id: "notes", label: "Notes" },
  { id: "sources", label: "Sources" },
  { id: "orphans", label: "Orphans" },
];

/** The canvas's domain colors, as CSS: the theme's chart colors with the canvas's fallbacks. */
const DOMAIN_PALETTE = CHART_COLOR_VARS.map(([name, fallback]) => `var(${name}, ${fallback})`);

/** Select a node from search: loosen the filters that hide it, then select it (AC-052.5). */
export function pickNode(dispatch: ExplorerDispatch, node: ExplorerNode): void {
  dispatch({ type: "filters/reveal", node });
  dispatch({ type: "selection/select", id: node.id });
}

/** Floating left panel slot: filters and search (FEAT-052). */
export function FiltersPanel(props: ExplorerSlotProps): ReactElement {
  const { graph, state, dispatch } = props;
  const filters = state.filters;
  const [open, setOpen] = useState(true);
  const [typesOpen, setTypesOpen] = useState(false);
  const bodyId = useId();

  const domains = useMemo(() => domainOptions(graph), [graph]);
  const types = useMemo(() => typeOptions(graph, filters), [graph, filters]);
  const terms = useMemo(() => termOptions(graph), [graph]);

  return (
    <section className="graph-filters" aria-label={FILTERS_TITLE}>
      <button
        type="button"
        className="graph-filters-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{FILTERS_TITLE}</span>
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open ? (
        <div className="graph-filters-body" id={bodyId}>
          <NodeSearch {...props} />

          <div role="group" aria-label="Domains">
            <p className="graph-filters-label">Domains</p>
            {domains.map((domain, index) => {
              const on = !filters.hiddenDomains.includes(domain.id);
              const color = domainColor(index, DOMAIN_PALETTE);
              return (
                <button
                  key={domain.id}
                  type="button"
                  className="graph-filters-row"
                  aria-pressed={on}
                  onClick={() => dispatch({ type: "filters/toggle-domain", id: domain.id })}
                >
                  <span
                    className="graph-filters-dot"
                    aria-hidden="true"
                    style={{ borderColor: color, background: on ? color : "transparent" }}
                  />
                  <span className="graph-filters-grow">{domain.label}</span>
                  <span className="graph-filters-count">{domain.count}</span>
                </button>
              );
            })}
          </div>

          <div>
            <button
              type="button"
              className="graph-filters-label graph-filters-label-button"
              aria-expanded={typesOpen}
              onClick={() => setTypesOpen((value) => !value)}
            >
              <span>Types</span>
              <span>
                {filters.hiddenTypes.length > 0 ? `${filters.hiddenTypes.length} hidden` : "all"} {typesOpen ? "−" : "+"}
              </span>
            </button>
            {typesOpen ? (
              <Chips
                label="Types"
                options={types.map((type) => ({ id: type, label: type, on: !filters.hiddenTypes.includes(type) }))}
                onToggle={(id) => dispatch({ type: "filters/toggle-type", id })}
              />
            ) : null}
          </div>

          <div>
            <p className="graph-filters-label">Show</p>
            <Chips
              label="Show"
              options={SHOW_SWITCHES.map((item) => ({ ...item, on: filters.show[item.id] }))}
              onToggle={(id) => dispatch({ type: "filters/toggle-show", id: id as ShowSwitch })}
            />
          </div>

          {terms.length > 0 ? (
            <div>
              <p className="graph-filters-label">Relation term</p>
              <Chips
                label="Relation term"
                options={terms.map((term) => ({
                  id: term,
                  label: term === UNMAPPED_TERM ? "unmapped" : term,
                  on: !filters.hiddenTerms.includes(term),
                }))}
                onToggle={(id) => dispatch({ type: "filters/toggle-term", id })}
              />
            </div>
          ) : null}

          <label className="graph-filters-field">
            <span>Minimum confidence {filters.minConfidence.toFixed(2)}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={filters.minConfidence}
              onChange={(event) =>
                dispatch({ type: "filters/set-min-confidence", value: Number(event.currentTarget.value) })
              }
            />
          </label>

          <div className="graph-filters-field" role="group" aria-label="As of">
            <span>As of</span>
            <div className="graph-filters-asof">
              <button
                type="button"
                className={filters.asOf === null ? "cai-button-primary" : "cai-button"}
                aria-pressed={filters.asOf === null}
                onClick={() => dispatch({ type: "filters/set-as-of", date: null })}
              >
                Today
              </button>
              <input
                type="date"
                aria-label="As-of date"
                value={filters.asOf ?? ""}
                onChange={(event) => dispatch({ type: "filters/set-as-of", date: event.currentTarget.value || null })}
              />
            </div>
            <AsOfStatus read={props.asOfRead} />
          </div>

          <button
            type="button"
            className="cai-button"
            disabled={!filtersTouched(filters)}
            onClick={() => dispatch({ type: "filters/reset" })}
          >
            {RESET_LABEL}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function AsOfStatus(props: { read: ExplorerSlotProps["asOfRead"] }): ReactElement | null {
  const read = props.read;
  if (!read || read.status === "idle" || read.status === "ready") return null;
  return (
    <p className={read.status === "error" ? "graph-filters-asof-error" : "graph-filters-asof-note"} role="status">
      {read.status === "loading" ? asOfLoadingText(read.date) : asOfErrorText(read.date, read.detail)}
    </p>
  );
}

export function asOfLoadingText(date: string): string {
  return `Reading the graph as of ${date}.`;
}

export function asOfErrorText(date: string, detail: string): string {
  return `The graph as of ${date} could not be read, so this shows today's edges that had started by then. ${detail}`.trim();
}

function Chips(props: {
  label: string;
  options: readonly { id: string; label: string; on: boolean }[];
  onToggle: (id: string) => void;
}): ReactElement {
  return (
    <div className="graph-filters-chips" role="group" aria-label={props.label}>
      {props.options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="graph-filters-chip"
          aria-pressed={option.on}
          onClick={() => props.onToggle(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Search by title or ID over everything loaded, hidden nodes included (AC-052.5). */
function NodeSearch(props: ExplorerSlotProps): ReactElement {
  const { graph, visible, dispatch } = props;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const hits = useMemo(() => searchNodes(graph, query), [graph, query]);
  const shown = useMemo(() => new Set(visible.nodes.map((node) => node.id)), [visible]);

  function pick(node: ExplorerNode): void {
    pickNode(dispatch, node);
    setQuery("");
    setActive(0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "ArrowDown" && hits.length > 0) {
      event.preventDefault();
      setActive((index) => (index + 1) % hits.length);
    } else if (event.key === "ArrowUp" && hits.length > 0) {
      event.preventDefault();
      setActive((index) => (index - 1 + hits.length) % hits.length);
    } else if (event.key === "Enter") {
      const hit = hits[active] ?? hits[0];
      if (hit) {
        event.preventDefault();
        pick(hit);
      }
    } else if (event.key === "Escape" && query) {
      event.preventDefault();
      event.stopPropagation();
      setQuery("");
    }
  }

  const open = query.trim().length > 0;
  const optionId = (index: number) => `${listId}-${index}`;
  return (
    <div className="graph-search">
      <input
        type="search"
        role="combobox"
        aria-label={SEARCH_LABEL}
        aria-expanded={open && hits.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? optionId(active) : undefined}
        placeholder={SEARCH_PLACEHOLDER}
        value={query}
        onChange={(event) => {
          setQuery(event.currentTarget.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {open ? (
        hits.length > 0 ? (
          <ul className="graph-search-hits" id={listId} role="listbox" aria-label="Matching nodes">
            {hits.map((node, index) => (
              <li
                key={node.id}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                className="graph-search-hit"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(node)}
              >
                <span className="graph-search-hit-title">
                  <span className="graph-filters-grow">{node.title}</span>
                  {shown.has(node.id) ? null : <span className="graph-filters-count">hidden</span>}
                </span>
                <span className="graph-search-hit-meta">
                  <Id>{node.id}</Id> {node.type}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="graph-search-none" role="status">
            {NO_HITS}
          </p>
        )
      ) : null}
    </div>
  );
}

/** Shown over the stage when the filters hide every node (AC-052.6). */
export function FilteredEmpty(props: Pick<ExplorerSlotProps, "dispatch">): ReactElement {
  return (
    <div className="graph-filtered-empty" role="status">
      <p>{FILTERED_EMPTY_TITLE}</p>
      <button type="button" className="cai-button" onClick={() => props.dispatch({ type: "filters/reset" })}>
        {RESET_LABEL}
      </button>
    </div>
  );
}
