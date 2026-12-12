// The autonomy gate of the dispatcher (FEAT-006, FEAT-016 behaviour 3). caid checks each call
// against its operation's `actionClass` before the handler runs. A handler checks the levels
// itself only when its operation sets `gatesItems`.
import { ApiError, isWrite, type Operation } from "../api/index.ts";
import { type Action, type AutonomyGate, decide, type Decision } from "../autonomy/index.ts";

/** What a handler gets: the checked inputs of one request, and who is calling (FEAT-016). */
export interface RequestContext {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: Record<string, unknown>;
  /** `agent` when cai-mcp calls for an agent (the cai-actor header); otherwise a user action. */
  actor: "agent" | "user";
  profile?: string;
}

export type Handler = (ctx: RequestContext) => Promise<unknown>;

/** What the gate needs from one call, apart from the class and the caller. */
export type ActionFacts = Omit<Action, "class" | "actor" | "profile">;

/** A handler with the facts the gate reads before it runs. `facts` may throw not-found or conflict. */
export interface GatedHandler {
  facts: (ctx: RequestContext) => ActionFacts | Promise<ActionFacts>;
  run: Handler;
}

export type Route = Handler | GatedHandler;

export const queued = (decision: Decision) => ({ status: "queued" as const, decision: { class: decision.class, level: decision.level, reason: decision.reason } });

/** Check one action for the caller of `ctx` and log it. Refused: 403 blocked. */
export function gate(autonomy: AutonomyGate, ctx: RequestContext, action: Omit<Action, "actor" | "profile">): Decision {
  const decision = autonomy.check({ ...action, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) });
  if (decision.outcome === "refuse") throw new ApiError("blocked", decision.reason);
  return decision;
}

/** The handler caid runs for `op`: the autonomy gate first, then the route. */
export function gateOperation(op: Operation, route: Route, autonomy: AutonomyGate): Handler {
  const run = typeof route === "function" ? route : route.run;
  const facts = typeof route === "function" ? undefined : route.facts;
  if (op.gatesItems) return run;
  const cls = op.actionClass;
  if (cls === undefined) {
    if (!isWrite(op)) return run;
    return async (ctx) => {
      if (ctx.actor === "agent") throw new ApiError("blocked", `${op.method} ${op.path} is for users only. An agent cannot call it.`);
      return run(ctx);
    };
  }
  return async (ctx) => {
    const action: Action = { summary: op.id, ...(facts ? await facts(ctx) : {}), class: cls, actor: ctx.actor, ...(ctx.profile ? { profile: ctx.profile } : {}) };
    let decision = decide(autonomy.settings, action);
    if (op.agentHold && ctx.actor === "agent" && decision.outcome === "execute") {
      decision = { class: decision.class, level: "propose", outcome: "queue", notify: false, reason: op.agentHold };
    }
    autonomy.record(action, decision);
    if (decision.outcome === "refuse") throw new ApiError("blocked", decision.reason);
    if (decision.outcome === "queue") return queued(decision);
    return run(ctx);
  };
}
