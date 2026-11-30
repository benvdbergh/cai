// FEAT-023 operations. caid registers them with feat023Handlers when the integrator wires the routes.
// They stay out of OPERATIONS until that wiring, so this slice does not change the live registry.
import type { JsonSchema } from "./schema.ts";
import type { Operation } from "./operations.ts";

const str: JsonSchema = { type: "string" };
const nullableStr: JsonSchema = { type: ["string", "null"] };
const bool: JsonSchema = { type: "boolean" };
const int: JsonSchema = { type: "integer" };
const anyValue: JsonSchema = {};

const object = (properties: Record<string, JsonSchema>, required: string[] = Object.keys(properties), extra: Partial<JsonSchema> = {}): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
  ...extra,
});
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });

const confidence: JsonSchema = { type: "number", minimum: 0, maximum: 1 };
const scored = (value: JsonSchema): JsonSchema => object({ value, confidence, evidence: list(str), method: str });
const counts = object({ linked: int, planned: int, review: int });
const countMap: JsonSchema = { type: "object", additionalProperties: counts };

const scanNote = object(
  {
    path: str,
    folder: str,
    parseable: bool,
    has_front_matter: bool,
    missing_keys: list(str),
    legacy_aliases: list(str),
    entity_id: nullableStr,
    template_tags: list(str),
    title: str,
    summary: str,
    front_matter: { type: ["object", "null"] },
    front_matter_error: str,
  },
  ["path", "folder", "parseable", "has_front_matter", "missing_keys", "legacy_aliases", "entity_id", "template_tags", "title", "front_matter"],
);

const change = object({ op: { type: "string", enum: ["add", "remove"] }, key: str, from: anyValue, to: anyValue }, ["op", "key"]);

const link = object({
  role: { type: "string", enum: ["primary", "supporting"] },
  to: str,
  relation: { type: "string", enum: ["DESCRIBES"] },
  cross_domain: bool,
  confidence,
  evidence: list(str),
  method: str,
});

const planNote = object({
  path: str,
  folder: str,
  status: { type: "string", enum: ["linked", "planned", "review", "hub", "ignored"] },
  ambiguous: bool,
  review_reasons: list(str),
  domain: scored(nullableStr),
  type: scored(nullableStr),
  placement: scored(str),
  links: list(link),
  diff: list(change),
  front_matter: { type: "object" },
  entity_id: nullableStr,
});

const planReport = object({
  dry_run: { type: "boolean", enum: [true] },
  notes: list(planNote),
  review: list(str),
  counts: object({ by_folder: countMap, by_domain: countMap }),
});

const batch = object({
  id: str,
  files: list(str),
  commit: { type: ["string", "null"] },
  createdAt: str,
});

const folder: JsonSchema = {
  type: "string",
  description: "A vault folder. The folder includes its subfolders. Omit it for the whole vault.",
};

const scanBody = object({ folder }, []);
const planBody = object({ folder }, []);
const applyBody = object(
  {
    folder,
    dry_run: {
      type: "boolean",
      default: true,
      description: "When true, or when omitted, write nothing. False runs the ingest.apply gate.",
    },
  },
  [],
);

const applyResponse = object(
  {
    dry_run: bool,
    applied: bool,
    held: str,
    plan: planReport,
    batch: { type: ["object", "null"], properties: batch.properties, required: batch.required, additionalProperties: false },
    written: list(str),
    notes_created: list(str),
    entities_created: list(str),
    links_created: int,
    link_findings: list(object({ path: str, to: str, reason: str })),
    queued: list(str),
  },
  ["dry_run", "applied", "plan", "batch", "written", "notes_created", "entities_created", "links_created", "link_findings", "queued"],
);

/** Cold-start operations (FEAT-023). Merge them into the registry with their handlers. */
export const feat023Operations: Operation[] = [
  {
    id: "ingest.scan",
    method: "POST",
    path: "/ingest/scan",
    summary: "Inventory every in-scope note. Excluded folders are skipped. The call writes nothing.",
    body: scanBody,
    response: object({ scan: object({ notes: list(scanNote), needs_text: list(str) }) }),
    readOnly: true,
  },
  {
    id: "ingest.plan",
    method: "POST",
    path: "/ingest/plan",
    summary: "Propose a domain, type, placement, front matter and links for each note. The plan is a dry run.",
    body: planBody,
    response: object({ plan: planReport }),
    tool: {
      name: "ingest_plan",
      description: "Plan vault notes. Return a dry-run diff with a domain, type, placement and links. Write nothing.",
      readOnly: true,
    },
  },
  {
    id: "ingest.apply",
    method: "POST",
    path: "/ingest/apply",
    summary: "Apply one folder of the plan. The default is a dry run. A write follows the ingest.apply gate.",
    body: applyBody,
    response: applyResponse,
    tool: {
      name: "ingest_apply",
      description: "Apply a folder plan. The default is a dry run. A write follows the ingest.apply gate. At auto, items at or above confidence.auto are applied and the rest are queued.",
      readOnly: false,
    },
    actionClass: "ingest.apply",
    gatesItems: true,
  },
];
