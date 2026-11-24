// Inbox classification operations (FEAT-029). Not in the registry until the integrator adds them.
// GET /ingest/items lists watched files. POST /ingest/items writes pasted text, then lists.
import type { JsonSchema } from "./schema.ts";
import type { Operation } from "./operations.ts";

const str: JsonSchema = { type: "string" };
const list = (items: JsonSchema): JsonSchema => ({ type: "array", items });
const object = (properties: Record<string, JsonSchema>, required: string[] = Object.keys(properties)): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const ITEM: JsonSchema = object({
  path: { ...str, description: "Vault path of the file, relative to the vault root." },
  domain: { ...str, description: "Domain the classifier proposes." },
  type: { ...str, description: "Type the classifier proposes." },
  folder: { ...str, description: "Folder the classifier proposes. The file stays where it is." },
  entity: { ...str, description: "Entity the classifier proposes." },
  confidence: { type: "number", minimum: 0, maximum: 1 },
  evidence: list({ type: "string", minLength: 1 }),
});

const LIST: JsonSchema = object({
  items: { ...list(ITEM), description: "Inbox items, highest confidence first." },
});

/** Operations for FEAT-029. Add them to `OPERATIONS` when the routes are wired. */
export const feat029Operations: Operation[] = [
  {
    id: "ingest.items.list",
    method: "GET",
    path: "/ingest/items",
    summary: "List text files in the watched inbox folders, ranked by classifier confidence (FEAT-029).",
    response: LIST,
    tool: {
      name: "list_ingest_items",
      description:
        "List text files in the watched inbox folders. Each item shows domain, type, folder, entity, confidence and evidence from the classifier. The tool does not move files.",
      readOnly: true,
    },
  },
  {
    id: "ingest.items.paste",
    method: "POST",
    path: "/ingest/items",
    summary: "Write pasted text as a new markdown file in the first watched folder, then list the inbox (FEAT-029).",
    body: object(
      {
        text: { type: "string", minLength: 1, description: "Pasted note text. The file stores this text." },
      },
      ["text"],
    ),
    response: LIST,
  },
];
