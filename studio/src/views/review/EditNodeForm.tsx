// Edit form for a proposed node (FEAT-061): title, summary, state, confidence and its plain typed properties.
import { Field } from "../../ui/kit/index.tsx";
import { NOT_RATED } from "../../graph/EdgeCard.tsx";
import { clampConfidence, parseProp, type NodeDraft } from "./edit.ts";

export interface EditNodeFormProps {
  draft: NodeDraft;
  onChange: (draft: NodeDraft) => void;
  /** A refusal from caid, shown above the form. */
  refusal?: string | null;
}

export function EditNodeForm({ draft, onChange, refusal }: EditNodeFormProps) {
  const keys = Object.keys(draft.props).sort();
  return (
    <div className="rq-edit" aria-label="Edit the proposal">
      {refusal ? (
        <p className="rq-edit-error" role="alert">
          {refusal}
        </p>
      ) : null}
      <Field label="Title">
        <input className="cai-input" aria-label="Title" value={draft.title} onChange={(e) => onChange({ ...draft, title: e.target.value })} />
      </Field>
      <Field label="Summary">
        <textarea className="cai-input" aria-label="Summary" rows={3} value={draft.summary} onChange={(e) => onChange({ ...draft, summary: e.target.value })} />
      </Field>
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
      {keys.map((key) => {
        const value = draft.props[key]!;
        const set = (typed: string) => onChange({ ...draft, props: { ...draft.props, [key]: parseProp(value, typed) } });
        return (
          <Field key={key} label={key}>
            {typeof value === "boolean" ? (
              <select className="cai-input" aria-label={key} value={String(value)} onChange={(e) => set(e.target.value)}>
                <option value="true">yes</option>
                <option value="false">no</option>
              </select>
            ) : (
              <input className="cai-input" aria-label={key} type={typeof value === "number" ? "number" : "text"} value={String(value)} onChange={(e) => set(e.target.value)} />
            )}
          </Field>
        );
      })}
    </div>
  );
}
