// The health operation (FEAT-050; 01 · Keep quality visible: health checks; 05: agents get a
// health tool). Read-only: a failing check never blocks reading.
import type { JsonSchema } from "./schema.ts";
import type { Operation } from "./operations.ts";

const str: JsonSchema = { type: "string" };
const nullableStr: JsonSchema = { type: ["string", "null"] };
const int: JsonSchema = { type: "integer" };
const score: JsonSchema = { type: "integer", minimum: 0, maximum: 100 };
const band: JsonSchema = { type: "string", enum: ["ok", "warn", "fail"] };
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });
const object = (properties: Record<string, JsonSchema>, required: string[] = Object.keys(properties)): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const TARGET: JsonSchema = {
  type: ["object", "null"],
  properties: { kind: { type: "string", enum: ["node", "viewpoint"] }, id: str },
  required: ["kind", "id"],
  additionalProperties: false,
};

const PROBLEM: JsonSchema = object({ text: str, target: TARGET, domain: nullableStr, type: nullableStr });

const CHECK: JsonSchema = object({
  id: str,
  title: str,
  detail: str,
  label: nullableStr,
  score,
  band,
  weight: { type: "number", minimum: 0 },
  count: { ...int, description: "Subjects with a problem." },
  total: { ...int, description: "Subjects measured. A check with none scores 100." },
  problems: { ...list(PROBLEM), description: "The first 50 problems; count has the full number." },
});

const ROW: JsonSchema = object({ id: str, label: str, score, band });

export const HEALTH_REPORT: JsonSchema = object({
  checked_at: str,
  domain: nullableStr,
  score,
  band,
  counts: object({ core_nodes: int, confirmed_edges: int, working_items: int }),
  checks: list(CHECK),
  by_domain: list(ROW),
  by_type: list(ROW),
  trend: { ...list(object({ date: str, score })), description: "One point per day with a snapshot, oldest first, at most 30." },
});

export const healthOperations: Operation[] = [
  {
    id: "health.get",
    method: "GET",
    path: "/health",
    summary: "Run the health checks: a score, band and problems per check, the weighted overall score, scores by domain and type, and the 30-day trend (FEAT-050).",
    query: { domain: { type: "string", minLength: 1, description: "Cut the report to one domain." } },
    response: HEALTH_REPORT,
    tool: {
      name: "get_health",
      description:
        "Check the quality of the knowledge graph: note coverage and placement, front matter and reference validity, expectations, orphan nodes, edges without evidence or below the trusted confidence, stale notes, broken source links and duplicates. Each check has a score from 0 to 100, a band (ok, warn, fail) and its problems with the node to open. Give domain to cut it to one domain. Use it to find what to fix or to review next.",
      readOnly: true,
    },
  },
];
