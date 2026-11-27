// The Workspace wizard walks setup and does not write a workspace.
import { useState, type ChangeEvent, type ReactElement } from "react";
import { Card, DiffBlock, Id, Notice, Page, Pill, Toolbar } from "../../ui/kit/index.tsx";
import { caidUnreachableContent, ErrorState, LoadingState } from "../../ui/states.tsx";
import {
  archiveDiff,
  createDiff,
  FIXTURE_WORKSPACES,
  liveWorkspaceRow,
  SAMPLE_LABEL,
  switchDiff,
  wipeDiff,
  WIZARD_STEPS,
  type LiveWorkspace,
  type WorkspaceDiff,
  type WorkspaceRow,
} from "./fixture.ts";
import "./view.css";

export const WORKSPACE_TITLE = "Workspace";
export const WORKSPACE_INTRO = "Active workspace, switch, create, archive, and wipe.";
export const WIZARD_INTRO = "The new-workspace wizard follows create, connect, model, ingest, build, and work.";
export const LOADING_LABEL = "Loading the workspace.";
export const NAME_REQUIRED = "Name the workspace first.";
export const NO_WRITE = "This task does not write the workspace.";
export const DO_NOT_WRITE = "Do not write the workspace.";
export const DO_NOT_EXPORT = "Do not export the graph.";
export const DO_NOT_RESTORE = "Do not run a restore from this view.";

export interface ViewProps {
  status?: "loading" | "ready" | "error";
  detail?: string;
  onRetry?: () => void;
  workspaces?: WorkspaceRow[];
  /** The open folder or the running cai serve workspace, after caid answers. */
  live?: LiveWorkspace;
}

export function View({
  status = "ready",
  detail,
  onRetry,
  workspaces,
  live,
}: ViewProps = {}): ReactElement {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [wipeTarget, setWipeTarget] = useState<string | null>(null);
  const [wipeName, setWipeName] = useState("");
  const [diff, setDiff] = useState<WorkspaceDiff | null>(null);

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

  const sample = live === undefined && workspaces === undefined;
  const rows = live ? [liveWorkspaceRow(live)] : (workspaces ?? FIXTURE_WORKSPACES);
  const activeName = rows.find((row) => row.tag === "active")?.name ?? "none";
  const current = WIZARD_STEPS[Math.min(step, WIZARD_STEPS.length - 1)] ?? WIZARD_STEPS[0];
  const nextLabel = step < WIZARD_STEPS.length - 1 ? `Next: ${WIZARD_STEPS[step + 1]?.label}` : "Show the diff";

  function openWizard(): void {
    setWizardOpen(true);
    setStep(0);
    setWipeTarget(null);
    setWipeName("");
    setDiff(null);
    setMessage("");
  }

  function closeWizard(): void {
    setWizardOpen(false);
    setStep(0);
    setMessage("");
  }

  function advance(): void {
    const trimmed = name.trim();
    if (!trimmed) {
      setMessage(NAME_REQUIRED);
      setDiff(null);
      return;
    }
    setMessage("");
    if (step < WIZARD_STEPS.length - 1) {
      setStep(step + 1);
      return;
    }
    setDiff(createDiff(trimmed));
  }

  function showSwitch(target: string): void {
    setWizardOpen(false);
    setWipeTarget(null);
    setWipeName("");
    setMessage("");
    setDiff(switchDiff(activeName, target));
  }

  function showArchive(target: string): void {
    setWizardOpen(false);
    setWipeTarget(null);
    setWipeName("");
    setMessage("");
    setDiff(archiveDiff(target));
  }

  function startWipe(target: string): void {
    setWizardOpen(false);
    setWipeTarget(target);
    setWipeName("");
    setDiff(null);
    setMessage("");
  }

  function onWipeName(event: ChangeEvent<HTMLInputElement>): void {
    const value = event.target.value;
    setWipeName(value);
    if (wipeTarget && value === wipeTarget) setDiff(wipeDiff(wipeTarget));
    else setDiff(null);
  }

  function applyWrite(): void {
    setMessage(NO_WRITE);
  }

  return (
    <section className="workspace-view cai-shell" aria-label={WORKSPACE_TITLE}>
      <Page title={WORKSPACE_TITLE} lede={`${WORKSPACE_INTRO} ${WIZARD_INTRO}`}>
      {message ? <Notice tone="info">{message}</Notice> : null}
      {sample ? <p className="cai-muted">{SAMPLE_LABEL}</p> : null}
      <ul className="cai-list" aria-label={sample ? "Sample data" : "Workspaces"}>
        {rows.map((row) => (
          <li key={row.name} className="cai-row" aria-label={row.name}>
            <span className="workspace-main">
              <span>
                <strong>{row.name}</strong>{" "}
                {row.tag === "active" ? <Pill tone="ok">active</Pill> : null}{" "}
                {row.tag === "archived" ? <span className="cai-muted">archived</span> : null}
              </span>
              <Id>{row.path}</Id>
              <span className="cai-muted">{row.note}</span>
            </span>
            <Toolbar>
              {row.tag === "" ? (
                <button type="button" className="cai-button" onClick={() => showSwitch(row.name)}>
                  Switch to {row.name}
                </button>
              ) : null}
              {row.tag === "" ? (
                <button type="button" className="cai-button" onClick={() => showArchive(row.name)}>
                  Archive {row.name}
                </button>
              ) : null}
              {row.tag !== "active" ? (
                <button type="button" className="cai-button" onClick={() => startWipe(row.name)}>
                  Wipe {row.name}
                </button>
              ) : null}
            </Toolbar>
          </li>
        ))}
      </ul>
      {wipeTarget ? (
        <section aria-label="Wipe workspace">
          <Card>
            <p>Wipe deletes the folder of {wipeTarget} and its keychain entries.</p>
            <p>Do not wipe the active workspace.</p>
            <input className="cai-input" aria-label="Workspace name to wipe" value={wipeName} onChange={onWipeName} />
            <Toolbar>
              <button
                type="button"
                className="cai-button"
                onClick={() => {
                  setWipeTarget(null);
                  setWipeName("");
                  setDiff(null);
                }}
              >
                Cancel
              </button>
            </Toolbar>
          </Card>
        </section>
      ) : null}
      {wizardOpen ? null : (
        <Toolbar>
          <button type="button" className="cai-button-primary" onClick={openWizard}>
            Create workspace
          </button>
        </Toolbar>
      )}
      {wizardOpen && current ? (
        <section aria-label="New workspace">
          <Card>
            <h2>New workspace</h2>
            <input
              className="cai-input"
              aria-label="Workspace name"
              value={name}
              placeholder="workspace name, for example acme"
              onChange={(event) => setName(event.target.value)}
            />
            <ol className="cai-list workspace-steps" aria-label="Wizard steps">
              {WIZARD_STEPS.map((item, index) => (
                <li key={item.id} aria-current={index === step ? "step" : undefined}>
                  <span className="cai-muted">{index < step ? "OK" : String(index + 1)}</span>
                  <span>{item.label}</span>
                </li>
              ))}
            </ol>
            <div>
              <h2>
                {step + 1}. {current.label}
              </h2>
              <p>{current.text}</p>
              <p className="cai-muted">{current.cli ? `CLI: ${current.cli}` : "Studio wizard only"}</p>
            </div>
            <Toolbar>
              <button type="button" className="cai-button-primary" onClick={advance}>
                {nextLabel}
              </button>
              <button type="button" className="cai-button" onClick={closeWizard}>
                Cancel
              </button>
            </Toolbar>
          </Card>
        </section>
      ) : null}
      {diff ? (
        <section aria-label="Diff">
          <Card>
            <h2>{diff.title}</h2>
            <p>{DO_NOT_WRITE}</p>
            <div aria-label="Diff lines">
              <DiffBlock lines={diff.lines} />
            </div>
            <button type="button" className="cai-button-primary" onClick={applyWrite}>
              Apply write
            </button>
          </Card>
        </section>
      ) : null}
      <section aria-label="Restore the graph">
        <Card>
          <h2>Restore the graph</h2>
          <p>{DO_NOT_EXPORT}</p>
          <p>{DO_NOT_RESTORE}</p>
          <p>If .state/ is lost, restore the graph from a backup.</p>
          <p>Stop caid before you run cai restore.</p>
          <p className="cai-muted">Usage counters reset.</p>
        </Card>
      </section>
      </Page>
    </section>
  );
}
