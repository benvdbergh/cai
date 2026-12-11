// Front matter view (FEAT-043). A quick fix shows a diff. This view does not write a vault file.
import { Fragment, useEffect, useState } from "react";
import { Card, DiffBlock, Id, Notice, Page, Pill, SampleNotice, Toolbar } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import {
  bandOf,
  loadFixture,
  percentLabel,
  type FrontMatterProblem,
  type FrontMatterReport,
  type FixtureNote,
} from "./fixture.ts";
import { SAMPLES } from "../../samples.ts";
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
            <dt><Id>{field}</Id></dt>
            <dd><Id>{fieldValue(note, field)}</Id></dd>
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
        <Pill tone={problem.level === "error" ? "fail" : "warn"}>{problem.level}</Pill>
        <span className="fm-problem-copy">
          <Id>{problem.path}</Id>
          <span>
            <Id>{problem.field}</Id>
            {": "}
            {problem.rule}
          </span>
        </span>
        <Toolbar>
          {problem.fixLabel ? (
            <button type="button" className="cai-button" aria-expanded={openFix} onClick={onToggleFix}>
              {problem.fixLabel}
            </button>
          ) : null}
          <button type="button" className="cai-button" aria-expanded={openNote} onClick={onToggleNote}>
            Open the note
          </button>
        </Toolbar>
      </div>
      {openFix && problem.diff ? (
        <div className="fm-panel">
          <DiffBlock lines={problem.diff.map((line) => `${line.sign} ${line.text}`)} />
          <button type="button" className="cai-button-primary" onClick={onApply}>
            Apply fix
          </button>
        </div>
      ) : null}
      {openNote ? <NoteFields note={problem.note} /> : null}
    </li>
  );
}

const loadSample: () => Promise<FrontMatterReport> = SAMPLES ? loadFixture : () => Promise.reject(new Error("caid has no front matter route yet."));

export function View(props: ViewProps) {
  if (props.load === undefined && !SAMPLES) {
    return <EmptyState title="No front matter report yet" detail="caid has no front matter route yet, so this view has nothing live to show." />;
  }
  return <ReportView {...props} />;
}

function ReportView({ load: given }: ViewProps) {
  const load = given ?? loadSample;
  const sample = given === undefined;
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
    <Page
      title="Front matter"
      lede="Validity by tier and node type. Errors name the field and the rule. Quick fixes show the diff before a write."
    >
      {sample ? <SampleNotice>No route returns a front matter report.</SampleNotice> : null}
      <div className="fm-cards">
        <section aria-label="Tier 1, entity notes">
          <Card>
            <p className="cai-muted">Tier 1, entity notes</p>
            <p className="fm-figure">
              {tier1Valid} of {tier1Notes} valid
            </p>
            <p className="cai-muted">
              <Pill tone={overall}>{overall}</Pill>
              {": "}
              {percentLabel(tier1Valid, tier1Notes)} (warn below 95%, fail below 85%)
            </p>
            <p>A hub note needs no entity link.</p>
          </Card>
        </section>
        <section aria-label="Tier 0, no usable front matter">
          <Card>
            <p className="cai-muted">Tier 0, no usable front matter</p>
            <p className="fm-figure">{report.tier0Count} notes</p>
            <p className="cai-muted">Indexed as plain text and queued as unclassified. Never an error.</p>
          </Card>
        </section>
        <section aria-label="Enforced folders">
          <Card>
            <p className="cai-muted">Enforced folders</p>
            {report.enforcedFolders.length > 0 ? (
              <>
                {report.enforcedFolders.map((folder) => (
                  <p key={folder}>
                    <Id>{folder}</Id>
                  </p>
                ))}
                <p className="cai-muted">Tier 1 errors block only here. Elsewhere they warn.</p>
              </>
            ) : (
              <p className="cai-muted">No folder is enforced. Errors only warn.</p>
            )}
          </Card>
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
                <td><Id>{type.prefix}</Id></td>
                <td><Id>{type.notes}</Id></td>
                <td><Id>{type.valid} ({percentLabel(type.valid, type.notes)})</Id></td>
                <td>
                  <Pill tone={band}>{band}</Pill>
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
      {notice ? <Notice tone="info">{notice}</Notice> : null}
    </Page>
  );
}

export default View;
