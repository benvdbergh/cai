// caid handlers for graph writes (FEAT-010, FEAT-035; 05 · HTTP API and MCP tools):
// `edges.set` (`PUT /nodes/{id}/edges`, set_edges), `nodes.create` (`POST /nodes`),
// `sources.create` (`POST /sources`, create_source; FEAT-071), `nodes.retire` (`POST /nodes/{id}/retire`), and the proposals of FEAT-060: `proposals.change`
// (`POST /proposals`, propose_change) and `proposals.edit` (`PATCH /proposals/{id}`, edit_proposal).
// An edge that would supersede a current core edge is also checked as `edge.supersede`.
// Requests are already checked against their schemas (FEAT-016). caid checks create and retire
// against the autonomy levels (FEAT-006) before they run; edges check each step here.
import { ApiError } from "../../api/index.ts";
import { decide, type Action, type AutonomyGate } from "../../autonomy/index.ts";
import {
  checkPrimary,
  createEntity,
  createSource,
  editEdgeProposal,
  editNodeProposal,
  type EdgeChangeValues,
  type EdgeProposal,
  type EdgeProposalEdit,
  type GraphSettings,
  type NodeProposalValues,
  ProposalEditRefused,
  proposeEdge,
  proposeEdgeChange,
  proposeNodeChange,
  retireNode,
  type RetireStatus,
  wouldSupersede,
} from "../../graph/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { vaultRoot, writeBackNoteLinks } from "../../ingest/writeback.ts";
import { gate, type Route } from "../dispatch.ts";

export interface GraphRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
  /** Workspace folder. A note link set here is written back to the note in its vault. */
  workspaceDir?: string;
}

export function graphHandlers(c: GraphRouteContext): Record<string, Route> {
  const { store, model, settings, autonomy } = c;
  return {
    "edges.set": async (ctx) => {
      const id = ctx.params.id!;
      const from = await store.graph.getNode(id);
      if (!from) throw new ApiError("not-found", `Node "${id}" does not exist.`);
      const edges = ctx.body.edges as Record<string, unknown>[];
      // Gate every edge before any write (FEAT-010 behaviour 9, FEAT-006 behaviour 6). A later refusal
      // must not leave an earlier edge persisted, and must not log core.write as executed.
      type ActionBody = Omit<Action, "actor" | "profile">;
      type Step = { proposal: EdgeProposal; actions: ActionBody[]; write: true };
      const steps: Step[] = [];
      const pending: EdgeProposal[] = [];
      let refusal: ActionBody | undefined;
      const withActor = (action: ActionBody): Action => ({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });

      for (const { role, ...e } of edges) {
        // A user's write is a person's (03 · Front matter): it may revive an edge a person rejected.
        const proposal = { ...e, from: id, by_person: ctx.actor === "user" } as unknown as EdgeProposal;
        if (role !== undefined && proposal.type !== "DESCRIBES") throw new ApiError("bad-param", `role applies to a note link (DESCRIBES), not to ${proposal.type}.`);
        if (proposal.type === "DESCRIBES" && proposal.layer !== "working") proposal.props = { role: await noteLinkRole(store, proposal, role as "primary" | "supporting" | undefined) };
        const writeAction: ActionBody = {
          class: proposal.layer === "working" ? "working.write" : "core.write",
          domain: from.domain ?? undefined,
          target_type: from.type,
          targets: [id, proposal.to],
          summary: `set_edges ${proposal.type} ${id} -> ${proposal.to}`,
        };
        const decision = decide(autonomy.settings, withActor(writeAction));
        if (decision.outcome === "refuse") {
          refusal = writeAction;
          break;
        }
        // FEAT-060: a propose level stores the edge as a proposal that waits in the review queue; auto and
        // notify write it. A working edge is never a proposal. A user's write applies.
        let propose = proposal.layer !== "working" && ctx.actor === "agent" && decision.outcome === "queue";
        const actions: ActionBody[] = [writeAction];
        // 01 · Autonomy levels: superseding a core edge is its own action class (FEAT-006, FEAT-010 behaviour 9).
        // Edges earlier in this request count too: they are not in the graph until the write below.
        const replaces = propose ? [] : await wouldSupersede(store, model, proposal);
        if (!propose && (replaces.length > 0 || conflictsWithPending(model, proposal, pending))) {
          const supAction: ActionBody = {
            class: "edge.supersede",
            domain: from.domain ?? undefined,
            target_type: from.type,
            targets: [id, proposal.to, ...replaces],
            summary: replaces.length > 0 ? `supersede ${replaces.join(", ")} with ${proposal.type} ${id} -> ${proposal.to}` : `supersede ${proposal.type} ${id} -> ${proposal.to}`,
          };
          const sup = decide(autonomy.settings, withActor(supAction));
          if (sup.outcome === "refuse") {
            // edge.supersede is the level that applied. core.write did not execute.
            refusal = supAction;
            break;
          }
          if (sup.outcome === "queue") propose = true;
          actions.push(supAction);
        }
        if (proposal.layer !== "working") proposal.propose = propose;
        steps.push({ proposal, actions, write: true });
        if (!propose) pending.push(proposal);
      }

      if (refusal) {
        gate(autonomy, ctx, refusal);
        throw new ApiError("blocked", "The action is not allowed.");
      }
      for (const step of steps) for (const action of step.actions) gate(autonomy, ctx, action);
      const results = await store.graph.atomic(async () => {
        const out = [];
        for (const step of steps) out.push(await proposeEdge(store, model, settings, step.proposal));
        return out;
      });
      const current = results.filter((r) => !r.queued && r.edge_id && (r.outcome === "add" || r.outcome === "update" || r.outcome === "supersede")).map((r) => r.edge_id!);
      const closed = results.flatMap((r) => (r.queued ? [] : r.superseded));
      const root = c.workspaceDir && current.length + closed.length > 0 ? vaultRoot(c.workspaceDir) : undefined;
      const front_matter = root ? await writeBackNoteLinks(store, root, [...closed, ...current]) : [];
      return front_matter.length > 0 ? { results, front_matter } : { results };
    },

    "nodes.create": async (ctx) => {
      const { body } = ctx;
      const type = model.types.find((t) => t.name === body.type);
      const action: Omit<Action, "actor" | "profile"> = {
        class: "core.write",
        domain: type?.domain,
        target_type: typeof body.type === "string" ? body.type : undefined,
        targets: [],
        summary: `create ${String(body.type)} ${String(body.title)}`,
      };
      // FEAT-060: a propose level stores the node as a proposal that waits in the review queue.
      const decision = gate(autonomy, ctx, action);
      return createEntity(store, model, settings, {
        type: body.type as string,
        title: body.title as string,
        summary: body.summary as string | undefined,
        state: body.state as "baseline" | "target" | undefined,
        confidence: body.confidence as number | undefined,
        evidence: body.evidence as string[] | undefined,
        props: body.props as Record<string, unknown> | undefined,
        created_by: typeof body.created_by === "string" ? body.created_by : ctx.actor,
        propose: decision.outcome === "queue",
      });
    },
    "sources.create": async (ctx) => {
      const { body } = ctx;
      const action: Omit<Action, "actor" | "profile"> = {
        class: "core.write",
        target_type: "Source",
        targets: [],
        summary: `create source ${String(body.locator)}`,
      };
      // FEAT-071: an agent's call follows its core.write level; at propose the source waits in the review queue.
      const decision = gate(autonomy, ctx, action);
      return createSource(store, {
        title: body.title as string,
        source_kind: body.source_kind as string,
        locator: body.locator as string,
        summary: body.summary as string | undefined,
        evidence: body.evidence as string[] | undefined,
        created_by: ctx.actor,
        propose: decision.outcome === "queue",
      });
    },
    "proposals.change": async (ctx) => {
      const { body } = ctx;
      const target = body.target as string;
      const values = body.values as Record<string, unknown>;
      const evidence = body.evidence as string[] | undefined;
      const rationale = typeof body.rationale === "string" && body.rationale.trim() !== "" ? body.rationale.trim() : undefined;
      const created_by = ctx.actor;
      const edge = await store.graph.getEdge(target);
      if (edge) {
        for (const k of ["title", "summary", "props"]) if (values[k] !== undefined) throw new ApiError("bad-param", `"${k}" does not apply to an edge.`);
        const r = await proposeEdgeChange(store, model, settings, {
          id: target,
          values: values as EdgeChangeValues,
          ...(evidence ? { evidence } : {}),
          created_by,
          ...(rationale ? { rationale } : {}),
        });
        return {
          kind: "edge",
          outcome: r.outcome,
          reason: r.reason,
          ...(r.edge_id ? { id: r.edge_id } : {}),
          ...(r.proposes ? { proposes: r.proposes } : {}),
          ...(r.replaced ? { replaced: r.replaced } : {}),
          ...(r.finding ? { finding: r.finding } : {}),
        };
      }
      if (values.retire !== undefined) throw new ApiError("bad-param", '"retire" does not apply to a node; retire_node retires an entity.');
      for (const k of ["type", "from", "to", "role"]) if (values[k] !== undefined) throw new ApiError("bad-param", `"${k}" does not apply to a node.`);
      const r = await proposeNodeChange(store, model, { id: target, values: values as NodeProposalValues, ...(evidence ? { evidence } : {}), created_by, ...(rationale ? { rationale } : {}) });
      return { kind: "node", id: r.node_id, proposes: r.proposes, outcome: "update", reason: `A change to ${r.proposes} waits in the review queue.` };
    },
    "proposals.edit": async (ctx) => {
      const id = ctx.params.id!;
      const body = ctx.body;
      const by = ctx.actor;
      const edge = await store.graph.getEdge(id);
      if (edge) {
        for (const k of ["title", "summary", "props"]) if (body[k] !== undefined) throw new ApiError("bad-param", `"${k}" does not apply to an edge.`);
        try {
          const r = await editEdgeProposal(store, model, settings, id, { ...(body as Omit<EdgeProposalEdit, "by">), by });
          return { id: r.id, kind: "edge", replaced: r.replaced };
        } catch (e) {
          if (e instanceof ProposalEditRefused) {
            throw new ApiError("conflict", e.message, [{ path: `/${e.field}`, rule: e.finding.rule, message: e.finding.message }]);
          }
          throw e;
        }
      }
      for (const k of ["type", "from", "to", "role"]) if (body[k] !== undefined) throw new ApiError("bad-param", `"${k}" does not apply to a node.`);
      const node = await store.graph.getNode(id);
      if (!node) throw new ApiError("not-found", `No proposal "${id}".`);
      const r = await editNodeProposal(store, model, id, { ...(body as NodeProposalValues), by });
      return { id: r.id, kind: "node", replaced: null };
    },
    "nodes.retire": {
      facts: async ({ params }) => {
        const node = await store.graph.getNode(params.id!);
        if (!node) throw new ApiError("not-found", `Node "${params.id}" does not exist.`);
        return { domain: node.domain ?? undefined, target_type: node.type, targets: [node.id], summary: `retire ${node.id}` };
      },
      run: async ({ params, body }) => retireNode(store, params.id!, (body.status as RetireStatus | undefined) ?? "deprecated"),
    },
  };
}

/**
 * The role a note link set here gets (FEAT-072): the one asked for, default supporting. A link that holds
 * already keeps its role, because a role change is a proposal (`propose_change`). A primary role is refused
 * while another current primary link holds the note or the entity.
 */
async function noteLinkRole(store: Store, p: EdgeProposal, role: "primary" | "supporting" | undefined): Promise<"primary" | "supporting"> {
  const held = (await store.graph.findEdges({ from: p.from, to: p.to, type: "DESCRIBES", layer: "core", state: p.state ?? "baseline", current: true }))[0];
  const want = role ?? (held?.props.role === "primary" ? "primary" : "supporting");
  if (held) {
    const has = held.props.role === "primary" ? "primary" : "supporting";
    if (role !== undefined && role !== has) throw new ApiError("conflict", `${held.id} links ${p.from} to ${p.to} as ${has}; propose_change with role changes it.`);
    return has;
  }
  if (want === "primary") await checkPrimary(store, p, []);
  return want;
}

/**
 * True when an earlier edge of this same request will be written and `proposal` would supersede it
 * (cardinality one, same node and state, different target). Those edges are not in the graph yet.
 */
function conflictsWithPending(model: ModelLoadResult, proposal: EdgeProposal, pending: EdgeProposal[]): boolean {
  if ((proposal.layer ?? "core") !== "core" || model.relations.find((r) => r.type === proposal.type)?.cardinality !== "one") return false;
  const state = proposal.state ?? "baseline";
  return pending.some((e) => (e.layer ?? "core") === "core" && e.type === proposal.type && e.from === proposal.from && e.to !== proposal.to && (e.state ?? "baseline") === state);
}
