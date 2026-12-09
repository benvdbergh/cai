// Extraction routing operation (FEAT-049; 01 · Where extracted content goes).
// POST /ingest/extract reads one vault note, extracts its items and routes them.
import type { JsonSchema } from "./schema.ts";
import type { Operation } from "./operations.ts";

const str: JsonSchema = { type: "string" };
const nullableStr: JsonSchema = { type: ["string", "null"] };
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });
const object = (properties: Record<string, JsonSchema>, required: string[] = Object.keys(properties)): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const ROUTED_ITEM: JsonSchema = object({
  kind: { type: "string", enum: ["decision", "entity", "action"] },
  text: str,
  confidence: { type: "number", minimum: 0, maximum: 1 },
  destination: { type: "string", enum: ["core-review", "target", "working"], description: "Where 01 sends this kind of item." },
  heading_path: list(str),
  route: {
    type: "string",
    enum: ["linked", "working", "review", "core"],
    description: "linked: an existing core entity. working: a working item. review: a promotion proposal in the review queue. core: promoted by autonomy.",
  },
  node_id: { ...nullableStr, description: "The node the item is now. Null in a dry run for a new node." },
  type: { ...nullableStr, description: "The proposed core type." },
  state: { type: ["string", "null"], enum: ["baseline", "target", null] },
  reason: str,
});

const SOURCE: JsonSchema = {
  type: ["object", "null"],
  properties: { sender: str, date: str, subject: str },
  additionalProperties: false,
};

/** Operations for FEAT-049. */
export const feat049Operations: Operation[] = [
  {
    id: "ingest.extract",
    method: "POST",
    path: "/ingest/extract",
    summary: "Extract decisions, entities and actions from one vault note and route them to the core, the working layer or the review queue (FEAT-049).",
    body: object(
      {
        path: { type: "string", minLength: 1, description: "Vault path of the note, relative to the vault root." },
        dry_run: { type: "boolean", default: false, description: "Show the routes and write nothing." },
      },
      ["path"],
    ),
    response: object(
      {
        path: str,
        excluded: { type: "boolean" },
        source: SOURCE,
        dry_run: { type: "boolean" },
        items: list(ROUTED_ITEM),
        status: { type: "string", enum: ["queued"] },
        decision: object({ class: str, level: str, reason: str }),
      },
      [],
    ),
    tool: {
      name: "extract_note",
      description:
        "Extract decisions, named entities and follow-up actions from one meeting note or saved email in the vault, and route them: actions and loose decisions become working items, a name that matches a core entity is linked, a new entity or a planned item waits in the review queue as a promotion proposal. Set dry_run to see the routes first. The note file is not changed.",
      readOnly: false,
      destructive: false,
    },
    actionClass: "working.write",
    gatesItems: true,
  },
];
