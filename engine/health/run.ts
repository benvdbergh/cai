// The health check runner (FEAT-050; 01 · Keep quality visible: health checks). Runs every check
// over one loaded context, scores it, bands it with `health.thresholds`, weighs it into the
// overall score with `health.weights`, and cuts the result per domain and per type.
// It only reads; the one thing it may write is the day's snapshot in `.state/health/`.
import { BUILTIN_CHECKS } from "../../checks/index.ts";
import { type GraphSettings, meetsMinimum } from "../graph/settings.ts";
import type { ModelLoadResult } from "../model/load.ts";
import type { Store } from "../store/index.ts";
import { isLive, loadContext } from "./context.ts";
import { bandOf, type HealthSettings, thresholdsFor } from "./settings.ts";
import { readTrend, writeSnapshot } from "./snapshots.ts";
import type { CheckOutcome, CheckResult, HealthCheckDef, HealthProblem, HealthReport, ScoreRow, Subject } from "./types.ts";
import { EngineError } from "../errors.ts";

/** At most this many problems are listed per check; `count` has the full number. */
export const PROBLEM_LIMIT = 50;

export class HealthError extends EngineError<"unknown-domain"> {
  constructor(code: "unknown-domain", message: string) {
    super(code, message, "bad-param");
    this.name = "HealthError";
  }
}

export interface HealthRunOptions {
  store: Store;
  model: ModelLoadResult;
  workspaceDir: string;
  /** Parsed workspace.yaml. */
  workspace: unknown;
  graph: GraphSettings;
  settings: HealthSettings;
  /** Cut the report to one domain. */
  domain?: string;
  now?: Date;
  /** Write the day's snapshot (whole-workspace runs only). Default true. */
  snapshot?: boolean;
  /** The checks to run; the built-ins by default. */
  checks?: readonly HealthCheckDef[];
}

/** The ids of the built-in checks, for `readHealthSettings`. */
export const CHECK_IDS: readonly string[] = BUILTIN_CHECKS.map((c) => c.id);

interface Scored {
  def: HealthCheckDef;
  outcome: CheckOutcome;
}

/** Score of a population: the share of subjects without a problem, 0 to 100, rounded down so any problem shows. */
function scoreOf(subjects: Subject[], failing: Set<string>): number {
  if (subjects.length === 0) return 100;
  const bad = subjects.filter((s) => failing.has(s.key)).length;
  return Math.floor((100 * (subjects.length - bad)) / subjects.length);
}

function weightedMean(parts: { score: number; weight: number }[]): number {
  const total = parts.reduce((sum, p) => sum + p.weight, 0);
  return total === 0 ? 100 : Math.round(parts.reduce((sum, p) => sum + p.score * p.weight, 0) / total);
}

export async function runHealthChecks(options: HealthRunOptions): Promise<HealthReport> {
  const { model, settings } = options;
  if (options.domain !== undefined && !model.domains.some((d) => d.id === options.domain)) {
    throw new HealthError("unknown-domain", `There is no domain "${options.domain}" in the model.`);
  }
  const now = options.now ?? new Date();
  const ctx = await loadContext({ ...options, now });
  const defs = options.checks ?? BUILTIN_CHECKS;
  const weightOf = (id: string) => settings.weights[id] ?? 1;

  const scored: Scored[] = [];
  for (const def of defs) {
    let outcome: CheckOutcome;
    try {
      outcome = await def.run(ctx);
    } catch (e) {
      // A check that cannot run fails on its own; it never stops the others (or blocks reading).
      outcome = { subjects: [{ key: "check" }], problems: [{ key: "check", text: `The check could not run: ${(e as Error).message}` }] };
    }
    scored.push({ def, outcome });
  }

  const cut = (filter: (s: Subject) => boolean) =>
    scored.map(({ def, outcome }) => {
      const subjects = outcome.subjects.filter(filter);
      const keys = new Set(subjects.map((s) => s.key));
      const problems = outcome.problems.filter((p) => keys.has(p.key));
      return { def, subjects, problems, failing: new Set(problems.map((p) => p.key)) };
    });

  const scoreRow = (id: string, label: string, filter: (s: Subject) => boolean): ScoreRow | undefined => {
    const parts = cut(filter)
      .filter((c) => c.subjects.length > 0 && weightOf(c.def.id) > 0)
      .map((c) => ({ score: scoreOf(c.subjects, c.failing), weight: weightOf(c.def.id) }));
    if (parts.length === 0) return undefined;
    const score = weightedMean(parts);
    return { id, label, score, band: bandOf(score, settings.thresholds) };
  };

  const inDomain = (s: Subject) => options.domain === undefined || s.domain === options.domain;
  const checks: CheckResult[] = cut(inDomain).map(({ def, subjects, problems, failing }) => {
    const score = scoreOf(subjects, failing);
    const subjectOf = new Map(subjects.map((s) => [s.key, s]));
    const listed: HealthProblem[] = problems.slice(0, PROBLEM_LIMIT).map((p) => ({
      text: p.text,
      target: p.target ?? null,
      domain: subjectOf.get(p.key)?.domain ?? null,
      type: subjectOf.get(p.key)?.type ?? null,
    }));
    return {
      id: def.id,
      title: def.title,
      detail: def.detail,
      label: def.label ?? null,
      score,
      band: bandOf(score, thresholdsFor(settings, def.id, def.defaults)),
      weight: weightOf(def.id),
      count: failing.size,
      total: subjects.length,
      problems: listed,
    };
  });
  const score = weightedMean(checks.filter((c) => c.weight > 0));

  const byDomain = model.domains
    .filter((d) => options.domain === undefined || d.id === options.domain)
    .map((d) => scoreRow(d.id, d.title ?? d.id, (s) => s.domain === d.id))
    .filter((r): r is ScoreRow => r !== undefined);
  const byType = model.types
    .filter((t) => options.domain === undefined || t.domain === options.domain)
    .map((t) => scoreRow(t.name, t.label, (s) => s.type === t.name))
    .filter((r): r is ScoreRow => r !== undefined);

  const entities = ctx.entities.filter((n) => inDomain({ key: n.id, domain: n.domain }));
  const report: HealthReport = {
    checked_at: now.toISOString(),
    domain: options.domain ?? null,
    score,
    band: bandOf(score, settings.thresholds),
    counts: {
      core_nodes: entities.length,
      confirmed_edges: ctx.catalogEdges.filter((e) => meetsMinimum(e.confidence, ctx.graph.minimums.health) && inDomain({ key: e.id, domain: ctx.byId.get(e.from)?.domain ?? null })).length,
      working_items: ctx.working.filter((w) => isLive(w) && inDomain({ key: w.id, domain: w.domain })).length,
    },
    checks,
    by_domain: byDomain,
    by_type: byType,
    trend: [],
  };
  if (options.domain === undefined && options.snapshot !== false) writeSnapshot(ctx.workspaceDir, report);
  report.trend = readTrend(ctx.workspaceDir, options.domain);
  return report;
}
