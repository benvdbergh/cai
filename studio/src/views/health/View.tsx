import { useCallback, useState, type ReactElement } from "react";
import { openNodeNote, openStudioView, showProblems } from "../../caid/browser.ts";
import { Card, Meter, Page, Pill, SampleNotice, Segmented } from "../../ui/kit/index.tsx";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { useCaidLoad } from "../../ui/useCaidLoad.ts";
import type { CaidCall } from "../../caid/browser.ts";
import { SAMPLES } from "../../samples.ts";
import { healthFixture } from "./fixture.ts";
import { changeSincePreviousDay, overallScore, topProblems } from "./score.ts";
import { snapshotFromReport } from "./live.ts";
import type { HealthSnapshot, OpenTarget, ViewProps } from "./types.ts";
import "./health.css";

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function openTarget(onOpen: ViewProps["onOpen"], target: OpenTarget | null): void {
  if (!target) return;
  if (onOpen) onOpen(target);
  else if (target.kind === "viewpoint") openStudioView("viewpoints", target.id);
  else openNodeNote(target.id);
}

/** With no snapshot given, the view reads `GET /health` (FEAT-050) and shows the sample when caid is down. */
export function View(props: ViewProps = {}): ReactElement {
  if (props.snapshot !== undefined || props.status !== undefined) return <SnapshotView {...props} />;
  return <LiveView {...props} />;
}

function LiveView(props: ViewProps): ReactElement {
  const load = useCallback(async (run: CaidCall) => snapshotFromReport(await run("GET", "/health")), []);
  const loaded = useCaidLoad<HealthSnapshot>({ connection: props.connection ?? "probe", call: props.call, load, fixture: SAMPLES ? healthFixture : undefined });
  if (loaded.status === "loading") return <SnapshotView {...props} status="loading" />;
  if (loaded.status === "error") return <SnapshotView {...props} status="error" errorDetail={loaded.detail} onRetry={loaded.reload} />;
  return <SnapshotView {...props} snapshot={loaded.source === "live" ? loaded.data : undefined} status="ready" />;
}

function SnapshotView({
  snapshot,
  status = "ready",
  errorDetail,
  onRetry,
  onOpen,
  onShowInProblems,
}: ViewProps = {}): ReactElement {
  if (status === "loading") {
    return <LoadingState label="Loading health overview" />;
  }
  if (status === "error") {
    return (
      <ErrorState
        title="Health overview unavailable"
        detail={errorDetail ?? "The health snapshot did not load."}
        onRetry={onRetry}
      />
    );
  }
  const data = snapshot === undefined ? (SAMPLES ? healthFixture : null) : snapshot;
  if (data === null || data.checks.length === 0) {
    return <EmptyState title="No health snapshot" detail="The view has no checks to show." />;
  }
  return <HealthOverview snapshot={data} sample={snapshot === undefined} onOpen={onOpen} onShowInProblems={onShowInProblems} />;
}

function HealthOverview({
  snapshot,
  sample,
  onOpen,
  onShowInProblems,
}: {
  snapshot: HealthSnapshot;
  sample: boolean;
  onOpen?: ViewProps["onOpen"];
  onShowInProblems?: ViewProps["onShowInProblems"];
}): ReactElement {
  const [lens, setLens] = useState<"type" | "domain">("domain");
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const score = snapshot.score ?? overallScore(snapshot.checks);
  const rows = lens === "type" ? snapshot.byType : snapshot.byDomain;
  const problems = topProblems(snapshot.checks, 10);

  return (
    <Page title="Health overview">
      <section className="health" aria-label="Health overview">
      {sample ? <SampleNotice>The score and the times are not live.</SampleNotice> : null}
      <div className="health-head">
        <Card>
          <div className="health-score-card">
            <div className="cai-muted">Workspace score</div>
            <div className="health-score" aria-label="Workspace score">
              {score}
              <span className="cai-muted">/100</span>
            </div>
            <div>{changeSincePreviousDay(snapshot.trend)}</div>
            {sample ? null : <div className="cai-muted">Last check {snapshot.lastCheck}</div>}
          </div>
        </Card>
        <div className="health-kpis">
          <Card>
            <div className="health-kpi">
              <div className="cai-muted">Core nodes</div>
              <strong aria-label="Core nodes">{formatCount(snapshot.coreNodes)}</strong>
            </div>
          </Card>
          <Card>
            <div className="health-kpi">
              <div className="cai-muted">Confirmed edges</div>
              <strong aria-label="Confirmed edges">{formatCount(snapshot.confirmedEdges)}</strong>
            </div>
          </Card>
          <Card>
            <div className="health-kpi">
              <div className="cai-muted">Working items</div>
              <strong aria-label="Working items">{formatCount(snapshot.workingItems)}</strong>
            </div>
          </Card>
        </div>
      </div>

      <div className="health-lenses">
        <h2>Score breakdown</h2>
        <Segmented
          label="Score breakdown"
          value={lens}
          options={[
            { id: "type", label: "By type" },
            { id: "domain", label: "By domain" },
          ]}
          onChange={(id) => setLens(id === "type" ? "type" : "domain")}
        />
      </div>
      <div className="cai-list">
        {rows.map((row) => (
          <div key={row.label} className={`cai-row health-check cai-band-${row.band}`}>
            <span className="health-title">{row.label}</span>
            <Meter value={row.score / 100} tone={row.band} label={`${row.label} score`} />
            <span className="health-score-num">{row.score}</span>
          </div>
        ))}
      </div>

      <div className="health-split">
        <Card>
          <div className="health-panel">
          <h2>30-day trend</h2>
          <div className="health-trend" role="img" aria-label="30-day trend">
            {snapshot.trend.map((value, index) => (
              <span
                key={index}
                className="health-trend-bar"
                title={`Day ${index + 1}: score ${value}`}
                style={{ height: `${Math.max(value, 2)}%` }}
              />
            ))}
          </div>
          </div>
        </Card>
        <Card>
          <div className="health-panel">
          <h2>Top problems</h2>
          <ul className="cai-list" aria-label="Top problems">
            {problems.map((problem) => (
              <li key={problem.text}>
                <button type="button" className="cai-row health-jump" disabled={problem.target === null} onClick={() => openTarget(onOpen, problem.target)}>
                  <Pill tone={problem.band}>{problem.band}</Pill>
                  <span>{problem.text}</span>
                </button>
              </li>
            ))}
          </ul>
          </div>
        </Card>
      </div>

      <h2>Checks</h2>
      <div className="cai-list">
        {snapshot.checks.map((check) => {
          const isOpen = openIds[check.id] === true;
          const countText = check.label ? `${check.count} ${check.label}` : `${check.count} found`;
          return (
            <div key={check.id}>
              <div className={`cai-row health-check cai-band-${check.band}`} data-check={check.id} data-band={check.band}>
                <Pill tone={check.band}>{check.band}</Pill>
                <span className="health-title">{check.title}</span>
                {check.label ? <span className="cai-muted">{check.label}</span> : null}
                <span className="cai-muted health-detail">{check.detail}</span>
                <span className="health-score-num">score {check.score}</span>
                <span className="health-score-num">{countText}</span>
                {check.problems.length > 0 ? (
                  <button
                    type="button"
                    className="cai-button"
                    aria-expanded={isOpen}
                    aria-controls={`problems-${check.id}`}
                    aria-label={`${isOpen ? "Hide" : "Show"} problems for ${check.title}`}
                    onClick={() => setOpenIds((current) => ({ ...current, [check.id]: !current[check.id] }))}
                  >
                    {isOpen ? "Hide problems" : "Show problems"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="cai-button"
                  aria-label={`Show ${check.title} in Problems`}
                  onClick={() => (onShowInProblems ? onShowInProblems(check.id) : showProblems(check.id))}
                >
                  Show in Problems
                </button>
              </div>
              {isOpen ? (
                <ul className="health-problems" id={`problems-${check.id}`} aria-label={`Problems for ${check.title}`}>
                  {check.problems.map((problem) => (
                    <li key={problem.text}>
                      <button type="button" className="cai-row health-problem" disabled={problem.target === null} onClick={() => openTarget(onOpen, problem.target)}>
                        {problem.text}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </div>
      </section>
    </Page>
  );
}

export default View;
