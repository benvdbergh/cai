// caid handlers for the working layer (FEAT-012, FEAT-040; 05 · HTTP API and MCP tools):
// `working.remember` (`POST /working`), `working.promote` (`POST /working/{id}/promote`, promote or
// merge with `merge_into`), `working.list` (`GET /working`) and `working.archive`.
// caid checks remember against the autonomy levels (FEAT-006) before it runs; promote checks each step here.
import { ApiError } from "../../api/index.ts";
import { type AutonomyGate, DEFAULT_LEVELS } from "../../autonomy/index.ts";
import type { GraphSettings } from "../../graph/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { archiveWorking, listWorking, liveCoreEntity, mergeWorking, parseRememberRequest, promote, remember, workingNode } from "../../working/index.ts";
import { gate, queued, type Route } from "../dispatch.ts";

export interface WorkingRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
  /** Embeds a text for remember's similarity check (FEAT-019); absent when embedding is off. */
  embedText?: (text: string) => Promise<number[]>;
}

export function workingHandlers(c: WorkingRouteContext): Record<string, Route> {
  const { store, model, settings, autonomy, embedText } = c;
  return {
    "working.remember": {
      facts: (ctx) => ({ targets: [], summary: `remember ${String(ctx.body.title)}` }),
      run: async (ctx) => remember(store, model, settings, parseRememberRequest(ctx.body), embedText ? { embed: embedText } : {}),
    },

    "working.promote": async (ctx) => {
      const id = ctx.params.id!;
      const body = ctx.body;
      // Only a live working node can be promoted or merged, queued or not (404 or 409 otherwise).
      await workingNode(store, id);
      if (typeof body.merge_into === "string") {
        if (body.type !== undefined || body.confidence !== undefined) throw new ApiError("bad-param", "promote takes either merge_into, or a type (with an optional confidence).");
        await liveCoreEntity(store, body.merge_into);
        const decision = gate(autonomy, ctx, { class: "working.merge", targets: [id, body.merge_into], summary: `merge ${id} into ${body.merge_into}` });
        if (decision.outcome === "queue") {
          await store.graph.updateNode(id, { props: { merge_proposal: { into: body.merge_into, by: ctx.actor } } });
          return queued(decision);
        }
        return mergeWorking(store, model, settings, id, body.merge_into);
      }
      if (typeof body.type !== "string") throw new ApiError("bad-param", "promote needs a type, or merge_into.");
      if (body.confidence !== undefined && body.confidence !== null && typeof body.confidence !== "number") throw new ApiError("bad-param", "confidence must be a number from 0 to 1.");
      const confidence = typeof body.confidence === "number" ? body.confidence : undefined;
      const type = model.types.find((t) => t.name === body.type);
      // FEAT-070: the level alone decides; the confidence is the new node's relevance, not a gate.
      const decision = gate(autonomy, ctx, {
        class: "working.promote",
        domain: type?.domain,
        target_type: body.type,
        targets: [id],
        summary: `promote ${id} to ${body.type}`,
      });
      if (decision.outcome === "queue") {
        await store.graph.updateNode(id, { props: { promotion_proposal: { type: body.type, ...(confidence !== undefined ? { confidence } : {}), by: ctx.actor } } });
        return queued(decision);
      }
      return promote(
        store,
        model,
        settings,
        {
          id,
          type: body.type,
          ...(confidence !== undefined ? { confidence } : {}),
          props: body.props as Record<string, unknown> | undefined,
          created_by: typeof body.created_by === "string" ? body.created_by : undefined,
        },
        undefined,
        embedText ? { embed: embedText } : undefined,
      );
    },

    "working.list": async ({ query }) => ({
      ...(await listWorking(store, {
        limit: typeof query.limit === "number" ? query.limit : undefined,
        include_archived: query.include_archived === true,
      })),
      promotion_level: autonomy.settings.levels["working.promote"] ?? DEFAULT_LEVELS["working.promote"],
    }),
    "working.archive": async ({ params }) => archiveWorking(store, params.id!),
  };
}
