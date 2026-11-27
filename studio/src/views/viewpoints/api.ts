import { fixtureBundle } from "./fixture.ts";
import type { ViewpointBundle } from "./types.ts";

// engine/api/operations.ts has no viewpoint operation on 2026-11-25.
// Absent paths: GET /viewpoints, GET /viewpoints/{id}, PUT /viewpoints/{id}, DELETE /viewpoints/{id}, POST /viewpoints/{id}/run.
export const VIEWPOINT_ROUTES: string[] = [];

export function loadViewpointBundle(): Promise<ViewpointBundle> {
  if (VIEWPOINT_ROUTES.length > 0) {
    return Promise.reject(new Error("Viewpoint route is not wired."));
  }
  return Promise.resolve(structuredClone(fixtureBundle));
}
