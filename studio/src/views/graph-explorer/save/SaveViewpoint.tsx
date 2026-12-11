// Save the explorer's filters as a viewpoint (FEAT-057). Nothing is written until the user confirms
// the diff; caid validates and writes the file through the viewpoints route of FEAT-037.
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { errorText, openStudioView, type CaidCall } from "../../../caid/browser.ts";
import { callOperation } from "../../../caid/operations.ts";
import { DiffBlock, Field, Notice } from "../../../ui/kit/index.tsx";
import { toCaid } from "../../viewpoints/api.ts";
import { unifiedDiff } from "../../viewpoints/model.ts";
import { readModel } from "../live/read.ts";
import type { ExplorerSlotProps } from "../slots.ts";
import { draftViewpoint, type ModelHints } from "./draft.ts";
import "./save.css";

export const SAVE_LABEL = "Save as viewpoint…";
export const DIALOG_LABEL = "Save as viewpoint";
export const DIALOG_TITLE = "Save these filters as a viewpoint";
export const DIALOG_INTRO =
  "Saves domains, types, relations, depth, state and layer as a graph viewpoint. Nothing is written until you confirm the diff.";
export const TITLE_LABEL = "Title";
export const QUESTION_LABEL = "Question (optional)";
export const UNSAVED_TITLE = "Not saved";
export const CONFIRM_LABEL = "Write file";
export const CANCEL_LABEL = "Cancel";
export const CLOSE_LABEL = "Close";
export const OPEN_LABEL = "Open in Viewpoints";
export const TITLE_NEEDED = "Type a title to write the file.";
export const READING_MODEL = "Reading the model and the saved viewpoints.";
export const SAMPLE_NOT_WRITTEN = "This is sample data and caid is not connected, so the file cannot be written.";
export const QUEUED = "The save is queued for approval. Nothing is written yet.";
export const REFUSED = (reason: string) => `caid refused the viewpoint. Nothing was written. ${reason}`;
export const SAVED = (path: string) => `Saved ${path}.`;

export interface SaveViewpointProps extends Pick<ExplorerSlotProps, "graph" | "state"> {
  /** True for the live graph: the file can be written. The sample graph only shows the diff. */
  live: boolean;
  call: CaidCall;
}

type Context = { status: "loading" } | { status: "ready"; model?: ModelHints; ids: string[] } | { status: "error"; detail: string };
type Outcome = { kind: "saved"; id: string; path: string } | { kind: "queued" } | { kind: "refused"; reason: string } | null;

const record = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/** The model's type names and catalog relations, and the ids already taken in `model/viewpoints/`. */
async function readContext(call: CaidCall): Promise<{ model: ModelHints; ids: string[] }> {
  const [model, listed] = await Promise.all([call("GET", "/model"), call("GET", "/viewpoints")]);
  const viewpoints = record(listed).viewpoints;
  const ids = (Array.isArray(viewpoints) ? viewpoints : []).map((vp) => record(vp).id).filter((id): id is string => typeof id === "string");
  return { model: readModel(model), ids };
}

/** Header button and dialog. The filters it drafts from are the ones in effect when the dialog opens. */
export function SaveViewpoint(props: SaveViewpointProps): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="cai-button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {SAVE_LABEL}
      </button>
      {open ? <SaveDialog {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function SaveDialog(props: SaveViewpointProps & { onClose: () => void }): ReactElement {
  const { graph, state, live, call, onClose } = props;
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [context, setContext] = useState<Context>(live ? { status: "loading" } : { status: "ready", ids: [] });
  const [writing, setWriting] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const titleInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleInput.current?.focus();
  }, []);

  useEffect(() => {
    if (!live) return;
    let current = true;
    readContext(call).then(
      (ready) => current && setContext({ status: "ready", ...ready }),
      (error: unknown) => current && setContext({ status: "error", detail: errorText(error) }),
    );
    return () => {
      current = false;
    };
  }, [live, call]);

  const draft = useMemo(
    () =>
      draftViewpoint({
        graph,
        state,
        title,
        question,
        existingIds: context.status === "ready" ? context.ids : [],
        model: context.status === "ready" ? context.model : undefined,
      }),
    [graph, state, title, question, context],
  );
  // A new file: every line is added.
  const diff = useMemo(() => [`+ ${draft.path}`, ...unifiedDiff("", draft.yaml).split("\n")], [draft]);

  const saved = outcome?.kind === "saved";
  const canWrite = live && context.status === "ready" && title.trim() !== "" && !writing && !saved;

  function confirm(): void {
    if (!canWrite) return;
    setWriting(true);
    setOutcome(null);
    const { viewpoint, path } = draft;
    callOperation(call, "viewpoints.save", { id: viewpoint.id, viewpoint: toCaid(viewpoint) }).then(
      (result) => {
        setWriting(false);
        if (record(result).status === "queued") setOutcome({ kind: "queued" });
        else setOutcome({ kind: "saved", id: viewpoint.id, path });
      },
      (error: unknown) => {
        setWriting(false);
        setOutcome({ kind: "refused", reason: errorText(error) });
      },
    );
  }

  return (
    <div
      className="graph-save-backdrop"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
    >
      <section className="graph-save" role="dialog" aria-modal="true" aria-label={DIALOG_LABEL}>
        <h2>{DIALOG_TITLE}</h2>
        <p className="cai-muted">{DIALOG_INTRO}</p>
        <div className="graph-save-fields">
          <Field label={TITLE_LABEL}>
            <input ref={titleInput} type="text" value={title} disabled={saved} onChange={(event) => setTitle(event.currentTarget.value)} />
          </Field>
          <Field label={QUESTION_LABEL}>
            <input type="text" value={question} disabled={saved} onChange={(event) => setQuestion(event.currentTarget.value)} />
          </Field>
        </div>

        <section aria-label="Diff">
          <DiffBlock lines={diff} />
        </section>

        {draft.unsaved.length > 0 ? (
          <section className="graph-save-unsaved" aria-label={UNSAVED_TITLE}>
            <h3>{UNSAVED_TITLE}</h3>
            <ul>
              {draft.unsaved.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {!live ? <Notice tone="info">{SAMPLE_NOT_WRITTEN}</Notice> : null}
        {live && context.status === "loading" ? <Notice tone="info">{READING_MODEL}</Notice> : null}
        {context.status === "error" ? <Notice tone="fail">{context.detail}</Notice> : null}
        {live && context.status === "ready" && title.trim() === "" ? <p className="cai-muted">{TITLE_NEEDED}</p> : null}
        {outcome?.kind === "refused" ? <Notice tone="fail">{REFUSED(outcome.reason)}</Notice> : null}
        {outcome?.kind === "queued" ? <Notice tone="warn">{QUEUED}</Notice> : null}
        {outcome?.kind === "saved" ? <Notice tone="ok">{SAVED(outcome.path)}</Notice> : null}

        <div className="graph-save-actions">
          {outcome?.kind === "saved" ? (
            <>
              <button type="button" className="cai-button" onClick={onClose}>
                {CLOSE_LABEL}
              </button>
              <a
                className="cai-button-primary"
                href={`?view=viewpoints&filter=${encodeURIComponent(outcome.id)}`}
                onClick={(event) => {
                  // In VS Code the host opens the Viewpoints tab; the preview follows the href.
                  if (openStudioView("viewpoints", outcome.id)) event.preventDefault();
                }}
              >
                {OPEN_LABEL}
              </a>
            </>
          ) : (
            <>
              <button type="button" className="cai-button" onClick={onClose}>
                {CANCEL_LABEL}
              </button>
              <button type="button" className="cai-button-primary" disabled={!canWrite} onClick={confirm}>
                {CONFIRM_LABEL}
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
