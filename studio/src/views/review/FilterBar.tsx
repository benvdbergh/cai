// Review queue filters (FEAT-069): search, removable filter chips and a + Filter menu with kind,
// a confidence range, domain, node and proposer.
import { useState } from "react";
import type { ReviewItem } from "./fixture.ts";
import { facets, histogram, KIND_LABELS, type FacetOption, type QueueFilter } from "./queue.ts";

type Facet = "kinds" | "confidence" | "domains" | "nodes" | "by";

const FACETS: { id: Facet; label: string }[] = [
  { id: "kinds", label: "Kind of change" },
  { id: "confidence", label: "Confidence" },
  { id: "domains", label: "Domain" },
  { id: "nodes", label: "Node" },
  { id: "by", label: "Proposed by" },
];

export interface FilterBarProps {
  items: ReviewItem[];
  filter: QueueFilter;
  onChange: (next: QueueFilter) => void;
}

type ListKey = "kinds" | "domains" | "nodes" | "by";

export function FilterBar({ items, filter, onChange }: FilterBarProps) {
  const [open, setOpen] = useState(false);
  const [facet, setFacet] = useState<Facet>("kinds");
  const [nodeText, setNodeText] = useState("");
  const options = facets(items);
  const nodeTitle = new Map(options.nodes.map((o) => [o.value, o.label]));
  const toggle = (key: ListKey, value: string) => {
    const list = filter[key] as string[];
    onChange({ ...filter, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
  };
  const chips: { label: string; remove: () => void }[] = [
    ...filter.kinds.map((v) => ({ label: `Kind: ${KIND_LABELS[v]}`, remove: () => toggle("kinds", v) })),
    ...(filter.min > 0 || filter.max < 1 ? [{ label: `Confidence ${filter.min.toFixed(2)}–${filter.max.toFixed(2)}`, remove: () => onChange({ ...filter, min: 0, max: 1, unrated: false }) }] : []),
    ...((filter.min > 0 || filter.max < 1) && filter.unrated ? [{ label: "Unrated", remove: () => onChange({ ...filter, unrated: false }) }] : []),
    ...filter.domains.map((v) => ({ label: `Domain: ${v}`, remove: () => toggle("domains", v) })),
    ...filter.nodes.map((v) => ({ label: `Node: ${nodeTitle.get(v) ?? v}`, remove: () => toggle("nodes", v) })),
    ...filter.by.map((v) => ({ label: `By: ${v}`, remove: () => toggle("by", v) })),
  ];
  const countOf = (id: Facet) => (id === "confidence" ? (filter.min > 0 || filter.max < 1 ? 1 : 0) : (filter[id] as string[]).length);
  const list = (key: ListKey, opts: FacetOption[]) =>
    opts.map((o) => {
      const on = (filter[key] as string[]).includes(o.value);
      return (
        <button key={o.value} type="button" role="menuitemcheckbox" aria-checked={on} className="rq-filter-opt" onClick={() => toggle(key, o.value)}>
          <span className="rq-filter-check" aria-hidden="true">
            {on ? "✓" : ""}
          </span>
          <span className="rq-filter-label">{o.label}</span>
          <span className="rq-muted">{o.count}</span>
        </button>
      );
    });
  const bins = histogram(items);
  const top = Math.max(1, ...bins);
  const unratedCount = items.filter((item) => item.confidence === null).length;
  const setRange = (key: "min" | "max", raw: string) => {
    const v = Math.round(Number(raw)) / 100;
    const next = { ...filter, [key]: v };
    if (next.min > next.max) next[key === "min" ? "max" : "min"] = v;
    onChange(next);
  };
  return (
    <div className="rq-filters">
      <div className="rq-filter-bar">
        {chips.map((chip) => (
          <span key={chip.label} className="rq-filter-chip">
            {chip.label}
            <button type="button" aria-label={`Remove filter ${chip.label}`} onClick={chip.remove}>
              ×
            </button>
          </span>
        ))}
        <input
          className="rq-filter-text"
          aria-label="Search the queue"
          placeholder="Search titles, nodes and sources"
          value={filter.text}
          onChange={(event) => onChange({ ...filter, text: event.target.value })}
        />
        <button type="button" className="cai-button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)}>
          + Filter
        </button>
      </div>
      {open ? (
        <div className="rq-filter-menu" role="menu" aria-label="Filters">
          <div className="rq-filter-facets" role="tablist" aria-label="Filter on">
            {FACETS.map((f) => (
              <button key={f.id} type="button" role="tab" aria-selected={facet === f.id} className="rq-filter-facet" onClick={() => setFacet(f.id)}>
                <span>{f.label}</span>
                {countOf(f.id) > 0 ? <span className="rq-filter-n">{countOf(f.id)}</span> : null}
              </button>
            ))}
          </div>
          <div className="rq-filter-options">
            {facet === "confidence" ? (
              <div className="rq-filter-range">
                <p className="rq-conf-head">
                  <span>Open changes by confidence</span>
                  <span className="rq-mono">
                    {filter.min.toFixed(2)} – {filter.max.toFixed(2)}
                  </span>
                </p>
                <div className="rq-hist" aria-hidden="true">
                  {bins.map((n, i) => (
                    <span key={i} className={(i + 1) / 10 > filter.min + 1e-9 && i / 10 < filter.max - 1e-9 ? "is-in" : undefined} style={{ height: `${Math.max(4, Math.round((n / top) * 100))}%` }} />
                  ))}
                </div>
                <label>
                  From
                  <input type="range" min={0} max={100} step={1} value={Math.round(filter.min * 100)} aria-label="Lowest confidence" onChange={(e) => setRange("min", e.target.value)} />
                </label>
                <label>
                  To
                  <input type="range" min={0} max={100} step={1} value={Math.round(filter.max * 100)} aria-label="Highest confidence" onChange={(e) => setRange("max", e.target.value)} />
                </label>
                <label className="rq-filter-check">
                  <input type="checkbox" checked={filter.unrated} onChange={(e) => onChange({ ...filter, unrated: e.target.checked })} />
                  Also show unrated changes{unratedCount > 0 ? ` (${unratedCount})` : ""}
                </label>
              </div>
            ) : facet === "nodes" ? (
              <>
                <input className="cai-input" aria-label="Find a node" placeholder="Find a node by name" value={nodeText} onChange={(e) => setNodeText(e.target.value)} />
                {list(
                  "nodes",
                  options.nodes.filter((o) => nodeText === "" || o.label.toLowerCase().includes(nodeText.toLowerCase()) || filter.nodes.includes(o.value)).slice(0, 12),
                )}
              </>
            ) : (
              list(facet, options[facet])
            )}
            {facet !== "confidence" && options[facet as ListKey].length === 0 ? <p className="rq-muted rq-small">No open changes carry this.</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
