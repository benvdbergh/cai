// Health checks (FEAT-050). The built-in checks live in checks/, one file each.
export { ageInDays, inScopeNotes, isLive, loadContext, namesOf, nodeSubject, nodeTarget } from "./context.ts";
/** Kept for workspace checks: a vault path is the folder or inside it (engine/paths.ts). */
export { withinFolder as within } from "../paths.ts";
export { baselineEntities, evaluateExpectations, type ExpectationResult } from "./expectations.ts";
export { type Expectation, loadExpectations, loadViewpoints, type SavedViewpoint } from "./model-files.ts";
export { CHECK_IDS, HealthError, type HealthRunOptions, PROBLEM_LIMIT, runHealthChecks } from "./run.ts";
export { type BandThresholds, bandOf, DEFAULT_HEALTH_SETTINGS, HealthConfigError, type HealthSettings, readHealthSettings, thresholdsFor } from "./settings.ts";
export { type HealthSnapshot, readTrend, snapshotDir, TREND_DAYS, writeSnapshot } from "./snapshots.ts";
export type * from "./types.ts";
