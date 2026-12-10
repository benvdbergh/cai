// Front matter validity (01 · Health checks; 03 · Validation tiers). Tier 1 notes (entity notes,
// with an entity_id) are checked for the Tier 1 errors: a missing required field, a wrong prefix
// and an entity_id two notes declare. A dangling entity_id is the Dangling references check.
import { nodeTarget } from "../engine/health/context.ts";
import type { HealthCheckDef, Problem, Subject } from "../engine/health/types.ts";
import { REQUIRED_KEYS } from "../engine/ingest/ingest.ts";

const STATUSES = new Set(["draft", "active", "deprecated", "archived"]);

export const frontMatterValidity: HealthCheckDef = {
  id: "front-matter-validity",
  title: "Front matter validity",
  detail: "Share of Tier 1 notes that pass validation.",
  group: "validity",
  run(ctx) {
    const tier1 = ctx.notes.filter((n) => !n.archived && !n.excluded && n.frontMatter && n.frontMatter.entity_id !== undefined);
    const claimed = new Map<string, string[]>();
    for (const n of tier1) {
      const id = typeof n.frontMatter!.entity_id === "string" ? n.frontMatter!.entity_id.trim() : "";
      if (id !== "") claimed.set(id, [...(claimed.get(id) ?? []), n.path]);
    }
    const subjects: Subject[] = [];
    const problems: Problem[] = [];
    for (const n of tier1) {
      const fm = n.frontMatter!;
      subjects.push({ key: n.node.id, domain: n.node.domain });
      const add = (text: string) => problems.push({ key: n.node.id, text: `${n.path}: ${text}`, target: nodeTarget(n.node.id) });
      const missing = REQUIRED_KEYS.filter((k) => fm[k] === undefined || fm[k] === null || fm[k] === "");
      if (missing.length > 0) add(`missing required front matter: ${missing.join(", ")}.`);
      if (fm.status !== undefined && !STATUSES.has(String(fm.status))) add(`status "${String(fm.status)}" is not draft, active, deprecated or archived.`);
      const id = typeof fm.entity_id === "string" ? fm.entity_id.trim() : "";
      if (id === "") {
        add("entity_id must be an ID string.");
        continue;
      }
      if (!ctx.model.types.some((t) => id.startsWith(`${t.prefix}-`))) add(`entity_id ${id} has no prefix of a type in the model.`);
      const holders = claimed.get(id) ?? [];
      if (holders.length > 1) add(`entity_id ${id} is also declared by ${holders.filter((p) => p !== n.path).join(", ")}.`);
    }
    return { subjects, problems };
  },
};
