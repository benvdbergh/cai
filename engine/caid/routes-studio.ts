// caid handlers for the Studio operations in engine/api/studio-ops.ts (FEAT-035, FEAT-036, FEAT-040):
// `working.list`, `working.archive`, `nodes.create`, `nodes.retire` and `ingest.folders.graduate`.
import { ApiError } from "../api/index.ts";
import { type AutonomyGate, DEFAULT_LEVELS } from "../autonomy/index.ts";
import { createEntity, type GraphSettings, retireNode, type RetireStatus } from "../graph/index.ts";
import { FolderEnforcementError, graduateFolder, graduationPreview, ungraduateFolder } from "../ingest/folders/index.ts";
import type { ModelLoadResult } from "../model/load.ts";
import type { Store } from "../store/index.ts";
import { archiveWorking, listWorking } from "../working/index.ts";
import { deleteViewpoint, getViewpoint, listViewpoints, runViewpoint, saveViewpoint, ViewpointError } from "../viewpoints/index.ts";
import type { Route } from "./dispatch.ts";
import type { RequestContext } from "./service.ts";

export interface StudioRouteContext {
  store: Store;
  model: ModelLoadResult;
  settings: GraphSettings;
  autonomy: AutonomyGate;
  workspaceDir: string;
}

export function studioHandlers(c: StudioRouteContext): Record<string, Route> {
  const { store, model, settings, autonomy } = c;
  return {
    "working.list": async ({ query }) => ({
      ...(await listWorking(store, {
        limit: typeof query.limit === "number" ? query.limit : undefined,
        include_archived: query.include_archived === true,
      })),
      promotion_level: autonomy.settings.levels["working.promote"] ?? DEFAULT_LEVELS["working.promote"],
    }),
    "working.archive": async ({ params }) => archiveWorking(store, params.id!),
    "nodes.create": {
      facts: (ctx) => {
        const type = model.types.find((t) => t.name === ctx.body.type);
        return {
          domain: type?.domain,
          target_type: typeof ctx.body.type === "string" ? ctx.body.type : undefined,
          confidence: typeof ctx.body.confidence === "number" ? ctx.body.confidence : 1,
          targets: [],
          summary: `create ${String(ctx.body.type)} ${String(ctx.body.title)}`,
        };
      },
      run: async ({ body, actor }) =>
        createEntity(store, model, settings, {
          type: body.type as string,
          title: body.title as string,
          summary: body.summary as string | undefined,
          state: body.state as "baseline" | "target" | undefined,
          confidence: body.confidence as number | undefined,
          evidence: body.evidence as string[] | undefined,
          props: body.props as Record<string, unknown> | undefined,
          created_by: typeof body.created_by === "string" ? body.created_by : actor,
        }),
    },
    "nodes.retire": {
      facts: async ({ params }) => {
        const node = await store.graph.getNode(params.id!);
        if (!node) throw new ApiError("not-found", `Node "${params.id}" does not exist.`);
        return { domain: node.domain ?? undefined, target_type: node.type, targets: [node.id], summary: `retire ${node.id}` };
      },
      run: async ({ params, body }) => retireNode(store, params.id!, (body.status as RetireStatus | undefined) ?? "deprecated"),
    },
    // 00 · Principle 9: a settings write is shown as a diff first and can be undone (`undo: true`).
    "ingest.folders.graduate": async ({ body }) => {
      const folder = body.folder as string;
      const dryRun = body.dry_run !== false;
      const undo = body.undo === true;
      try {
        const preview = await graduationPreview(store, c.workspaceDir, folder, undo);
        const diff = [...preview.before.filter((f) => !preview.after.includes(f)).map((f) => `- validation.enforced_folders: ${f}`), ...preview.after.filter((f) => !preview.before.includes(f)).map((f) => `+ validation.enforced_folders: ${f}`)];
        if (!dryRun) {
          if (undo) ungraduateFolder(c.workspaceDir, folder);
          else await graduateFolder(store, c.workspaceDir, folder);
        }
        return { folder: preview.folder, dry_run: dryRun, undo, diff, enforced_folders: preview.after, coverage: preview.coverage };
      } catch (e) {
        if (e instanceof FolderEnforcementError) throw new ApiError("conflict", e.message);
        throw e;
      }
    },
  };
}

/** Saved viewpoints (FEAT-037; 03 · Viewpoint definition). Saves and deletes are `viewpoint.change`. */
export function viewpointHandlers(c: Pick<StudioRouteContext, "store" | "model" | "workspaceDir">): Record<string, Route> {
  const { store, model, workspaceDir } = c;
  const guard = <T>(work: () => T): T => {
    try {
      return work();
    } catch (e) {
      if (e instanceof ViewpointError) throw new ApiError(e.code, e.message, e.issues.length > 0 ? e.issues.map((message) => ({ path: "/viewpoint", rule: "model", message })) : undefined);
      throw e;
    }
  };
  const facts = (summary: string) => (ctx: RequestContext) => ({ targets: [], summary: `${summary} ${ctx.params.id}` });
  return {
    "viewpoints.list": async () => guard(() => ({ viewpoints: listViewpoints(workspaceDir) })),
    "viewpoints.get": async ({ params }) => guard(() => ({ viewpoint: getViewpoint(workspaceDir, params.id!) })),
    "viewpoints.save": {
      facts: facts("save viewpoint"),
      run: async ({ params, body, actor }) => guard(() => saveViewpoint(workspaceDir, model, params.id!, body.viewpoint, actor)),
    },
    "viewpoints.delete": {
      facts: facts("delete viewpoint"),
      run: async ({ params }) => guard(() => deleteViewpoint(workspaceDir, params.id!)),
    },
    "viewpoints.run": async ({ params }) => runViewpoint(store, model, guard(() => getViewpoint(workspaceDir, params.id!))),
  };
}
