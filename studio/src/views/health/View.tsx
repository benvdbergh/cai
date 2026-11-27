import { useState, type ReactElement } from "react";
import { EmptyState, ErrorState, LoadingState } from "../../ui/states.tsx";
import { healthFixture } from "./fixture.ts";
import { changeSincePreviousDay, overallScore, topProblems } from "./score.ts";
import type { HealthSnapshot, OpenTarget, ViewProps } from "./types.ts";
import "./health.css";

function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

function openTarget(onOpen: ViewProps["onOpen"], target: OpenTarget): void {
  onOpen?.(target);
}

export function View({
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
  const data = snapshot === undefined ? healthFixture : snapshot;
  if (data === null || data.checks.length === 0) {
    return <EmptyState title="No health snapshot" detail="The view has no checks to show." />;
  }
  return <HealthOverview snapshot={data} onOpen={onOpen} onShowInProblems={onShowInProblems} />;
}

function HealthOverview({
  snapshot,
  onOpen,
  onShowInProblems,
}: {
  snapshot: HealthSnapshot;
  onOpen?: ViewProps["onOpen"];
  onShowInProblems?: ViewProps["onShowInProblems"];
}): ReactElement {
  const [lens, setLens] = useState<"type" | "domain">("domain");
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const score = overallScore(snapshot.checks);
  const rows = lens === "type" ? snapshot.byType : snapshot.byDomain;
  const problems = topProblems(snapshot.checks, 10);

  return (
    <section className="health cai-shell" aria-label="Health overview">
      <h1>Health overview</h1>
      <div className="health-head">
        <div className="health-score-card">
          <div className="cai-muted">Workspace score</div>
          <div className="health-score" aria-label="Workspace score">
            {score}
            <span className="cai-muted">/100</span>
          </div>
          <div>{changeSincePreviousDay(snapshot.trend)}</div>
          <div className="cai-muted">Last check {snapshot.lastCheck}</div>
        </div>
        <div className="health-kpis">
          <div className="health-kpi">
            <div className="cai-muted">Core nodes</div>
            <strong aria-label="Core nodes">{formatCount(snapshot.coreNodes)}</strong>
          </div>
          <div className="health-kpi">
            <div className="cai-muted">Confirmed edges</div>
            <strong aria-label="Confirmed edges">{formatCount(snapshot.confirmedEdges)}</strong>
          </div>
          <div className="health-kpi">
            <div className="cai-muted">Working items</div>
            <strong aria-label="Working items">{formatCount(snapshot.workingItems)}</strong>
          </div>
        </div>
      </div>

      <div className="health-lenses">
        <h2>Score breakdown</h2>
        <div className="health-lens-group" role="group" aria-label="Score breakdown">
          <button
            type="button"
            className={lens === "type" ? "cai-button-primary" : "cai-button"}
            aria-pressed={lens === "type"}
            onClick={() => setLens("type")}
          >
            By type
          </button>
          <button
            type="button"
            className={lens === "domain" ? "cai-button-primary" : "cai-button"}
            aria-pressed={lens === "domain"}
            onClick={() => setLens("domain")}
          >
            By domain
          </button>
        </div>
      </div>
      <div className="cai-list">
        {rows.map((row) => (
          <div key={row.label} className={`cai-row health-check cai-band-${row.band}`}>
            <span className="health-title">{row.label}</span>
            <span className="health-bar-track">
              <span className={`health-bar-fill cai-band-${row.band}`} style={{ width: `${row.score}%` }} />
            </span>
            <span className="health-score-num">{row.score}</span>
          </div>
        ))}
      </div>

      <div className="health-split">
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
        <div className="health-panel">
          <h2>Top problems</h2>
          <ul className="cai-list" aria-label="Top problems">
            {problems.map((problem) => (
              <li key={problem.text}>
                <button type="button" className="cai-row health-jump" onClick={() => openTarget(onOpen, problem.target)}>
                  <span className={`cai-band-${problem.band}`}>{problem.band}</span>
                  <span>{problem.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h2>Checks</h2>
      <div className="cai-list">
        {snapshot.checks.map((check) => {
          const isOpen = openIds[check.id] === true;
          const countText = check.label ? `${check.count} ${check.label}` : `${check.count} found`;
          return (
            <div key={check.id}>
              <div className={`cai-row health-check cai-band-${check.band}`} data-check={check.id} data-band={check.band}>
                <span className={`cai-band-${check.band}`}>{check.band}</span>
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
                  onClick={() => onShowInProblems?.(check.id)}
                >
                  Show in Problems
                </button>
              </div>
              {isOpen ? (
                <ul className="health-problems" id={`problems-${check.id}`} aria-label={`Problems for ${check.title}`}>
                  {check.problems.map((problem) => (
                    <li key={problem.text}>
                      <button type="button" className="cai-row health-problem" onClick={() => openTarget(onOpen, problem.target)}>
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
  );
}

export default View;
