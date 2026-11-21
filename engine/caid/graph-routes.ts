// caid endpoints for graph writes (FEAT-010 to FEAT-012; 05 · HTTP API and MCP tools):
// `PUT /nodes/{id}/edges` (set_edges), `POST /working` (remember) and
// `POST /working/{id}/promote` (promote, or merge with `merge_into`). Every call is checked
// against the autonomy levels first (FEAT-006); callers are agents until the API names its callers (G3).
import type { Action, AutonomyGate, Decision } from "../autonomy/index.ts";
import { type EdgeProposal, type GraphSettings, proposeEdge } from "../graph/index.ts";
import type { ModelLoadResult } from "../model/load.ts";
import type { Store } from "../store/index.ts";
import { mergeWorking, parseRememberRequest, promote, remember, WorkingError } from "../working/index.ts";
import { HttpError, readBody, type Route } from "./service.ts";

export interface GraphRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
}

export interface PatternRoute {
  pattern: RegExp;
  methods: Record<string, Route>;
}

const obj = (v: unknown, what: string): Record<string, unknown> => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new HttpError(400, "bad-request", `${what} must be a JSON object.`);
  return v as Record<string, unknown>;
};

/** Refused: 403. Queued: the answer says so and nothing is written until the review queue holds proposals (Phase 2). */
function gate(autonomy: AutonomyGate, action: Action): Decision {
  const decision = autonomy.check(action);
  if (decision.outcome === "refuse") throw new HttpError(403, "blocked", decision.reason);
  return decision;
}

const queued = (decision: Decision) => ({ status: "queued", decision });

export function graphWriteRoutes(ctx: GraphRouteContext): PatternRoute[] {
  const { store, model, settings, autonomy } = ctx;

  const setEdges: Route = async (req, [id]) => {
    const body = obj(await readBody(req), "The body");
    if (!Array.isArray(body.edges)) throw new HttpError(400, "bad-request", 'The body needs "edges", a list of {type, to, confidence, state?, evidence?}.');
    const from = await store.graph.getNode(id!);
    if (!from) throw new HttpError(404, "not-found", `Node "${id}" does not exist.`);
    const results = [];
    for (const raw of body.edges as unknown[]) {
      const e = obj(raw, "Each edge");
      for (const k of Object.keys(e)) {
        if (!["type", "to", "confidence", "state", "evidence", "layer"].includes(k)) throw new HttpError(400, "bad-request", `Unknown edge field "${k}".`);
      }
      const proposal = { ...e, from: id } as unknown as EdgeProposal;
      const decision = gate(autonomy, {
        class: proposal.layer === "working" ? "working.write" : "core.write",
        actor: "agent",
        domain: from.domain ?? undefined,
        target_type: from.type,
        confidence: typeof proposal.confidence === "number" ? proposal.confidence : undefined,
        targets: [id!, String(e.to)],
        summary: `set_edges ${String(e.type)} ${id} -> ${String(e.to)}`,
      });
      // Below confidence.trusted the stored edge is itself the review-queue entry (03 · Edge confidence).
      if (decision.outcome === "queue" && decision.level === "propose") {
        results.push(queued(decision));
        continue;
      }
      results.push(await proposeEdge(store, model, settings, proposal));
    }
    return { results };
  };

  const promoteRoute: Route = async (req, [id]) => {
    const body = obj(await readBody(req), "The body");
    const node = await store.graph.getNode(id!);
    if (!node) throw new HttpError(404, "not-found", `Node "${id}" does not exist.`);
    if (typeof body.merge_into === "string") {
      const decision = gate(autonomy, { class: "working.merge", actor: "agent", targets: [id!, body.merge_into], summary: `merge ${id} into ${body.merge_into}` });
      if (decision.outcome === "queue") {
        await store.graph.updateNode(id!, { props: { merge_proposal: { into: body.merge_into, by: "agent" } } });
        return queued(decision);
      }
      return mergeWorking(store, model, settings, id!, body.merge_into);
    }
    if (typeof body.type !== "string" || typeof body.confidence !== "number") {
      throw new WorkingError("bad-request", 'promote needs {"type", "confidence"} or {"merge_into"}.');
    }
    const type = model.types.find((t) => t.name === body.type);
    const decision = gate(autonomy, {
      class: "working.promote",
      actor: "agent",
      domain: type?.domain,
      target_type: body.type,
      confidence: body.confidence,
      targets: [id!],
      summary: `promote ${id} to ${body.type}`,
    });
    if (decision.outcome === "queue") {
      await store.graph.updateNode(id!, { props: { promotion_proposal: { type: body.type, confidence: body.confidence, by: "agent" } } });
      return queued(decision);
    }
    return promote(store, model, settings, {
      id: id!,
      type: body.type,
      confidence: body.confidence,
      props: body.props === undefined ? undefined : obj(body.props, '"props"'),
      created_by: typeof body.created_by === "string" ? body.created_by : undefined,
    });
  };

  const rememberRoute: Route = async (req) => {
    const request = parseRememberRequest(await readBody(req));
    const decision = gate(autonomy, { class: "working.write", actor: "agent", targets: [], summary: `remember ${request.title}` });
    if (decision.outcome === "queue") return queued(decision);
    return remember(store, model, settings, request);
  };

  return [
    { pattern: /^\/working$/, methods: { POST: rememberRoute } },
    { pattern: /^\/working\/([^/]+)\/promote$/, methods: { POST: promoteRoute } },
    { pattern: /^\/nodes\/([^/]+)\/edges$/, methods: { PUT: setEdges } },
  ];
}
