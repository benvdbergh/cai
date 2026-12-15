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
export const evidence: JsonSchema = { ...list({ type: "string", minLength: 1 }), description: "References that justify it: vault file paths, source locators or session IDs." };

/** An autonomy decision that held a write back (FEAT-006): the write waits for a person. */
export const QUEUED_FIELDS: Record<string, JsonSchema> = {
  status: { type: "string", enum: ["queued"] },
  decision: object({ class: str, level: str, reason: str }),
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
