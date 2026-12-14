// Generic edge model with confidence and reconciliation (FEAT-010; 03 · Confidence,
// Edge confidence and validity, Reconciliation outcomes; 04 · Ingestion pipeline step 5).
// Every engine write of an edge goes through proposeEdge, so the same rules hold for the
// classifier, connectors, agents (`set_edges`), promotion and realization.
import type { ModelLoadResult, Relation } from "../model/load.ts";
import { type Layer, type State, StoreError, type Store, type StoredEdge, type StoredNode } from "../store/index.ts";
import { mintId, union } from "./ids.ts";
import type { GraphSettings } from "./settings.ts";
import { EngineError, type ErrorCode } from "../errors.ts";

export interface EdgeProposal {
  /** A catalog relation, DESCRIBES or HAS_SOURCE for a core edge; a free-text phrase for a working edge. */
  type: string;
  from: string;
  to: string;
  /** Default core. */
  layer?: Layer;
  /** Core edges only; default baseline. */
  state?: State;
  confidence: number;
  evidence?: string[];
  created_by?: string;
  /** When the relation started to hold; default now. */
  valid_from?: string;
  props?: Record<string, unknown>;
  /** A person wrote it (front matter, the Studio): it may revive a rejected edge (03 · Front matter). */
  by_person?: boolean;
}

export type EdgeOutcome = "add" | "update" | "supersede" | "ignore" | "dropped" | "refused";

export interface CatalogFinding {
  severity: "warning" | "error";
  rule: "unknown-relation" | "endpoint-not-allowed" | "not-core" | "baseline-depends-on-target" | "missing-node";
  message: string;
}

export interface EdgeResult {
  outcome: EdgeOutcome;
  /** The edge written, updated or matched. */
  edge_id?: string;
  /** True when the edge is stored below `confidence.trusted`, so it waits in the review queue. */
  queued: boolean;
  /** Edges this one closed (supersede at or above `confidence.trusted`). */
  superseded: string[];
  /** The current edge a queued supersede would replace once a person accepts it. */
  pending_supersede?: string;
  finding?: CatalogFinding;
  reason: string;
}

export type EdgeErrorCode = "bad-proposal" | "bad-request" | "unknown-type" | "not-core" | "not-found" | "not-target" | "endpoint-is-target" | "not-current";

/** Each edge rule refusal as the API error caid answers with. */
const EDGE_API_CODES: Record<EdgeErrorCode, ErrorCode> = {
  "bad-proposal": "bad-param",
  "bad-request": "bad-param",
  "unknown-type": "bad-param",
  "not-core": "conflict",
  "not-found": "not-found",
  "not-target": "conflict",
  "endpoint-is-target": "conflict",
  "not-current": "conflict",
};

export class EdgeError extends EngineError<EdgeErrorCode> {
  constructor(code: EdgeErrorCode, message: string) {
    super(code, message, EDGE_API_CODES[code]);
    this.name = "EdgeError";
  }
}

const ENGINE_RELATIONS: Record<string, { from: "note" | "entity"; to: "entity" | "source" }> = {
  DESCRIBES: { from: "note", to: "entity" },
  HAS_SOURCE: { from: "entity", to: "source" },
};

/** The table a stored node lives in: its type for a core entity, Note or Source. */
function tableOf(n: StoredNode): string | undefined {
  if (n.layer === "working") return undefined;
  return n.kind === "note" ? "Note" : n.kind === "source" ? "Source" : n.type;
}

/** Catalog checks for a core edge (03 · Relations, Layers, Baseline and target). */
export function checkCoreEdge(
  model: ModelLoadResult,
  settings: GraphSettings,
  p: { type: string; state: State; confidence: number },
  from: StoredNode,
  to: StoredNode,
): CatalogFinding | undefined {
  const severity = p.confidence >= settings.trusted ? "error" : "warning";
  if (from.layer !== "core" || to.layer !== "core") {
    return { severity, rule: "not-core", message: `A core edge connects two core nodes; ${from.layer === "core" ? to.id : from.id} is working.` };
  }
  const engine = ENGINE_RELATIONS[p.type];
  if (engine) {
    if (from.kind !== engine.from || to.kind !== engine.to) {
      return { severity, rule: "endpoint-not-allowed", message: `${p.type} runs from a ${engine.from} to an ${engine.to}, not from ${from.kind} ${from.id} to ${to.kind} ${to.id}.` };
    }
  } else {
    const rel = model.relations.find((r) => r.type === p.type);
    if (!rel) return { severity, rule: "unknown-relation", message: `Relation "${p.type}" is not in the catalog; a missing relation is a model change.` };
    const ft = tableOf(from);
    const tt = tableOf(to);
    if (from.kind !== "entity" || to.kind !== "entity" || !rel.from.includes(ft!) || !rel.to.includes(tt!)) {
      return { severity, rule: "endpoint-not-allowed", message: `${p.type} allows ${rel.from.join(", ")} to ${rel.to.join(", ")}, not ${ft} to ${tt}.` };
    }
  }
  if (p.state === "baseline" && (from.state === "target" || to.state === "target")) {
    return { severity: "error", rule: "baseline-depends-on-target", message: `A baseline edge connects baseline nodes only; ${from.state === "target" ? from.id : to.id} is a target node.` };
  }
  return undefined;
}

function relationOf(model: ModelLoadResult, type: string): Relation | undefined {
  return model.relations.find((r) => r.type === type);
}

const isRejected = (e: StoredEdge) => e.status === "rejected";

/**
 * The edges a cardinality-one edge closes (03 · Supersede): every other current, non-rejected core
 * edge of the same type from the same node in the same state. Supersede, accept and realization use it.
 */
export async function currentRivals(store: Store, e: { id?: string; type: string; from: string; state: State }): Promise<StoredEdge[]> {
  const edges = await store.graph.findEdges({ from: e.from, type: e.type, layer: "core", state: e.state, current: true });
  return edges.filter((x) => x.id !== e.id && !isRejected(x));
}

function checkProposal(p: EdgeProposal): void {
  const bad = (m: string) => new EdgeError("bad-proposal", m);
  if (typeof p.type !== "string" || p.type.trim() === "") throw bad("An edge needs a type.");
  if (typeof p.from !== "string" || typeof p.to !== "string" || p.from === "" || p.to === "") throw bad("An edge needs from and to node IDs.");
  if (typeof p.confidence !== "number" || !(p.confidence >= 0 && p.confidence <= 1)) throw bad("An edge needs a confidence from 0 to 1.");
  if (p.layer !== undefined && p.layer !== "core" && p.layer !== "working") throw bad('layer must be "core" or "working".');
  if (p.state !== undefined && p.state !== "baseline" && p.state !== "target") throw bad('state must be "baseline" or "target".');
  if ((p.layer ?? "core") === "working" && p.state !== undefined) throw bad("Working edges have no state.");
  if (p.evidence !== undefined && (!Array.isArray(p.evidence) || !p.evidence.every((x) => typeof x === "string"))) throw bad("evidence must be a list of strings.");
}

/**
 * Compare one proposed edge with the graph and apply exactly one outcome (03 · Reconciliation
 * outcomes): add, update, supersede or ignore, after the confidence floor and the catalog checks.
 */
export async function proposeEdge(store: Store, model: ModelLoadResult, settings: GraphSettings, p: EdgeProposal): Promise<EdgeResult> {
  checkProposal(p);
  // One transaction: a supersede adds the new edge and closes the old one together.
  return store.graph.atomic(() => reconcile(store, model, settings, p));
}

async function reconcile(store: Store, model: ModelLoadResult, settings: GraphSettings, p: EdgeProposal): Promise<EdgeResult> {
  const layer: Layer = p.layer ?? "core";
  const state: State | undefined = layer === "core" ? (p.state ?? "baseline") : undefined;
  const none = { queued: false, superseded: [] as string[] };

  // 03 · Confidence: below the floor a core item is not created.
  if (layer === "core" && p.confidence < settings.floor) {
    return { ...none, outcome: "dropped", reason: `Confidence ${p.confidence} is below confidence.floor (${settings.floor}).` };
  }
  const ends = await store.graph.getNodes([p.from, p.to]);
  const from = ends.find((n) => n.id === p.from);
  const to = ends.find((n) => n.id === p.to);
  if (!from || !to) {
    const missing = !from ? p.from : p.to;
    return { ...none, outcome: "refused", finding: { severity: "error", rule: "missing-node", message: `Node "${missing}" does not exist.` }, reason: `Node "${missing}" does not exist.` };
  }
  if (layer === "core") {
    const finding = checkCoreEdge(model, settings, { type: p.type, state: state!, confidence: p.confidence }, from, to);
    if (finding) return { ...none, outcome: "refused", finding, reason: finding.message };
  }
  const queued = layer === "core" && p.confidence < settings.trusted;

  // Update or ignore: the same edge (type, endpoints, layer, state) is current.
  const same = (await store.graph.findEdges({ from: p.from, to: p.to, type: p.type, layer, state, current: true }))[0];
  if (same) {
    const evidence = union(same.evidence, p.evidence);
    if (isRejected(same)) {
      if (!p.by_person) return { ...none, outcome: "ignore", edge_id: same.id, reason: "A person rejected this edge; automated writes do not revive it." };
      // A person clears the rejection. Confidence follows the same rule as a current edge: keep the higher (FEAT-010 behaviour 4).
      const confidence = Math.max(same.confidence ?? 0, p.confidence);
      await store.graph.updateEdge(same.id, { status: null, confidence, evidence });
      return {
        ...none,
        outcome: "update",
        edge_id: same.id,
        queued: layer === "core" && confidence < settings.trusted,
        reason: "A person wrote the rejected edge again, so it is current again.",
      };
    }
    const current = same.confidence ?? 0;
    if (p.confidence <= current && evidence.length === same.evidence.length) {
      return { ...none, outcome: "ignore", edge_id: same.id, queued: layer === "core" && current < settings.trusted, reason: "An identical edge exists with equal or higher confidence." };
    }
    const confidence = Math.max(current, p.confidence);
    // Keep the value before a raise, so the review queue can show the change (FEAT-059).
    await store.graph.updateEdge(same.id, { confidence, evidence, ...(confidence > current && same.confidence !== null ? { props: { previous_confidence: current } } : {}) });
    return { ...none, outcome: "update", edge_id: same.id, queued: layer === "core" && confidence < settings.trusted, reason: "The edge exists; its evidence and confidence were updated." };
  }

  const id = mintId("EDG");
  const recorded = new Date().toISOString();
  const validFrom = p.valid_from ?? recorded;
  const write = (props?: Record<string, unknown>) =>
    store.graph.writeEdge({
      id,
      type: p.type,
      from: p.from,
      to: p.to,
      layer,
      state,
      confidence: p.confidence,
      evidence: p.evidence ?? [],
      created_by: p.created_by,
      valid_from: validFrom,
      recorded_at: recorded,
      props: { ...p.props, ...props },
    });

  // Supersede: cardinality one, and a different current edge from the same node in the same state.
  const rel = layer === "core" ? relationOf(model, p.type) : undefined;
  if (rel?.cardinality === "one") {
    const others = await currentRivals(store, { type: p.type, from: p.from, state: state! });
    if (others.length > 0) {
      if (p.confidence >= settings.trusted) {
        await write();
        for (const old of others) await store.graph.updateEdge(old.id, { valid_to: validFrom, props: { superseded_by: id } });
        return { outcome: "supersede", edge_id: id, queued: false, superseded: others.map((e) => e.id), reason: `${p.type} has cardinality one; the current edge was superseded.` };
      }
      await write({ supersedes: others[0]!.id });
      return {
        outcome: "supersede",
        edge_id: id,
        queued: true,
        superseded: [],
        pending_supersede: others[0]!.id,
        reason: `Below confidence.trusted (${settings.trusted}): the new edge waits in the review queue and the current one stays until a person decides.`,
      };
    }
  }

  await write();
  return { outcome: "add", edge_id: id, queued, superseded: [], reason: queued ? `Stored at confidence ${p.confidence}; it waits in the review queue.` : "Nothing matching existed." };
}

/** The confidence of an edge a person confirmed: it leaves the review queue (03 · Edge confidence). */
export const ACCEPTED_CONFIDENCE = 1;

/**
 * A person accepts a queued edge (FEAT-010 behaviour 10): its confidence becomes 1, so it is no
 * longer stored below `confidence.trusted` and leaves the review queue, and `props.accepted_at`
 * records the moment. When it is a queued successor (`props.supersedes`), every edge it replaces
 * now (see currentRivals) is closed with a `valid_to` equal to the successor's `valid_from`
 * (03 · Supersede). One transaction.
 */
export async function acceptEdge(store: Store, id: string, at = new Date().toISOString()): Promise<{ superseded: string[] }> {
  return store.graph.atomic(async () => {
    const edge = await store.graph.getEdge(id);
    if (!edge) throw new EdgeError("not-found", `Edge "${id}" does not exist.`);
    if (edge.valid_to !== null || edge.status === "rejected") throw new EdgeError("not-current", `Edge "${id}" is not a current, non-rejected edge.`);
    const replaces =
      typeof edge.props.supersedes === "string" && edge.layer === "core" && edge.state ? await currentRivals(store, { ...edge, state: edge.state }) : [];
    for (const old of replaces) await store.graph.updateEdge(old.id, { valid_to: edge.valid_from ?? at, props: { superseded_by: id } });
    await store.graph.updateEdge(id, { confidence: ACCEPTED_CONFIDENCE, props: { accepted_at: at } });
    return { superseded: replaces.map((e) => e.id) };
  });
}

/**
 * A person accepts `newId` as the successor of `oldId`: `oldId` gets a `valid_to` equal to the
 * successor's `valid_from` (03 · Supersede) and the successor is accepted (see acceptEdge).
 */
export async function supersedeEdge(store: Store, oldId: string, newId: string, at = new Date().toISOString()): Promise<void> {
  await store.graph.atomic(async () => {
    const [old, next] = [await store.graph.getEdge(oldId), await store.graph.getEdge(newId)];
    if (!old || !next) throw new EdgeError("not-found", `Edge "${!old ? oldId : newId}" does not exist.`);
    if (next.valid_to !== null || next.status === "rejected") throw new EdgeError("not-current", `Edge "${newId}" is not a current, non-rejected edge.`);
    if (old.valid_to === null) await store.graph.updateEdge(oldId, { valid_to: next.valid_from ?? at, props: { superseded_by: newId } });
    await store.graph.updateEdge(newId, { confidence: ACCEPTED_CONFIDENCE, props: { accepted_at: at } });
  });
}

/** A person rejects an edge: it stays, marked `rejected`, and blocks automated revival. */
export async function rejectEdge(store: Store, id: string): Promise<void> {
  try {
    await store.graph.updateEdge(id, { status: "rejected" });
  } catch (e) {
    if (e instanceof StoreError && e.code === "not-found") throw new EdgeError("not-found", e.message);
    throw e;
  }
}

/** Close a current edge at `at` (default now) without a successor, for example when its node retires. */
export async function closeEdge(store: Store, id: string, at = new Date().toISOString(), props?: Record<string, unknown>): Promise<void> {
  await store.graph.updateEdge(id, { valid_to: at, props });
}

/**
 * The current core edges `p` would supersede if it were proposed now (FEAT-010 behaviour 6), without
 * writing anything. caid uses it to check the `edge.supersede` autonomy level before `proposeEdge`
 * (FEAT-006). Empty for a working edge, a relation of cardinality many, or an edge that already exists.
 */
export async function wouldSupersede(store: Store, model: ModelLoadResult, p: EdgeProposal): Promise<string[]> {
  if ((p.layer ?? "core") !== "core" || relationOf(model, p.type)?.cardinality !== "one") return [];
  const state: State = p.state ?? "baseline";
  if ((await store.graph.findEdges({ from: p.from, to: p.to, type: p.type, layer: "core", state, current: true })).length > 0) return [];
  return (await currentRivals(store, { type: p.type, from: p.from, state })).map((e) => e.id);
}
