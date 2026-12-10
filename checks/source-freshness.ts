// Source freshness (01 · Health checks: connector sync age). A source that a connector syncs
// (it has a last sync time) was synced within `health.thresholds.sync_max_days`. Link-only
// sources are never synced and are not measured.
import { ageInDays, nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";

export const sourceFreshness: HealthCheckDef = {
  id: "source-freshness",
  title: "Source freshness",
  detail: "Synced sources whose last sync is older than the sync limit.",
  group: "freshness",
  run(ctx) {
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    for (const s of ctx.sources) {
      const synced = typeof s.props.last_synced === "string" ? s.props.last_synced : undefined;
      if (!synced) continue;
      subjects.push({ key: s.id, domain: s.domain });
      const age = ageInDays(synced, ctx.now);
      if (age === undefined || age > ctx.settings.syncMaxDays) {
        problems.push({ key: s.id, text: `${s.id} (${String(s.props.source_kind ?? "source")}) last synced ${synced.slice(0, 10)}.`, target: nodeTarget(s.id) });
      }
    }
    return { subjects, problems };
  },
};
