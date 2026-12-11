import { useMemo, useState, type KeyboardEvent, type ReactElement } from "react";
import { Id } from "../../../ui/kit/index.tsx";
import { nodeIndex } from "../graph.ts";
import type { ExplorerSlotProps } from "../slots.ts";
import { IMPACT_PENDING } from "./impact.ts";
import { matchNodes, PICK_PROMPT, requestPath } from "./path.ts";
import { IMPACT_KIND, PATH_KIND } from "./state.ts";
import "./analysis.css";

export const BANNER_LABEL = "Path and impact";
export const CLEAR_LABEL = "Clear";
export const CANCEL_LABEL = "Cancel";
export const FIND_LABEL = "Find the second node";

/** What the banner says about result nodes the view does not show (AC-056.7). */
export function hiddenNote(hidden: number, unloaded: number): string | null {
  const parts: string[] = [];
  if (hidden > 0) parts.push(`${hidden} ${hidden === 1 ? "is" : "are"} hidden by the filters or the local view`);
  if (unloaded > 0) parts.push(`${unloaded} ${unloaded === 1 ? "is" : "are"} not in the loaded graph`);
  return parts.length === 0 ? null : `Of these nodes, ${parts.join(", and ")}.`;
}

/**
 * Banner over the graph (FEAT-056): the path prompt with search, impact while it loads, an answer
 * with nothing to highlight, or the path or impact result with its rows, and one Clear for all.
 */
export function AnalysisBanner(props: ExplorerSlotProps): ReactElement | null {
  const { graph, visible, state, dispatch } = props;
  const { analysis, highlight } = state;
  const byId = useMemo(() => nodeIndex(graph), [graph]);
  const shown = useMemo(() => new Set(visible.nodes.map((node) => node.id)), [visible]);
  const [query, setQuery] = useState("");
  const title = (id: string) => byId.get(id)?.title ?? id;
  const clear = () => {
    setQuery("");
    dispatch({ type: "highlight/clear" });
  };

  if (analysis.picking !== null) {
    const from = analysis.picking;
    const matches = matchNodes(graph, query, from);
    const pick = (to: string) => {
      setQuery("");
      requestPath(props, from, to);
    };
    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dispatch({ type: "analysis/cancel" });
      } else if (event.key === "Enter" && matches[0]) {
        event.preventDefault();
        pick(matches[0].id);
      }
    };
    return (
      <section className="graph-banner" aria-label={BANNER_LABEL}>
        <div className="graph-banner-head">
          <p className="graph-banner-title" role="status">
            {PICK_PROMPT(title(from))}
          </p>
          <button type="button" className="cai-button" onClick={() => dispatch({ type: "analysis/cancel" })}>
            {CANCEL_LABEL}
          </button>
        </div>
        <input
          className="graph-banner-search"
          type="search"
          aria-label={FIND_LABEL}
          placeholder="Title or ID"
          value={query}
          autoFocus
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={onKeyDown}
        />
        {matches.length > 0 ? (
          <ul className="graph-banner-matches" aria-label="Matching nodes">
            {matches.map((node) => (
              <li key={node.id}>
                <button type="button" className="graph-banner-match" onClick={() => pick(node.id)}>
                  <span>{node.title}</span> <Id>{node.id}</Id>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    );
  }

  if (analysis.pending !== null || analysis.message !== null) {
    const text = analysis.pending ? IMPACT_PENDING(title(analysis.pending.from)) : analysis.message!.text;
    return (
      <section className="graph-banner" aria-label={BANNER_LABEL}>
        <div className="graph-banner-head">
          <p className="graph-banner-title" role="status">
            {text}
          </p>
          <button type="button" className="cai-button" onClick={clear}>
            {analysis.pending ? CANCEL_LABEL : CLEAR_LABEL}
          </button>
        </div>
      </section>
    );
  }

  if (highlight === null || (highlight.kind !== PATH_KIND && highlight.kind !== IMPACT_KIND)) return null;
  // A path counts both its ends; impact counts the affected nodes, not the node asked about.
  const results = highlight.kind === PATH_KIND ? highlight.nodes : highlight.nodes.filter((id) => id !== highlight.anchor);
  const unloaded = results.filter((id) => !byId.has(id)).length;
  const hidden = results.filter((id) => byId.has(id) && !shown.has(id)).length;
  const note = hiddenNote(hidden, unloaded);
  const List = highlight.kind === PATH_KIND ? "ol" : "ul";
  return (
    <section className="graph-banner" aria-label={BANNER_LABEL}>
      <div className="graph-banner-head">
        <p className="graph-banner-title" role="status">
          {highlight.label}
        </p>
        <button type="button" className="cai-button" onClick={clear}>
          {CLEAR_LABEL}
        </button>
      </div>
      {note ? <p className="graph-banner-note">{note}</p> : null}
      {highlight.rows && highlight.rows.length > 0 ? (
        <List className="graph-banner-rows">
          {highlight.rows.map((row) => (
            <li key={row.id}>{row.text}</li>
          ))}
        </List>
      ) : null}
    </section>
  );
}
