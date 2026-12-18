// Ingest operations: the change run (FEAT-013), ignoring an item (FEAT-021), scan, plan and apply
// (FEAT-023) and folder graduation (FEAT-030). Batches, the inbox and extraction have their own files.
import { bool, int, list, nullableStr, object, str, type JsonSchema } from "../schema.ts";
import type { Operation } from "../types.ts";
import { nodeId, QUEUED_FIELDS, USER_ASKS, USER_ASKS_DECIDE } from "./common.ts";

/** The report of one ingestion run (FEAT-013). */
const INGEST_REPORT: JsonSchema = {
  type: "object",
  required: ["mode", "full", "added", "updated", "renamed", "archived", "needs_text", "relinked", "unlinked", "entities_created", "edges_added", "edges_closed", "chunks", "embedded", "findings"],
  properties: {
    mode: { type: "string", enum: ["git", "hash"] },
    full: bool,
    added: list(str),
    updated: list(str),
    renamed: list(object({ from: str, to: str })),
    archived: list(str),
    needs_text: list(str),
    relinked: list(str),
    unlinked: list(str),
    entities_created: list(str),
    edges_added: { type: "integer" },
    edges_closed: { type: "integer" },
    chunks: { type: "integer" },
    embedded: bool,
    findings: list(object({ path: str, severity: { type: "string", enum: ["error", "warning"] }, rule: str, message: str })),
    proposed: { type: "array", items: str, description: "An agent's batch run only (FEAT-075): the edges, link retires, role changes and entities it filed in the review queue." },
    review_batch: { type: "string", description: "An agent's batch run that filed proposals: its review run. The review queue lists it as one batch (in parts when it is large)." },
    not_applied: {
      type: "array",
      items: object({ path: str, to: str, edge_id: str, reason: str }),
      description: "An agent's batch run only: link changes it did not propose (a deleted note, a change a person rejected, a change the edge rules refused), with the reason.",
    },
  },
};

const anyValue: JsonSchema = {};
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

const paths: JsonSchema = {
  type: "array",
  items: { type: "string" },
  description: "Vault paths of single notes. When given, only these notes are selected, inside the folder if one is given too.",
};

const scanBody = object({ folder, paths }, []);
const planBody = object({ folder, paths }, []);
const applyBody = object(
  {
    folder,
    paths,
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

/** The most notes one `run_ingest` call re-reads by path (FEAT-075). */
export const MAX_INGEST_PATHS = 100;

export const ingestOperations: Operation[] = [
  {
    id: "ingest.run",
    method: "POST",
    path: "/ingest/run",
    summary:
      "Run the vault change check and ingest what changed; full re-reads every file (FEAT-013). paths re-reads only the listed notes and leaves the change cursor where it is. An agent's run files its note link changes and new entities as one review batch, unless it sets direct and ingest.run is at notify or auto (FEAT-075).",
    body: object(
      {
        full: { type: "boolean", default: false, description: "Re-read every file instead of only the changes. Not together with paths." },
        paths: {
          type: "array",
          items: { type: "string", minLength: 1 },
          minItems: 1,
          maxItems: MAX_INGEST_PATHS,
          description:
            "Vault-relative paths of the notes to re-read, for example org/teams/harbour-ops.md. Only these files are read, and the change cursor stays, so the next change check still finds every other change. A path outside the vault or in an excluded folder is refused. A path that is not a file is reported as a finding, and no note is archived.",
        },
        direct: {
          type: "boolean",
          default: false,
          description:
            "Agents only. True writes the graph changes as a person's ingest does, instead of as one review batch. Set it only when the user explicitly asks for direct graph writes. It needs ingest.run at notify or auto; at propose the run files the batch.",
        },
      },
      [],
    ),
    response: object(
      {
        ingest: INGEST_REPORT,
        mode: { type: "string", enum: ["batch", "direct"], description: "batch: note link changes and new entities wait in review (an agent's default). direct: they apply at once." },
        decision: object({ class: str, level: str, reason: str }),
      },
      ["ingest", "mode"],
    ),
    tool: {
      name: "run_ingest",
      description:
        "Re-read vault notes into the graph after you edit their text. Set paths to the notes you edited; only those files are read. Without paths, the run reads every change since the last ingest. The note text, chunks and vectors are indexed at once. New note links, new entities, link retires and role changes wait in the review queue as one batch (review_batch in the answer); a later ingest does not apply them. A deleted note and a change a person rejected are not applied; the answer lists them in not_applied, with the reason. Set direct to true only when the user explicitly asks for direct graph writes. Do not edit entity_id or related_entity_ids to change links: propose link changes in the graph instead.",
      readOnly: false,
    },
    actionClass: "ingest.run",
    // FEAT-075: the handler checks the level itself, because at propose an agent's run still files its batch.
    gatesItems: true,
  },
  {
    id: "ingest.last",
    method: "GET",
    path: "/ingest/run",
    summary: "The last ingestion run: its report or its error, and when it finished (FEAT-013).",
    response: object({ ingest: { type: ["object", "null"], required: ["finished_at"] } }),
  },
  {
    id: "ingest.decide",
    method: "POST",
    path: "/ingest/items/{id}/decide",
    summary: "Ignore one ingest item. A user call sets props.ignored on the generic note. An agent call is queued (FEAT-021).",
    pathParams: { id: nodeId },
    body: object(
      {
        decision: {
          type: "string",
          enum: ["ignore"],
          description: "Ignore this note. Confirm, reject, merge and reassign are not accepted yet.",
        },
      },
      ["decision"],
    ),
    response: object({ id: str, ignored: bool, ...QUEUED_FIELDS }, []),
    tool: {
      name: "decide_ingest_item",
      description:
        `Ignore one note. A user call sets props.ignored to true on the generic note. An agent call is queued and leaves that mark unchanged. Confirm, reject, merge and reassign are not accepted yet. ${USER_ASKS_DECIDE}`,
      readOnly: false,
    },
    actionClass: "review.decide",
    agentHold: "An agent ignore waits until 01 names a class for it.",
  },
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
      description: `Apply a folder plan. The default is a dry run. A write follows the ingest.apply gate. At auto, items whose classifier score is at or above classifier.auto_apply_score are filed and the rest are queued. A core edge is always a proposal. ${USER_ASKS}`,
      readOnly: false,
    },
    actionClass: "ingest.apply",
    gatesItems: true,
  },
  {
    id: "ingest.folders.graduate",
    method: "POST",
    path: "/ingest/folders/graduate",
    summary:
      "Graduate a vault folder to enforced validation once its coverage meets ingest.coverage_target (FEAT-030), or undo that. A dry run by default: it answers the validation.enforced_folders diff and writes nothing. Users only.",
    body: object(
      {
        folder: { type: "string", minLength: 1, description: "Vault folder, relative to the vault root." },
        dry_run: { type: "boolean", default: true, description: "Answer the settings diff without writing." },
        undo: { type: "boolean", default: false, description: "Remove the folder from enforced validation instead." },
      },
      ["folder"],
    ),
    response: object(
      {
        folder: str,
        dry_run: { type: "boolean" },
        undo: { type: "boolean" },
        diff: { ...list(str), description: "Lines of the workspace.yaml change to validation.enforced_folders." },
        enforced_folders: { ...list(str), description: "The setting after the change." },
        coverage: { type: ["number", "null"] },
      },
      ["folder", "dry_run", "undo", "diff", "enforced_folders", "coverage"],
    ),
  },
];
