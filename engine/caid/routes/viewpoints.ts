// caid handlers for saved viewpoints (FEAT-037; 03 · Viewpoint definition).
import { ApiError } from "../../api/index.ts";
import type { ModelLoadResult } from "../../model/load.ts";
import type { Store } from "../../store/index.ts";
import { deleteViewpoint, getViewpoint, listViewpoints, runViewpoint, saveViewpoint, ViewpointError } from "../../viewpoints/index.ts";
import type { RequestContext, Route } from "../dispatch.ts";

export interface ViewpointRouteContext {
  store: Store;
  model: ModelLoadResult;
  workspaceDir: string;
}

/** Saved viewpoints (FEAT-037; 03 · Viewpoint definition). Saves and deletes are `viewpoint.change`. */
export function viewpointHandlers(c: ViewpointRouteContext): Record<string, Route> {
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
