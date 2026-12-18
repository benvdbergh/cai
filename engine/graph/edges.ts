// Generic edge model with confidence and reconciliation (FEAT-010, FEAT-060, FEAT-070; 03 · Confidence,
// Edge confidence and validity, Reconciliation outcomes; 04 · Ingestion pipeline step 5).
// Every engine write of an edge goes through proposeEdge, so the same rules hold for the
// classifier, connectors, agents (`set_edges`), promotion and realization.
import type { ModelLoadResult, Relation } from "../model/load.ts";
import { type Layer, NOT_IN_EFFECT, PROPOSED, REJECTED, SUPERSEDED, type State, StoreError, type Store, type StoredEdge, type StoredNode } from "../store/index.ts";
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
  /**
   * The strength of the relation, from 0 to 1 (FEAT-070). Left out or null: the edge is unrated. An
   * unrated write to an edge that has a value keeps the value.
   */
  confidence?: number | null;
  evidence?: string[];
  created_by?: string;
  /** When the relation started to hold; default now. */
  valid_from?: string;
  props?: Record<string, unknown>;
  /** A person wrote it (front matter, the Studio): it may revive a rejected edge (03 · Front matter). */
  by_person?: boolean;
  /**
   * True: store a core edge as a proposal that waits for a person; false: apply it (FEAT-060). Unset:
   * a person's write applies and any other write is a proposal (FEAT-070). Working edges are never proposals.
   */
  propose?: boolean;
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
  /** True when the edge is stored as a proposal, so it waits in the review queue (FEAT-060). */
  queued: boolean;
  /** Edges this one closed (an applied supersede). */
  superseded: string[];
  /** The current edge a queued supersede would replace once a person accepts it. */
  pending_supersede?: string;
  /** The current edge a proposed change names (FEAT-060). */
  proposes?: string;
  /** Open proposals from the same proposer for the same edge that this one replaced (FEAT-060). */
  replaced?: string[];
  finding?: CatalogFinding;
  reason: string;
}

export type EdgeErrorCode =
  | "bad-proposal"
  | "bad-request"
  | "unknown-type"
  | "not-core"
  | "not-found"
  | "not-target"
  | "endpoint-is-target"
  | "not-current"
  | "not-proposal"
  | "primary-taken";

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
  "not-proposal": "conflict",
  "primary-taken": "conflict",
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

/**
 * Catalog checks for a core edge (03 · Relations, Layers, Baseline and target). A finding is always an
 * error, whatever the confidence (FEAT-070, AC-070.12).
 */
export function checkCoreEdge(model: ModelLoadResult, p: { type: string; state: State }, from: StoredNode, to: StoredNode): CatalogFinding | undefined {
  const severity = "error";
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
    // A catalog relation may name Note or Source as an end (FEAT-071); tableOf gives those kinds their table name.
    if (ft === undefined || tt === undefined || !rel.from.includes(ft) || !rel.to.includes(tt)) {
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

const isRejected = (e: StoredEdge) => e.status === REJECTED;
const inEffect = (e: StoredEdge) => e.status === null || !NOT_IN_EFFECT.includes(e.status);

/**
 * The edges a cardinality-one edge closes (03 · Supersede): every other current, non-rejected core
 * edge of the same type from the same node in the same state. Supersede, accept and realization use it.
 */
export async function currentRivals(store: Store, e: { id?: string; type: string; from: string; state: State }): Promise<StoredEdge[]> {
  const edges = await store.graph.findEdges({ from: e.from, type: e.type, layer: "core", state: e.state, current: true });
  return edges.filter((x) => x.id !== e.id && !isRejected(x));
}

function checkRole(role: unknown, type: string): void {
  if (role === undefined) return;
  if (role !== "primary" && role !== "supporting") throw new EdgeError("bad-proposal", 'role must be "primary" or "supporting".');
  if (type !== "DESCRIBES") throw new EdgeError("bad-proposal", `role applies to a note link (DESCRIBES), not to ${type}.`);
}

/**
 * The current primary note link a primary role for `link` would clash with (03 · Front matter): a note
 * has one primary entity, and an entity has one primary note. `skip` lists the edges the write replaces.
 */
export async function primaryRival(store: Store, link: { from: string; to: string }, skip: readonly (string | undefined)[]): Promise<StoredEdge | undefined> {
  const byNote = await store.graph.findEdges({ from: link.from, type: "DESCRIBES", layer: "core", current: true });
  const byEntity = await store.graph.findEdges({ to: link.to, type: "DESCRIBES", layer: "core", current: true });
  return [...byNote, ...byEntity].find((e) => !skip.includes(e.id) && inEffect(e) && e.props.role === "primary");
}

/** Refuse a primary role for `link` while another current primary link holds the note or the entity (FEAT-072). */
export async function checkPrimary(store: Store, link: { from: string; to: string }, skip: readonly (string | undefined)[]): Promise<void> {
  const rival = await primaryRival(store, link, skip);
  if (!rival) return;
  const holds = rival.from === link.from ? `note ${link.from}` : `entity ${link.to}`;
  throw new EdgeError("primary-taken", `${rival.id} (${rival.from} -> ${rival.to}) is the current primary link of ${holds}; change its role or retire it first.`);
}

function checkProposal(p: EdgeProposal): void {
  const bad = (m: string) => new EdgeError("bad-proposal", m);
  if (typeof p.type !== "string" || p.type.trim() === "") throw bad("An edge needs a type.");
  if (typeof p.from !== "string" || typeof p.to !== "string" || p.from === "" || p.to === "") throw bad("An edge needs from and to node IDs.");
  if (p.confidence !== undefined && p.confidence !== null && (typeof p.confidence !== "number" || !(p.confidence >= 0 && p.confidence <= 1))) {
    throw bad("An edge's confidence is a number from 0 to 1, or left out when it is unrated.");
  }
  if (p.layer !== undefined && p.layer !== "core" && p.layer !== "working") throw bad('layer must be "core" or "working".');
  if (p.state !== undefined && p.state !== "baseline" && p.state !== "target") throw bad('state must be "baseline" or "target".');
  if ((p.layer ?? "core") === "working" && p.state !== undefined) throw bad("Working edges have no state.");
  if (p.evidence !== undefined && (!Array.isArray(p.evidence) || !p.evidence.every((x) => typeof x === "string"))) throw bad("evidence must be a list of strings.");
}

/**
 * Compare one proposed edge with the graph and apply exactly one outcome (03 · Reconciliation
 * outcomes): add, update, supersede or ignore, after the catalog checks. There is no confidence floor.
 */
export async function proposeEdge(store: Store, model: ModelLoadResult, _settings: GraphSettings, p: EdgeProposal): Promise<EdgeResult> {
  checkProposal(p);
  // One transaction: a supersede adds the new edge and closes the old one together.
  return store.graph.atomic(() => reconcile(store, model, p));
}

/** The value as stored: a number, or null when unrated. */
const rated = (v: number | null | undefined): number | null => (typeof v === "number" ? v : null);
const shown = (v: number | null): string => (v === null ? "unrated" : String(v));

async function reconcile(store: Store, model: ModelLoadResult, p: EdgeProposal): Promise<EdgeResult> {
  const layer: Layer = p.layer ?? "core";
  const state: State | undefined = layer === "core" ? (p.state ?? "baseline") : undefined;
  const none = { queued: false, superseded: [] as string[] };

  // FEAT-060, FEAT-070: confidence is strength. A weak or unrated edge is kept, so there is no floor here.
  const confidence = rated(p.confidence);
  const ends = await store.graph.getNodes([p.from, p.to]);
  const from = ends.find((n) => n.id === p.from);
  const to = ends.find((n) => n.id === p.to);
  if (!from || !to) {
    const missing = !from ? p.from : p.to;
    return { ...none, outcome: "refused", finding: { severity: "error", rule: "missing-node", message: `Node "${missing}" does not exist.` }, reason: `Node "${missing}" does not exist.` };
  }
  if (layer === "core") {
    const finding = checkCoreEdge(model, { type: p.type, state: state! }, from, to);
    if (finding) return { ...none, outcome: "refused", finding, reason: finding.message };
  }

  // Update or ignore: the same edge (type, endpoints, layer, state) is current. Proposals are not current.
  // A rejected edge with the same type and ends (a rejected new-edge proposal, or an edge rejected before
  // FEAT-060) counts as the same edge, so automated writes do not propose it again (FEAT-060, D18).
  const matching = await store.graph.findEdges({ from: p.from, to: p.to, type: p.type, layer, state, current: true, proposals: "include" });
  const same = matching.find(inEffect) ?? matching.find((e) => isRejected(e) && typeof e.props.proposes !== "string");
  const propose = layer === "core" && shouldPropose(p);
  if (same) {
    const evidence = union(same.evidence, p.evidence);
    if (isRejected(same)) {
      if (!p.by_person) return { ...none, outcome: "ignore", edge_id: same.id, reason: "A person rejected this edge; automated writes do not revive it." };
      // The revived edge takes the person's props, such as a note link's role.
      await store.graph.updateEdge(same.id, { status: null, confidence, evidence, ...(p.props ? { props: p.props } : {}) });
      return { ...none, outcome: "update", edge_id: same.id, reason: "A person wrote the rejected edge again, so it is current again." };
    }
    const current = same.confidence;
    const newEvidence = evidence.length !== same.evidence.length;
    // An unrated write says nothing about the strength, so the edge keeps its value (FEAT-070).
    if (confidence === null || confidence === current || (current === null && !propose)) {
      if (!newEvidence && !(current === null && confidence !== null)) return { ...none, outcome: "ignore", edge_id: same.id, reason: "An identical edge exists at the same confidence." };
      await store.graph.updateEdge(same.id, { evidence, ...(current === null && confidence !== null ? { confidence } : {}) });
      return { ...none, outcome: "update", edge_id: same.id, reason: current === null && confidence !== null ? `The edge exists; its confidence is now ${confidence}.` : "The edge exists; its evidence was updated." };
    }
    if (!propose) {
      await store.graph.updateEdge(same.id, { confidence, evidence });
      return { ...none, outcome: "update", edge_id: same.id, reason: `The edge exists; its confidence is now ${confidence}.` };
    }
    // A change a person already rejected is not proposed again; a different value is a new proposal.
    const refused = matching.find((e) => isRejected(e) && e.props.proposes === same.id && e.confidence === confidence);
    if (refused) return { ...none, outcome: "ignore", edge_id: same.id, reason: `A person rejected this change (${refused.id}); automated writes do not propose it again.` };
    // A change to a current edge is a proposed copy that names it (FEAT-060).
    const open = await openProposalFor(store, same.id, { type: p.type, from: p.from, to: p.to });
    if (open) {
      await store.graph.updateEdge(open.id, { confidence, evidence: union(open.evidence, p.evidence) });
      return { ...none, outcome: "update", edge_id: open.id, queued: true, proposes: same.id, reason: "An open proposal for this edge was updated; it waits in the review queue." };
    }
    const id = mintId("EDG");
    await store.graph.writeEdge({
      id,
      type: p.type,
      from: p.from,
      to: p.to,
      layer,
      state,
      ...(confidence !== null ? { confidence } : {}),
      status: PROPOSED,
      evidence,
      created_by: p.created_by,
      valid_from: same.valid_from ?? undefined,
      recorded_at: new Date().toISOString(),
      props: { ...same.props, review_run: undefined, ...p.props, proposes: same.id },
    });
    return { ...none, outcome: "update", edge_id: id, queued: true, proposes: same.id, reason: `A change to ${same.id} (confidence ${shown(current)} to ${shown(confidence)}) waits in the review queue.` };
  }

  // The same new edge written again uses its open proposal instead of adding a second edge.
  const open =
    layer === "core"
      ? (await store.graph.findEdges({ from: p.from, to: p.to, type: p.type, layer, state, current: true, proposals: "only" })).find((e) => typeof e.props.proposes !== "string")
      : undefined;
  if (open && propose) {
    const evidence = union(open.evidence, p.evidence);
    const next = confidence ?? open.confidence;
    if (open.confidence === next && evidence.length === open.evidence.length) {
      return { ...none, outcome: "ignore", edge_id: open.id, queued: true, reason: "The same proposal already waits in the review queue." };
    }
    await store.graph.updateEdge(open.id, { confidence: next, evidence });
    return { ...none, outcome: "update", edge_id: open.id, queued: true, reason: "The open proposal for this edge was updated; it waits in the review queue." };
  }
  if (open) {
    // A write that applies, such as a note's front matter declaring the link, accepts the waiting proposal.
    // On a cardinality-one relation it supersedes the current edge, as a new edge would.
    const rivals = relationOf(model, p.type)?.cardinality === "one" ? await currentRivals(store, { id: open.id, type: p.type, from: p.from, state: state! }) : [];
    const props = { ...p.props, ...(rivals[0] ? { supersedes: rivals[0].id } : {}) };
    await store.graph.updateEdge(open.id, { confidence: confidence ?? open.confidence, evidence: union(open.evidence, p.evidence), props });
    const accepted = await accept(store, open.id, new Date().toISOString(), false);
    return {
      ...none,
      outcome: accepted.superseded.length > 0 ? "supersede" : "update",
      edge_id: accepted.edge_id,
      superseded: accepted.superseded,
      reason: "The edge waited in the review queue as a proposal; this write applied it.",
    };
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
      ...(confidence !== null ? { confidence } : {}),
      ...(propose ? { status: PROPOSED } : {}),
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
      if (!propose) {
        // The new edge names the edge it replaced; the old one names its successor (FEAT-070).
        await write({ replaces: others[0]!.id });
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
        reason: "The new edge waits in the review queue as a proposal; the current one stays until a person decides.",
      };
    }
  }

  await write();
  return { outcome: "add", edge_id: id, queued: propose, superseded: [], reason: propose ? `Proposed at confidence ${shown(confidence)}; it waits in the review queue.` : "Nothing matching existed." };
}

/**
 * Whether a core edge write is stored as a proposal (FEAT-060, FEAT-070). An explicit `propose` wins: caid
 * sets it from the writer's autonomy level. Otherwise a person's write applies and every other write, such
 * as a pipeline's, is a proposal, whatever its confidence. Confidence never decides (D60).
 */
function shouldPropose(p: EdgeProposal): boolean {
  if (p.propose !== undefined) return p.propose;
  return !p.by_person;
}

/** The open proposal that changes `originalId`, if one names the same relation and ends. */
async function openProposalFor(store: Store, originalId: string, at: { type: string; from: string; to: string }): Promise<StoredEdge | undefined> {
  const found = await store.graph.findEdges({ ...at, current: true, proposals: "only" });
  return found.find((e) => e.props.proposes === originalId);
}

/** Props that mark an edge as a proposal; they go when it is accepted. */
const PROPOSAL_PROPS = ["proposes", "supersedes", "edited_by", "edited_at", "rationale"] as const;
/** Props that belong to one version only; a superseded copy does not take them from the original. */
const VERSION_PROPS = ["accepted_at", "previous_version", "rejected_at"];
const CLEARED: Record<string, null> = Object.fromEntries(PROPOSAL_PROPS.map((k) => [k, null]));

/**
 * A person accepts a proposed edge (FEAT-060): what was proposed is applied, whatever its confidence.
 * - A change to a current edge with the same relation and ends (`props.proposes`): the original takes the
 *   proposal's confidence, state and evidence and keeps its ID (03 · IDs). Its previous values are kept as a
 *   superseded copy (status `superseded`, `valid_to` the accept time, `props.superseded_by` the original),
 *   which `props.previous_version` names. The proposal, now merged into the original, is deleted.
 * - A change of relation or end (`props.proposes`), or a successor of a cardinality-one edge
 *   (`props.supersedes`): the original is closed with a `valid_to` equal to the proposal's `valid_from`
 *   (03 · Supersede) and the proposal becomes current.
 * - A retire (`props.retire`, FEAT-072): the original is closed with a `valid_to` and no successor, and
 *   the proposal is deleted.
 * - A new edge becomes current.
 * A proposed primary note link is checked again: another current primary link refuses the accept.
 * `props.accepted_at` records the moment. One transaction.
 * A current edge that is not a proposal (stored before FEAT-060) is accepted as it is.
 */
export async function acceptEdge(store: Store, id: string, at = new Date().toISOString()): Promise<{ edge_id: string; superseded: string[] }> {
  return accept(store, id, at, true);
}

async function accept(store: Store, id: string, at: string, primaryCheck: boolean): Promise<{ edge_id: string; superseded: string[] }> {
  return store.graph.atomic(async () => {
    const edge = await store.graph.getEdge(id);
    if (!edge) throw new EdgeError("not-found", `Edge "${id}" does not exist.`);
    if (edge.valid_to !== null || (edge.status !== null && edge.status !== PROPOSED && !inEffect(edge))) {
      throw new EdgeError("not-current", `Edge "${id}" is not a current, non-rejected edge.`);
    }
    const originalId = typeof edge.props.proposes === "string" ? edge.props.proposes : undefined;
    const original = originalId ? await store.graph.getEdge(originalId) : undefined;
    if (edge.props.retire === true) {
      if (!original || original.valid_to !== null || !inEffect(original)) throw new EdgeError("not-current", `Edge "${originalId}", which the retire names, is no longer current.`);
      await store.graph.updateEdge(original.id, { valid_to: at, evidence: union(original.evidence, edge.evidence), props: { retired_at: at } });
      await store.graph.deleteEdge(edge.id);
      return { edge_id: original.id, superseded: [original.id] };
    }
    if (primaryCheck && edge.status === PROPOSED && edge.type === "DESCRIBES" && edge.props.role === "primary") {
      await checkPrimary(store, edge, [edge.id, originalId]);
    }
    if (original && original.valid_to === null && original.type === edge.type && original.from === edge.from && original.to === edge.to && original.layer === edge.layer) {
      // Keep the version the proposal replaces, so the accept can be undone (00 · principle 9).
      const previousId = mintId("EDG");
      const kept = Object.fromEntries(Object.entries(original.props).filter(([k]) => !VERSION_PROPS.includes(k)));
      await store.graph.writeEdge({
        id: previousId,
        type: original.type,
        from: original.from,
        to: original.to,
        layer: original.layer,
        ...(original.state ? { state: original.state } : {}),
        ...(original.confidence !== null ? { confidence: original.confidence } : {}),
        status: SUPERSEDED,
        evidence: original.evidence,
        ...(original.created_by !== null ? { created_by: original.created_by } : {}),
        ...(original.valid_from !== null ? { valid_from: original.valid_from } : {}),
        valid_to: at,
        ...(original.recorded_at !== null ? { recorded_at: original.recorded_at } : {}),
        props: { ...kept, superseded_by: original.id },
      });
      await store.graph.updateEdge(original.id, {
        // The proposal's value, also when a person cleared it to unrated (FEAT-070, AC-070.23).
        confidence: edge.confidence,
        ...(edge.state ? { state: edge.state } : {}),
        evidence: union(original.evidence, edge.evidence),
        props: { accepted_at: at, previous_version: previousId, ...(edge.type === "DESCRIBES" && edge.props.role ? { role: edge.props.role } : {}) },
      });
      await store.graph.deleteEdge(edge.id);
      return { edge_id: original.id, superseded: [] };
    }
    const replaces: StoredEdge[] = [];
    if (original && original.valid_to === null) replaces.push(original);
    if (typeof edge.props.supersedes === "string" && edge.layer === "core" && edge.state) {
      for (const rival of await currentRivals(store, { ...edge, state: edge.state })) if (!replaces.some((r) => r.id === rival.id)) replaces.push(rival);
    }
    for (const old of replaces) await store.graph.updateEdge(old.id, { valid_to: edge.valid_from ?? at, props: { superseded_by: id } });
    // The new edge names the edge it replaced; earlier versions stay with the old edge (FEAT-070, AC-070.21).
    await store.graph.updateEdge(id, { status: null, props: { ...CLEARED, accepted_at: at, ...(replaces[0] ? { replaces: replaces[0].id } : {}) } });
    return { edge_id: id, superseded: replaces.map((e) => e.id) };
  });
}

/**
 * A person accepts `newId` as the successor of `oldId`: `oldId` gets a `valid_to` equal to the
 * successor's `valid_from` (03 · Supersede) and the successor becomes current at its own confidence.
 */
export async function supersedeEdge(store: Store, oldId: string, newId: string, at = new Date().toISOString()): Promise<void> {
  await store.graph.atomic(async () => {
    const [old, next] = [await store.graph.getEdge(oldId), await store.graph.getEdge(newId)];
    if (!old || !next) throw new EdgeError("not-found", `Edge "${!old ? oldId : newId}" does not exist.`);
    if (next.valid_to !== null || next.status === "rejected") throw new EdgeError("not-current", `Edge "${newId}" is not a current, non-rejected edge.`);
    if (old.valid_to === null) await store.graph.updateEdge(oldId, { valid_to: next.valid_from ?? at, props: { superseded_by: newId } });
    await store.graph.updateEdge(newId, { status: null, props: { ...CLEARED, accepted_at: at, replaces: oldId } });
  });
}

/**
 * A person rejects an edge: it is kept with status `rejected` and the moment in `props.rejected_at`
 * (FEAT-060). Default reads leave it out, and automated writes do not propose it again. This holds for a
 * proposal and for a current edge stored before FEAT-060 that still waited for review.
 */
export async function rejectEdge(store: Store, id: string, at = new Date().toISOString()): Promise<void> {
  try {
    await store.graph.updateEdge(id, { status: REJECTED, props: { rejected_at: at } });
  } catch (e) {
    if (e instanceof StoreError && e.code === "not-found") throw new EdgeError("not-found", e.message);
    throw e;
  }
}

/** The values `propose_change` takes for an edge: a new set of values, or a retire (FEAT-060, FEAT-072). */
export type EdgeChangeValues = Omit<EdgeProposalEdit, "by"> & { retire?: boolean };

/**
 * Propose a change to a current core edge (FEAT-060): a proposed edge with the full new set of values
 * that names the original. Accepting it applies the values; a new relation or end closes the original.
 * A retire (FEAT-072) is a proposed copy with `props.retire`; accepting it closes the original with no
 * successor. An open proposal from the same proposer for the same original is replaced.
 */
export async function proposeEdgeChange(
  store: Store,
  model: ModelLoadResult,
  _settings: GraphSettings,
  request: { id: string; values: EdgeChangeValues; evidence?: string[]; created_by?: string; rationale?: string },
): Promise<EdgeResult> {
  return store.graph.atomic(async () => {
    const original = await store.graph.getEdge(request.id);
    if (!original) throw new EdgeError("not-found", `Edge "${request.id}" does not exist.`);
    if (original.status === PROPOSED) throw new EdgeError("not-current", `Edge "${request.id}" is itself a proposal; edit it instead.`);
    if (original.valid_to !== null || !inEffect(original) || original.layer !== "core") {
      throw new EdgeError("not-current", `Edge "${request.id}" is not a current core edge.`);
    }
    const v = request.values;
    if (v.retire !== undefined) {
      if (v.retire !== true) throw new EdgeError("bad-proposal", "retire is true, or left out.");
      const others = (["type", "from", "to", "state", "confidence", "role"] as const).filter((k) => v[k] !== undefined);
      if (others.length > 0) throw new EdgeError("bad-proposal", `A retire comes alone; leave out ${others.join(", ")}.`);
    }
    checkConfidenceEdit(v.confidence);
    const next = {
      type: v.type ?? original.type,
      from: v.from ?? original.from,
      to: v.to ?? original.to,
      state: (v.state ?? original.state ?? "baseline") as State,
      // null clears the value back to unrated (FEAT-070).
      confidence: v.confidence !== undefined ? v.confidence : original.confidence,
    };
    checkRole(v.role, next.type);
    const none = { queued: false, superseded: [] as string[] };
    const dropMine = async (): Promise<string[]> => {
      const mine = (await store.graph.findEdges({ current: true, proposals: "only", layer: "core" })).filter(
        (e) => e.props.proposes === original.id && e.created_by === (request.created_by ?? null),
      );
      for (const old of mine) await store.graph.deleteEdge(old.id);
      return mine.map((e) => e.id);
    };
    const cleaned = (): Record<string, unknown> => {
      const props: Record<string, unknown> = { ...original.props, proposes: original.id, ...(request.rationale ? { rationale: request.rationale } : {}) };
      // review_run: the original's batch is not the proposal's; a change set stamps its own.
      for (const k of [...VERSION_PROPS, "previous_confidence", "superseded_by", "supersedes", "replaces", "review_run"]) delete props[k];
      return props;
    };
    if (v.retire) {
      const replaced = await dropMine();
      const id = mintId("EDG");
      await store.graph.writeEdge({
        id,
        type: original.type,
        from: original.from,
        to: original.to,
        layer: "core",
        state: (original.state ?? "baseline") as State,
        ...(original.confidence !== null ? { confidence: original.confidence } : {}),
        status: PROPOSED,
        evidence: union(original.evidence, request.evidence),
        created_by: request.created_by,
        recorded_at: new Date().toISOString(),
        props: { ...cleaned(), retire: true },
      });
      return {
        ...none,
        outcome: "update",
        edge_id: id,
        queued: true,
        proposes: original.id,
        ...(replaced.length > 0 ? { replaced } : {}),
        reason: `A retire of ${original.id} waits in the review queue; accepting it closes the edge with no successor.`,
      };
    }
    // A link with no role is supporting (03 · Front matter).
    const role = next.type === "DESCRIBES" ? (v.role ?? (original.props.role === "primary" ? "primary" : "supporting")) : undefined;
    const ends = await store.graph.getNodes([next.from, next.to]);
    const fromNode = ends.find((n) => n.id === next.from);
    const toNode = ends.find((n) => n.id === next.to);
    if (!fromNode || !toNode) {
      const missing = !fromNode ? next.from : next.to;
      return { ...none, outcome: "refused", finding: { severity: "error", rule: "missing-node", message: `Node "${missing}" does not exist.` }, reason: `Node "${missing}" does not exist.` };
    }
    const finding = checkCoreEdge(model, { type: next.type, state: next.state }, fromNode, toNode);
    if (finding) return { ...none, outcome: "refused", finding, reason: finding.message };
    const sameRole = v.role === undefined || original.type !== "DESCRIBES" || v.role === (original.props.role === "primary" ? "primary" : "supporting");
    const unchanged =
      next.type === original.type &&
      next.from === original.from &&
      next.to === original.to &&
      next.state === (original.state ?? "baseline") &&
      next.confidence === original.confidence &&
      sameRole;
    if (unchanged) return { ...none, outcome: "ignore", edge_id: original.id, reason: "The proposed values are the edge as it is." };
    if (role === "primary" && (v.role === "primary" || next.from !== original.from || next.to !== original.to)) await checkPrimary(store, next, [original.id]);
    const replaced = await dropMine();
    const id = mintId("EDG");
    const props = cleaned();
    if (role) props.role = role;
    else delete props.role;
    if (next.type !== "HAS_SOURCE") delete props.direction;
    await store.graph.writeEdge({
      id,
      type: next.type,
      from: next.from,
      to: next.to,
      layer: "core",
      state: next.state,
      ...(next.confidence !== null ? { confidence: next.confidence } : {}),
      status: PROPOSED,
      evidence: union(original.evidence, request.evidence),
      created_by: request.created_by,
      recorded_at: new Date().toISOString(),
      props,
    });
    return {
      ...none,
      outcome: "update",
      edge_id: id,
      queued: true,
      proposes: original.id,
      ...(replaced.length > 0 ? { replaced } : {}),
      reason: `A change to ${original.id} waits in the review queue.`,
    };
  });
}

/** What a person may change on a proposed edge before accepting it (FEAT-060, FEAT-061, FEAT-072). */
export interface EdgeProposalEdit {
  type?: string;
  from?: string;
  to?: string;
  state?: State;
  /** A number from 0 to 1, or null to clear it back to unrated (FEAT-070). */
  confidence?: number | null;
  /** A note link's role (DESCRIBES only): primary writes `entity_id`, supporting `related_entity_ids`. */
  role?: "primary" | "supporting";
  /** Who edited it: recorded on the proposal. */
  by?: string;
}

/** A confidence in an edit: a number from 0 to 1, null (unrated) or left out. */
function checkConfidenceEdit(v: unknown): void {
  if (v === undefined || v === null) return;
  if (!(typeof v === "number" && v >= 0 && v <= 1)) throw new EdgeError("bad-proposal", "confidence must be a number from 0 to 1, or null to leave the edge unrated.");
}

/** The edit was refused by the catalog check; the field it concerns and the finding. */
export class ProposalEditRefused extends EngineError<"refused"> {
  readonly field: "type" | "from" | "to";
  readonly finding: CatalogFinding;
  constructor(field: "type" | "from" | "to", finding: CatalogFinding) {
    super("refused", finding.message, "conflict");
    this.name = "ProposalEditRefused";
    this.field = field;
    this.finding = finding;
  }
}

/** The field a catalog finding concerns. */
function fieldOf(finding: CatalogFinding, edit: EdgeProposalEdit, fromId: string, toId: string): "type" | "from" | "to" {
  if (finding.rule === "unknown-relation") return "type";
  if (finding.rule === "missing-node") return finding.message.includes(`"${toId}"`) ? "to" : "from";
  if (edit.from !== undefined && edit.to === undefined) return "from";
  if (edit.to !== undefined) return "to";
  return edit.type !== undefined ? "type" : finding.message.includes(fromId) ? "from" : "to";
}

/**
 * Change a proposed edge before it is accepted (FEAT-060). Confidence and state change in place.
 * A new relation or end needs a new edge (each relation has its own table), so the proposal is written
 * again under a new ID, keeping its evidence, proposer, the original it changes and its recorded time.
 * The catalog check runs first; a refusal changes nothing.
 */
export async function editEdgeProposal(
  store: Store,
  model: ModelLoadResult,
  _settings: GraphSettings,
  id: string,
  edit: EdgeProposalEdit,
  at = new Date().toISOString(),
): Promise<{ id: string; replaced: string | null }> {
  return store.graph.atomic(async () => {
    const edge = await store.graph.getEdge(id);
    if (!edge) throw new EdgeError("not-found", `Edge "${id}" does not exist.`);
    if (edge.status !== PROPOSED) throw new EdgeError("not-proposal", `Edge "${id}" is not a proposal.`);
    if (edge.props.retire === true && (["type", "from", "to", "state", "confidence", "role"] as const).some((k) => edit[k] !== undefined)) {
      throw new EdgeError("bad-proposal", "A retire proposal has no values to change; reject it, or propose another change.");
    }
    checkConfidenceEdit(edit.confidence);
    if (edit.state !== undefined && edge.layer !== "core") throw new EdgeError("bad-proposal", "Working edges have no state.");
    const next = {
      type: edit.type ?? edge.type,
      from: edit.from ?? edge.from,
      to: edit.to ?? edge.to,
      state: (edit.state ?? edge.state ?? undefined) as State | undefined,
      confidence: edit.confidence !== undefined ? edit.confidence : edge.confidence,
    };
    checkRole(edit.role, next.type);
    const role = next.type === "DESCRIBES" ? (edit.role ?? (edge.props.role === "primary" ? "primary" : "supporting")) : undefined;
    const ends = await store.graph.getNodes([next.from, next.to]);
    const fromNode = ends.find((n) => n.id === next.from);
    const toNode = ends.find((n) => n.id === next.to);
    if (!fromNode || !toNode) {
      const missing = !fromNode ? next.from : next.to;
      const finding: CatalogFinding = { severity: "error", rule: "missing-node", message: `Node "${missing}" does not exist.` };
      throw new ProposalEditRefused(!fromNode ? "from" : "to", finding);
    }
    if (edge.layer === "core") {
      const finding = checkCoreEdge(model, { type: next.type, state: next.state ?? "baseline" }, fromNode, toNode);
      if (finding) throw new ProposalEditRefused(fieldOf(finding, edit, next.from, next.to), finding);
    }
    const proposes = typeof edge.props.proposes === "string" ? edge.props.proposes : undefined;
    if (role === "primary" && (edit.role === "primary" || next.from !== edge.from || next.to !== edge.to)) await checkPrimary(store, next, [id, proposes]);
    const editedBy = { edited_by: edit.by ?? null, edited_at: at };
    if (next.type === edge.type && next.from === edge.from && next.to === edge.to) {
      await store.graph.updateEdge(id, { confidence: next.confidence, ...(next.state ? { state: next.state } : {}), props: { ...editedBy, ...(edit.role ? { role: edit.role } : {}) } });
      return { id, replaced: null };
    }
    const newId = mintId("EDG");
    // A successor of a cardinality-one edge keeps naming the edge it replaces only on the same relation and from node.
    const keepSupersedes = typeof edge.props.supersedes === "string" && next.type === edge.type && next.from === edge.from;
    const props: Record<string, unknown> = { ...edge.props, ...editedBy };
    if (!keepSupersedes) delete props.supersedes;
    if (role) props.role = role;
    else delete props.role;
    if (next.type !== "HAS_SOURCE") delete props.direction;
    await store.graph.writeEdge({
      id: newId,
      type: next.type,
      from: next.from,
      to: next.to,
      layer: edge.layer,
      state: next.state,
      ...(next.confidence !== null ? { confidence: next.confidence } : {}),
      status: PROPOSED,
      evidence: edge.evidence,
      created_by: edge.created_by ?? undefined,
      valid_from: edge.valid_from ?? undefined,
      recorded_at: edge.recorded_at ?? undefined,
      props,
    });
    await store.graph.deleteEdge(id);
    return { id: newId, replaced: id };
  });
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
  const same = await store.graph.findEdges({ from: p.from, to: p.to, type: p.type, layer: "core", state, current: true, proposals: "include" });
  if (same.some((e) => e.status !== PROPOSED)) return [];
  return (await currentRivals(store, { type: p.type, from: p.from, state })).map((e) => e.id);
}

/**
 * Before FEAT-060 a current core edge below `confidence.trusted` was the review-queue entry. Mark each
 * one that a person has not accepted as a proposal, so it stays in the queue. Run once per workspace.
 */
export async function convertLegacyQueue(store: Store, trusted: number): Promise<string[]> {
  return store.graph.atomic(async () => {
    const legacy = (await store.graph.findEdges({ layer: "core", current: true, belowConfidence: trusted })).filter(
      (e) => e.status === null && e.confidence !== null && typeof e.props.accepted_at !== "string",
    );
    for (const e of legacy) await store.graph.updateEdge(e.id, { status: PROPOSED });
    return legacy.map((e) => e.id);
  });
}
