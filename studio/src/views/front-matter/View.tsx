// Front matter view (FEAT-043). A quick fix shows a diff. This view does not write a vault file.
import { Fragment, useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import {
  bandOf,
  loadFixture,
  percentLabel,
  type FrontMatterProblem,
  type FrontMatterReport,
  type FixtureNote,
} from "./fixture.ts";
import "./front-matter.css";

export interface ViewProps {
  load?: () => Promise<FrontMatterReport>;
}

const FIELDS: (keyof FixtureNote)[] = [
  "title",
  "note_kind",
  "status",
  "summary",
  "entity_id",
  "related_entity_ids",
  "source_refs",
];

function errorDetail(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "The report failed to load.";
}

function fieldValue(note: FixtureNote, field: keyof FixtureNote): string {
  const value = note[field];
  if (Array.isArray(value)) return value.length > 0 ? value.join(", ") : "none";
  return value === "" ? "missing" : value;
}

function NoteFields({ note }: { note: FixtureNote }) {
  return (
    <div className="fm-panel" role="region" aria-label="Note front matter">
      <dl className="fm-note">
        {FIELDS.map((field) => (
          <Fragment key={field}>
            <dt className="fm-id">{field}</dt>
            <dd className="fm-id">{fieldValue(note, field)}</dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}

function ProblemRow({
  problem,
  openFix,
  openNote,
  onToggleFix,
  onToggleNote,
  onApply,
}: {
  problem: FrontMatterProblem;
  openFix: boolean;
  openNote: boolean;
  onToggleFix: () => void;
  onToggleNote: () => void;
  onApply: () => void;
}) {
  return (
    <li className="cai-row">
      <div className="fm-problem">
        <span className={problem.level === "error" ? "cai-band-fail" : "cai-band-warn"}>{problem.level}</span>
        <span className="fm-problem-copy">
          <span className="fm-id">{problem.path}</span>
          <span>
            <span className="fm-id">{problem.field}</span>
            {": "}
            {problem.rule}
          </span>
        </span>
        <span className="fm-actions">
          {problem.fixLabel ? (
            <button type="button" className="cai-button" aria-expanded={openFix} onClick={onToggleFix}>
              {problem.fixLabel}
            </button>
          ) : null}
          <button type="button" className="cai-button" aria-expanded={openNote} onClick={onToggleNote}>
            Open the note
          </button>
        </span>
      </div>
      {openFix && problem.diff ? (
        <div className="fm-panel">
          <pre className="fm-diff fm-id" aria-label="Front matter diff">
            {problem.diff.map((line) => (
              <div key={`${line.sign}${line.text}`} className={line.sign === "+" ? "fm-add" : "fm-del"}>
                {line.sign} {line.text}
              </div>
            ))}
          </pre>
          <button type="button" className="cai-button-primary" onClick={onApply}>
            Apply fix
          </button>
        </div>
      ) : null}
      {openNote ? <NoteFields note={problem.note} /> : null}
    </li>
  );
}

export function View({ load = loadFixture }: ViewProps) {
  const [phase, setPhase] = useState<"loading" | "error" | "ready">("loading");
  const [report, setReport] = useState<FrontMatterReport | null>(null);
  const [detail, setDetail] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [openFixId, setOpenFixId] = useState("");
  const [openNoteId, setOpenNoteId] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let live = true;
    setPhase("loading");
    setReport(null);
    load()
      .then((next) => {
        if (!live) return;
        setReport(next);
        setPhase("ready");
      })
      .catch((error: unknown) => {
        if (!live) return;
        setDetail(errorDetail(error));
        setPhase("error");
      });
    return () => {
      live = false;
    };
  }, [load, reloadKey]);

  if (phase === "loading") return <LoadingState label="Loading front matter validity" />;
  if (phase === "error") {
    return (
      <ErrorState
        title="The front matter report did not load"
        detail={detail}
        onRetry={() => setReloadKey((value) => value + 1)}
      />
    );
  }
  if (!report) return <LoadingState label="Loading front matter validity" />;

  const tier1Notes = report.types.reduce((sum, type) => sum + type.notes, 0);
  const tier1Valid = report.types.reduce((sum, type) => sum + type.valid, 0);
  const noNotes = tier1Notes === 0 && report.tier0Count === 0 && report.hubCount === 0;
  if (noNotes) {
    return (
      <EmptyState
        title="No notes in this workspace"
        detail="In-scope notes appear here when the vault has text notes."
      />
    );
  }

  const errors = report.problems.filter((problem) => problem.level === "error").length;
  const warnings = report.problems.filter((problem) => problem.level === "warning").length;
  const overall = bandOf(tier1Valid, tier1Notes);

  return (
    <main className="fm-view">
      <h1>Front matter</h1>
      <p className="fm-lead cai-muted">
        Validity by tier and node type. Errors name the field and the rule. Quick fixes show the diff before a write.
      </p>
      <div className="fm-cards">
        <section className="fm-card" aria-label="Tier 1, entity notes">
          <p className="cai-muted">Tier 1, entity notes</p>
          <p className="fm-figure">
            {tier1Valid} of {tier1Notes} valid
          </p>
          <p className="cai-muted">
            <span className={`cai-band-${overall}`}>{overall}</span>
            {": "}
            {percentLabel(tier1Valid, tier1Notes)} (warn below 95%, fail below 85%)
          </p>
          <p>A hub note needs no entity link.</p>
        </section>
        <section className="fm-card" aria-label="Tier 0, no usable front matter">
          <p className="cai-muted">Tier 0, no usable front matter</p>
          <p className="fm-figure">{report.tier0Count} notes</p>
          <p className="cai-muted">Indexed as plain text and queued as unclassified. Never an error.</p>
        </section>
        <section className="fm-card" aria-label="Enforced folders">
          <p className="cai-muted">Enforced folders</p>
          {report.enforcedFolders.length > 0 ? (
            <>
              {report.enforcedFolders.map((folder) => (
                <p key={folder} className="fm-id">
                  {folder}
                </p>
              ))}
              <p className="cai-muted">Tier 1 errors block only here. Elsewhere they warn.</p>
            </>
          ) : (
            <p className="cai-muted">No folder is enforced. Errors only warn.</p>
          )}
        </section>
      </div>
      <h2>By node type</h2>
      <table className="fm-table cai-list">
        <thead>
          <tr>
            <th scope="col">Type</th>
            <th scope="col">Prefix</th>
            <th scope="col">Notes</th>
            <th scope="col">Valid</th>
            <th scope="col">Band</th>
          </tr>
        </thead>
        <tbody>
          {report.types.map((type) => {
            const band = bandOf(type.valid, type.notes);
            return (
              <tr className="cai-row" key={type.type}>
                <th scope="row">{type.type}</th>
                <td className="fm-id">{type.prefix}</td>
                <td className="fm-id">{type.notes}</td>
                <td className="fm-id">
                  {type.valid} ({percentLabel(type.valid, type.notes)})
                </td>
                <td>
                  <span className={`cai-band-${band}`}>{band}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <h2>
        Problems: {errors} errors, {warnings} warnings
      </h2>
      {report.problems.length === 0 ? (
        <p role="status">No front matter problems left.</p>
      ) : (
        <ul className="fm-problems cai-list">
          {report.problems.map((problem) => (
            <ProblemRow
              key={problem.id}
              problem={problem}
              openFix={openFixId === problem.id}
              openNote={openNoteId === problem.id}
              onToggleFix={() => setOpenFixId((current) => (current === problem.id ? "" : problem.id))}
              onToggleNote={() => setOpenNoteId((current) => (current === problem.id ? "" : problem.id))}
              onApply={() => setNotice("Nothing was written to the vault.")}
            />
          ))}
        </ul>
      )}
      {notice ? <p role="status">{notice}</p> : null}
    </main>
  );
}

export default View;
