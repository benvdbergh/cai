// Review item panel (FEAT-059, FEAT-064, FEAT-065): the change graph, the current context of its
// nodes, what accept and reject do, the confidence bar and the evidence. The decision buttons and
// the domain field come from the view.
import { useMemo, useState, type ReactNode } from "react";
import { openStudioView, type CaidCall } from "../../caid/browser.ts";
import { ChangeGraph, ChangeSnippet, EXPLORER_ONLY_IN_VS_CODE, type ChangeNode, type ChangeSet, type LayoutService } from "../../graph/index.ts";
import { DiffBlock } from "../../ui/kit/index.tsx";
import type { ConfidenceBar, PanelModel } from "./panel.ts";

function Confidence({ bar }: { bar: ConfidenceBar }) {
  const pct = (v: number) => `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%`;
  const fill = bar.label === "Similarity" ? (bar.band === "above threshold" ? "add" : "chg") : bar.band === "sure" || bar.band === "meets minimum" ? "add" : bar.band === "below type score" || bar.band === "below minimum" ? "del" : "chg";
  const value = `${bar.previous !== null ? `${bar.previous.toFixed(2)} → ` : ""}${bar.value.toFixed(2)} · ${bar.band}`;
  return (
    <div className="rq-conf">
      <div className="rq-conf-head">
        <span>{bar.label}</span>
        <span className="rq-mono">{value}</span>
      </div>
      <div className="rq-conf-track" role="meter" aria-valuemin={0} aria-valuemax={1} aria-valuenow={bar.value} aria-label={`${bar.label} ${value}`}>
        <span className={`rq-conf-fill rq-${fill}`} style={{ width: pct(bar.value) }} />
        {bar.after !== null ? <span className="rq-conf-after" style={{ left: pct(bar.value), right: `${100 - Math.round(bar.after * 100)}%` }} /> : null}
        {bar.marks.map((m) => (
          <span key={m.label} className="rq-conf-mark" style={{ left: pct(m.at) }} />
        ))}
      </div>
      <div className="rq-conf-labels">
        {bar.marks.map((m) => (
          <span key={m.label} style={{ left: pct(m.at), transform: m.at >= 0.85 ? "translateX(-100%)" : undefined }}>
            {m.label}
          </span>
        ))}
        {bar.after !== null ? <span className="rq-conf-after-label">accept → {bar.after.toFixed(2)}</span> : null}
      </div>
    </div>
  );
}

export const SHOW_CONTEXT = "Show current context";
export const HIDE_CONTEXT = "Hide current context";

/** The Review queue shows target and working items, so the context does too. */
const CONTEXT_INCLUDE = { include_working: true, include_target: true };

/** The current direct edges of the nodes the change names, folded until the person opens it (FEAT-065). */
function CurrentContext({ change, call }: { change: ChangeSet; call: CaidCall }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const signature = JSON.stringify(change);
  // The panel model is rebuilt on every render; keep the drawing still while the change is the same.
  const stable = useMemo(() => change, [signature]);
  const refs = useMemo(() => [...new Set(stable.nodes.flatMap((node) => (node.ref !== null ? [node.ref] : [])))], [stable]);
  if (refs.length === 0) return null;
  return (
    <div className="rq-context">
      <button type="button" className="cai-button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {open ? HIDE_CONTEXT : SHOW_CONTEXT}
      </button>
      {open ? (
        <ChangeSnippet
          nodeIds={refs}
          change={stable}
          call={call}
          include={CONTEXT_INCLUDE}
          onOpenInExplorer={(id) => setReport(openStudioView("graph-explorer", id) ? null : EXPLORER_ONLY_IN_VS_CODE)}
        />
      ) : null}
      {report ? (
        <p className="rq-muted rq-small" role="status">
          {report}
        </p>
      ) : null}
    </div>
  );
}

export interface ChangePanelProps {
  model: PanelModel;
  queueId: string;
  evidence: { ref: string; text: string }[];
  /** Model-file diff lines for a model proposal. */
  files?: string[];
  onPickDomain?: (domain: string) => void;
  /** A node in the change graph was opened (FEAT-064). */
  onOpenNode?: (node: ChangeNode) => void;
  layoutService?: LayoutService;
  /** How the current context reads caid; without it, the panel offers no current context (sample data). */
  call?: CaidCall;
  /** The domain field for a note. */
  domainField?: ReactNode;
  /** The Edit form, while the person edits a proposal (FEAT-061). */
  editor?: ReactNode;
  actions: ReactNode;
}

export function ChangePanel({ model, queueId, evidence, files, onPickDomain, onOpenNode, layoutService, call, domainField, editor, actions }: ChangePanelProps) {
  return (
    <div className="rq-panel">
      <header className="rq-head">
        <p className="rq-kicker">
          <span className="review-kind">{model.kindLabel}</span>
          <span className="rq-mono rq-muted">{queueId}</span>
        </p>
        <h2>{model.title}</h2>
        {model.meta ? <p className="rq-muted rq-small">{model.meta}</p> : null}
      </header>

      <div className="rq-well">
        <ChangeGraph change={model.change} onPick={onPickDomain} onOpen={onOpenNode} layoutService={layoutService} />
        {model.follows.length > 0 ? (
          <div className="rq-follows">
            <p className="rq-muted rq-small">Its edges follow to {model.follows[0]!.to}</p>
            <ul>
              {model.follows.map((f, index) => (
                <li key={`${f.relation}-${f.other}-${index}`}>
                  <span className="rq-del-text">{f.from}</span> <span className="rq-add-text">{f.to}</span> <span className="rq-mono">{f.relation}</span> {f.other}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {call ? <CurrentContext key={queueId} change={model.change} call={call} /> : null}

      {editor}

      {model.chips.length > 0 ? (
        <div className="rq-chips">
          {model.chips.map((chip) => (
            <span key={chip} className="review-meta-chip">
              {chip}
            </span>
          ))}
        </div>
      ) : null}

      {domainField}

      <div className="rq-outcomes">
        <div>
          <p className="rq-outcome-head">{model.acceptHead}</p>
          <ul className="rq-outcome rq-outcome-accept">
            {model.onAccept.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="rq-outcome-head">{model.rejectHead}</p>
          <ul className="rq-outcome">
            {model.onReject.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </div>

      {model.confidence ? <Confidence bar={model.confidence} /> : null}

      {files && files.length > 0 ? (
        <details className="rq-files">
          <summary>Show model file diff ({files.length} lines)</summary>
          <DiffBlock lines={files} />
        </details>
      ) : null}

      <div className="rq-evidence">
        <p className="rq-conf-head">
          <span>Evidence</span>
          <span className={model.evidenceMet ? "rq-add-text" : "rq-chg-text"}>
            {model.evidenceText}
            {model.evidenceMet && model.evidenceText.includes("needs") ? " ✓" : ""}
          </span>
        </p>
        {evidence.map((e) => (
          <div key={`${e.ref}-${e.text}`} className="review-evidence">
            <div className="review-evidence-ref cai-ref">{e.ref}</div>
            {e.text !== "" ? <div className="review-evidence-text">{e.text}</div> : null}
          </div>
        ))}
      </div>

      <div className="review-actions rq-actions">{actions}</div>
    </div>
  );
}
