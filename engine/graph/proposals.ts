// Node proposals (FEAT-060): a suggested change to a core entity is a proposed copy in the graph that
// holds the full new set of values and names the original (`props.proposes`). Accept writes the values
// onto the original, which keeps its ID (03 · IDs), and keeps the replaced values as a superseded copy;
// reject keeps the proposal with status `rejected`. Default reads leave both out.
// Edge proposals live with the edge rules in edges.ts.
import type { ModelLoadResult } from "../model/load.ts";
import { computePriority } from "../search/rank.ts";
import { PROPOSED, REJECTED, SUPERSEDED, type State, type Store, type StoredNode } from "../store/index.ts";
import { EdgeError } from "./edges.ts";
import { mintId, union } from "./ids.ts";

/** The values a node proposal may set, and an edit may change (FEAT-060, FEAT-061). */
export interface NodeProposalValues {
  title?: string;
  summary?: string | null;
  state?: State;
  /** The entity's relevance from 0 to 1, or null to make it unrated (FEAT-070). */
  confidence?: number | null;
  /** Typed properties of the node's type. Merged over the current ones. */
  props?: Record<string, unknown>;
}

/** Props that mark a node as a proposal; they go when it is accepted. */
const PROPOSAL_PROPS = ["proposes", "edited_by", "edited_at", "rationale", "review_run"];
/** Props that belong to one version only; a superseded copy does not take them from the original. */
const VERSION_PROPS = ["accepted_at", "previous_version", "rejected_at", "superseded_by"];

function checkValues(v: NodeProposalValues): void {
  const bad = (m: string) => new EdgeError("bad-request", m);
  if (v.title !== undefined && (typeof v.title !== "string" || v.title.trim() === "")) throw bad("A node needs a title.");
  if (v.confidence !== undefined && v.confidence !== null && !(typeof v.confidence === "number" && v.confidence >= 0 && v.confidence <= 1)) {
    throw bad("confidence must be from 0 to 1, or null to leave the node unrated.");
  }
  if (v.state !== undefined && v.state !== "baseline" && v.state !== "target") throw bad('state must be "baseline" or "target".');
  if (v.props !== undefined && (typeof v.props !== "object" || v.props === null || Array.isArray(v.props))) throw bad("props must be an object.");
}

/** Props without the marks of one version (accept, reject, supersede). */
function versionless(props: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(props).filter(([k]) => !VERSION_PROPS.includes(k)));
}

/** Typed properties without the proposal marks. */
function ownProps(props: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(props).filter(([k]) => !PROPOSAL_PROPS.includes(k)));
}

/**
 * Split props into the type's declared properties (its typed columns, written with the node) and the
 * rest (generic props, written with updateNode). The store refuses an undeclared key on a core write.
 */
function split(model: ModelLoadResult, type: string, props: Record<string, unknown>): { declared: Record<string, unknown>; marks: Record<string, unknown> } {
  const names = new Set(Object.keys(model.types.find((t) => t.name === type)?.properties ?? {}));
  const declared: Record<string, unknown> = {};
  const marks: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) (names.has(k) ? declared : marks)[k] = v;
  return { declared, marks };
}

/** Write `node` again with `props`: declared ones in the rewrite, the rest merged into generic props. */
async function rewrite(store: Store, model: ModelLoadResult, node: ReturnType<typeof inputOf>, props: Record<string, unknown>): Promise<void> {
  const { declared, marks } = split(model, node.type, props);
  await store.graph.replaceNode({ ...node, props: declared });
  if (Object.keys(marks).length > 0) await store.graph.updateNode(node.id, { props: marks });
}

/**
 * Propose a change to a current core entity: a proposed copy with the full new set of values that names
 * the original. An open proposal for the same original from the same proposer is updated instead.
 */
export async function proposeNodeChange(
  store: Store,
  model: ModelLoadResult,
  request: { id: string; values: NodeProposalValues; evidence?: string[]; created_by?: string; rationale?: string },
): Promise<{ node_id: string; proposes: string }> {
  checkValues(request.values);
  return store.graph.atomic(async () => {
    const original = await store.graph.getNode(request.id);
    if (!original) throw new EdgeError("not-found", `Node "${request.id}" does not exist.`);
    if (original.status === PROPOSED) throw new EdgeError("not-current", `Node "${request.id}" is itself a proposal; edit it instead.`);
    if (original.status === REJECTED || original.status === SUPERSEDED) throw new EdgeError("not-current", `Node "${request.id}" is ${original.status}, not current.`);
    if (original.layer !== "core" || original.kind !== "entity") throw new EdgeError("not-core", `Node "${request.id}" is not a core entity.`);
    const type = model.types.find((t) => t.name === original.type);
    if (!type) throw new EdgeError("unknown-type", `Type "${original.type}" is not declared in the model.`);
    const v = request.values;
    const open = (await store.graph.findNodes({ type: original.type, proposals: "only" })).find(
      (n) => n.props.proposes === original.id && n.created_by === (request.created_by ?? null),
    );
    const base = open ?? original;
    const at = new Date().toISOString();
    const props = { ...versionless(ownProps(base.props)), ...v.props, proposes: original.id, ...(request.rationale ? { rationale: request.rationale } : {}) };
    const values = {
      title: v.title?.trim() ?? base.title,
      summary: v.summary === undefined ? (base.summary ?? undefined) : (v.summary ?? undefined),
      state: v.state ?? base.state ?? "baseline",
      confidence: (v.confidence !== undefined ? v.confidence : base.confidence) ?? undefined,
    };
    if (open) {
      await rewrite(store, model, { ...inputOf(open), ...values, evidence: union(open.evidence, request.evidence), last_modified: at }, props);
      return { node_id: open.id, proposes: original.id };
    }
    const id = mintId(type.prefix);
    const { declared, marks } = split(model, original.type, props);
    await store.graph.writeNode({
      id,
      kind: "entity",
      layer: "core",
      type: original.type,
      ...values,
      evidence: union(request.evidence),
      status: PROPOSED,
      created_by: request.created_by,
      created_at: at,
      last_modified: at,
      use_count: 0,
      priority: computePriority({ layer: "core", last_seen: null, last_modified: at, use_count: 0 }, undefined, new Date(at)),
      props: declared,
    });
    await store.graph.updateNode(id, { props: marks });
    return { node_id: id, proposes: original.id };
  });
}

/** A stored node as the input that writes it again unchanged (no embedding: replaceNode keeps it). */
function inputOf(n: StoredNode) {
  return {
    id: n.id,
    kind: n.kind,
    layer: n.layer,
    type: n.type,
    ...(n.type_label !== null ? { type_label: n.type_label } : {}),
    ...(n.domain !== null ? { domain: n.domain } : {}),
    ...(n.state !== null ? { state: n.state } : {}),
    title: n.title,
    ...(n.summary !== null ? { summary: n.summary } : {}),
    aliases: n.aliases,
    ...(n.confidence !== null ? { confidence: n.confidence } : {}),
    ...(n.status !== null ? { status: n.status } : {}),
    evidence: n.evidence,
    ...(n.created_by !== null ? { created_by: n.created_by } : {}),
    ...(n.created_at !== null ? { created_at: n.created_at } : {}),
    ...(n.last_modified !== null ? { last_modified: n.last_modified } : {}),
    ...(n.last_seen !== null ? { last_seen: n.last_seen } : {}),
    use_count: n.use_count,
    ...(n.priority !== null ? { priority: n.priority } : {}),
    props: n.props,
  };
}

async function proposedNode(store: Store, id: string): Promise<StoredNode> {
  const node = await store.graph.getNode(id);
  if (!node) throw new EdgeError("not-found", `Node "${id}" does not exist.`);
  if (node.status !== PROPOSED) throw new EdgeError("not-proposal", `Node "${id}" is not a proposal.`);
  return node;
}

/** Change a proposed node before it is accepted (FEAT-060, FEAT-061). Its evidence and proposer stay. */
export async function editNodeProposal(
  store: Store,
  model: ModelLoadResult,
  id: string,
  values: NodeProposalValues & { by?: string },
  at = new Date().toISOString(),
): Promise<{ id: string; replaced: null }> {
  checkValues(values);
  return store.graph.atomic(async () => {
    const node = await proposedNode(store, id);
    const { confidence: _kept, ...current } = inputOf(node);
    const confidence = values.confidence !== undefined ? values.confidence : node.confidence;
    await rewrite(
      store,
      model,
      {
        ...current,
        ...(confidence !== null ? { confidence } : {}),
        ...(values.title !== undefined ? { title: values.title.trim() } : {}),
        ...(values.summary !== undefined ? { summary: values.summary ?? undefined } : {}),
        ...(values.state !== undefined ? { state: values.state } : {}),
        last_modified: at,
      },
      { ...node.props, ...values.props, edited_by: values.by ?? null, edited_at: at },
    );
    return { id, replaced: null };
  });
}

/**
 * A person accepts a proposed node (FEAT-060). A change (`props.proposes`) is written onto the original,
 * which keeps its ID, aliases, edges and history. The values it replaces are kept as a superseded copy
 * (status `superseded`, `props.superseded_by` the original) that `props.previous_version` names; the
 * proposal, now merged into the original, is deleted. A new node becomes active.
 */
export async function acceptNode(store: Store, model: ModelLoadResult, id: string, at = new Date().toISOString()): Promise<{ node_id: string }> {
  return store.graph.atomic(async () => {
    const node = await proposedNode(store, id);
    const originalId = typeof node.props.proposes === "string" ? node.props.proposes : undefined;
    const marksCleared = Object.fromEntries(PROPOSAL_PROPS.map((k) => [k, null]));
    if (!originalId) {
      await rewrite(store, model, { ...inputOf(node), status: "active" }, { ...node.props, ...marksCleared, accepted_at: at });
      return { node_id: id };
    }
    const original = await store.graph.getNode(originalId);
    if (!original) throw new EdgeError("not-found", `Node "${originalId}", which the proposal changes, no longer exists.`);
    // Keep the version the proposal replaces, so the accept can be undone (00 · principle 9).
    const type = model.types.find((t) => t.name === original.type);
    const previousId = mintId(type?.prefix ?? original.id.split("-")[0]!);
    const { declared, marks } = split(model, original.type, { ...versionless(original.props), superseded_by: original.id });
    const old = inputOf(original);
    await store.graph.writeNode({ ...old, id: previousId, aliases: [], status: SUPERSEDED, last_modified: at, props: declared });
    await store.graph.updateNode(previousId, { props: marks });
    // The proposal holds the full new values: an unrated proposal makes the original unrated (FEAT-070).
    const { confidence: _replaced, ...originalInput } = old;
    await rewrite(
      store,
      model,
      {
        ...originalInput,
        title: node.title,
        ...(node.summary !== null ? { summary: node.summary } : {}),
        ...(node.state !== null ? { state: node.state } : {}),
        ...(node.confidence !== null ? { confidence: node.confidence } : {}),
        evidence: union(original.evidence, node.evidence),
        last_modified: at,
      },
      {
        ...original.props,
        ...ownProps(node.props),
        accepted_at: at,
        previous_version: previousId,
      },
    );
    await store.graph.deleteNode(node.id);
    return { node_id: original.id };
  });
}

/**
 * A person rejects a proposed node: it is kept with status `rejected` and the moment in
 * `props.rejected_at` (FEAT-060). Default reads leave it out.
 */
export async function rejectNode(store: Store, id: string, at = new Date().toISOString()): Promise<void> {
  await store.graph.atomic(async () => {
    await proposedNode(store, id);
    await store.graph.updateNode(id, { status: REJECTED, props: { rejected_at: at } });
  });
}
