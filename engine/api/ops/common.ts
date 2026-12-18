// Schema pieces that more than one component's operations use.
import { bool, list, object, str, type JsonSchema } from "../schema.ts";

export const kind: JsonSchema = { type: "string", enum: ["entity", "note", "source"] };
export const layer: JsonSchema = { type: "string", enum: ["core", "working"] };
export const state: JsonSchema = { type: ["string", "null"], enum: ["baseline", "target", null] };
export const nodeId: JsonSchema = { type: "string", minLength: 1, description: "A node ID, for example a prefixed entity ID or NOTE-…" };
/** The node ID of the Studio operations (working list and archive, retire). */
export const studioNodeId: JsonSchema = { type: "string", minLength: 1, description: "A node ID, for example a prefixed entity ID or MEM-…" };
export const includeWorking: JsonSchema = { type: "boolean", default: false, description: "Also return working-layer items." };
export const includeTarget: JsonSchema = { type: "boolean", default: false, description: "Also return target-state nodes and edges." };
export const confidence: JsonSchema = { type: "number", minimum: 0, maximum: 1 };
export const evidence: JsonSchema = { ...list({ type: "string", minLength: 1 }), description: "References that justify it: vault file paths, source locators, NOTE- and SRC- node IDs, or session IDs." };

/**
 * Agents propose by default (D64, FEAT-073). Tools that can write the core directly end their description with one
 * of these sentences, so an agent calls them only when the user asks. The autonomy level still decides.
 */
export const USER_ASKS = "Agents: call this only when the user asks for a direct write; otherwise file the change as a proposal with propose_change_set or propose_change.";
/** The D64 sentence for a tool that decides review items: an agent does not decide its own proposals. */
export const USER_ASKS_DECIDE = "Agents: call this only when the user asks you to decide, and never decide your own proposals unless the user asks; file changes with propose_change_set or propose_change.";
/** The D64 sentence for retire_node, which has no proposal form. */
export const USER_ASKS_RETIRE = "Agents: call this only when the user asks you to retire the entity; otherwise tell the user, because propose_change_set and propose_change cannot retire an entity.";

/** An autonomy decision that held a write back (FEAT-006): the write waits for a person. */
export const QUEUED_FIELDS: Record<string, JsonSchema> = {
  status: { type: "string", enum: ["queued"] },
  decision: object({ class: str, level: str, reason: str }),
};

/** Note links a write made current or closed, written back to the note's front matter (03 · Front matter, D18). */
export const FRONT_MATTER_WRITES: JsonSchema = {
  ...list(
    object(
      {
        edge_id: str,
        path: { ...str, description: "The note's vault path." },
        to: str,
        role: { type: "string", enum: ["primary", "supporting"], description: "primary writes entity_id; supporting adds to related_entity_ids." },
        change: {
          type: "string",
          enum: ["declare", "remove"],
          description: "declare: the link is current; its entity ID goes under the key of its role. remove: the link was closed; its entity ID leaves the front matter unless another current link to it remains.",
        },
        outcome: { type: "string", enum: ["written", "unchanged", "skipped"] },
        reason: str,
      },
      ["edge_id", "path", "to", "role", "change", "outcome"],
    ),
  ),
  description: "Note links this call made current or closed, and how each was written back to its note's front matter.",
};

/** The outcome of one reconciled edge (FEAT-010, FEAT-060), or a queued decision. `queued` means it is stored as a proposal. */
export const EDGE_RESULT: JsonSchema = object(
  {
    outcome: { type: "string", enum: ["add", "update", "supersede", "ignore", "dropped", "refused"] },
    edge_id: str,
    queued: bool,
    superseded: list(str),
    pending_supersede: str,
    proposes: { ...str, description: "The current edge a proposed change names (FEAT-060)." },
    finding: object({ severity: { type: "string", enum: ["warning", "error"] }, rule: str, message: str }),
    reason: str,
    ...QUEUED_FIELDS,
  },
  [],
);
