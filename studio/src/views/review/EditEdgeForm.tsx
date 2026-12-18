// Edit form for a proposed edge (FEAT-061): relation, both ends, direction, baseline or target, and
// confidence. A note link's role shows read-only (FEAT-072). The view owns the draft; this form only changes it.
import { useState } from "react";
import { Field } from "../../ui/kit/index.tsx";
import type { ReviewNodeRef } from "./fixture.ts";
import { NOT_RATED } from "../../graph/EdgeCard.tsx";
import { clampConfidence, relationChoice, swapEnds, withEnd, type CatalogRelation, type EdgeDraft } from "./edit.ts";

export type EditField = "type" | "from" | "to";

export interface EditEdgeFormProps {
  draft: EdgeDraft;
  relations: CatalogRelation[];
  onChange: (draft: EdgeDraft) => void;
  /** Search nodes for an end. Without it the ends cannot be changed. */
  search?: (text: string) => Promise<ReviewNodeRef[]>;
  /** A refusal from caid, on the field it concerns (AC-061.7). */
  refusal?: { field: EditField; message: string } | null;
}

function endLabel(n: ReviewNodeRef): string {
  return `${n.title} (${n.kind === "entity" ? n.type : n.kind})`;
}

function EndPicker({
  label,
  node,
  search,
  onPick,
  error,
}: {
  label: string;
  node: ReviewNodeRef;
  search?: (text: string) => Promise<ReviewNodeRef[]>;
  onPick: (node: ReviewNodeRef) => void;
  error?: string;
}) {
  const [text, setText] = useState("");
  const [hits, setHits] = useState<ReviewNodeRef[] | null>(null);
  const [status, setStatus] = useState("");

  async function find() {
    if (!search || text.trim() === "") return;
    setStatus("Searching…");
    try {
      const found = await search(text.trim());
      setHits(found);
      setStatus(found.length === 0 ? "No nodes found." : "");
    } catch (e) {
      setHits(null);
      setStatus(e instanceof Error && e.message !== "" ? e.message : "The search failed.");
    }
  }

  return (
    <fieldset className="rq-edit-end">
      <legend>{label}</legend>
      <p className="rq-edit-current">
        <span className="rq-node-title">{node.title}</span> <span className="rq-muted rq-small">{node.kind === "entity" ? node.type : node.kind}</span>{" "}
        <span className="rq-node-id">{node.id}</span>
      </p>
      {search ? (
        <div className="rq-edit-search">
          <input
            className="cai-input"
            aria-label={`Find a node for ${label.toLowerCase()}`}
            placeholder="Find another node"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void find();
              }
            }}
          />
          <button type="button" className="cai-button" onClick={() => void find()} disabled={text.trim() === ""}>
            Find
          </button>
        </div>
      ) : null}
      {status !== "" ? <p className="rq-muted rq-small">{status}</p> : null}
      {hits && hits.length > 0 ? (
        <ul className="rq-edit-hits" aria-label={`Nodes for ${label.toLowerCase()}`}>
          {hits.map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                className="cai-button"
                onClick={() => {
                  onPick(hit);
                  setHits(null);
                  setText("");
                }}
              >
                {endLabel(hit)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className="rq-edit-error" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export function EditEdgeForm({ draft, relations, onChange, search, refusal }: EditEdgeFormProps) {
  const choice = relationChoice(relations, draft.from, draft.to);
  const options = choice.allowed.includes(draft.type) ? choice.allowed : [draft.type, ...choice.allowed];
  const fits = choice.allowed.includes(draft.type);
  return (
    <div className="rq-edit" aria-label="Edit the proposal">
      <EndPicker
        label="From"
        node={draft.from}
        search={search}
        onPick={(n) => onChange(withEnd(draft, "from", n, relations))}
        error={refusal?.field === "from" ? refusal.message : undefined}
      />
      <div className="rq-edit-relation">
        <Field label="Relation">
          <select className="cai-input" aria-label="Relation" value={draft.type} onChange={(e) => onChange({ ...draft, type: e.target.value })}>
            {options.map((type) => (
              <option key={type} value={type} disabled={!choice.allowed.includes(type)}>
                {choice.allowed.includes(type) ? type : `${type} (not allowed here)`}
              </option>
            ))}
          </select>
        </Field>
        <button type="button" className="cai-button" onClick={() => onChange(swapEnds(draft, relations))}>
          Swap direction
        </button>
        {choice.hint ? <p className="rq-muted rq-small">{choice.hint}</p> : null}
        {choice.reversed.length > 0 ? (
          <p className="rq-muted rq-small">The other way round also allows: {choice.reversed.join(", ")}.</p>
        ) : null}
        {!fits && !choice.hint ? <p className="rq-edit-error">{draft.type} does not join these two types.</p> : null}
        {refusal?.field === "type" ? (
          <p className="rq-edit-error" role="alert">
            {refusal.message}
          </p>
        ) : null}
      </div>
      <EndPicker
        label="To"
        node={draft.to}
        search={search}
        onPick={(n) => onChange(withEnd(draft, "to", n, relations))}
        error={refusal?.field === "to" ? refusal.message : undefined}
      />
      <div className="rq-edit-row">
        <Field label="State">
          <select
            className="cai-input"
            aria-label="State"
            value={draft.state}
            onChange={(e) => onChange({ ...draft, state: e.target.value === "target" ? "target" : "baseline" })}
          >
            <option value="baseline">baseline</option>
            <option value="target">target</option>
          </select>
        </Field>
        <Field label="Confidence">
          <input
            className="cai-input"
            aria-label="Confidence"
            type="number"
            min={0}
            max={1}
            step={0.05}
            placeholder={NOT_RATED}
            value={draft.confidence ?? ""}
            onChange={(e) => onChange({ ...draft, confidence: e.target.value === "" ? null : clampConfidence(Number(e.target.value)) })}
          />
        </Field>
      </div>
      {draft.role && draft.type === "DESCRIBES" ? (
        <p className="rq-muted rq-small" aria-label="Role">
          Role: {draft.role}
        </p>
      ) : null}
    </div>
  );
}
