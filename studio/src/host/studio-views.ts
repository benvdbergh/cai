import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { ViewId } from "../catalog.ts";

type ViewModule = { default: ComponentType };

/** Dynamic loaders so Vite splits each studio view into its own chunk. */
const VIEW_LOADERS: Record<ViewId, () => Promise<ViewModule>> = {
  ingest: () => import("../views/ingest/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  domains: () => import("../views/domains/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  "relation-vocabulary": () =>
    import("../views/relation-vocabulary/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  viewpoints: () => import("../views/viewpoints/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  review: () => import("../views/review/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  notifications: () => import("../views/notifications/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  "working-memory": () =>
    import("../views/working-memory/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  health: () => import("../views/health/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  "front-matter": () => import("../views/front-matter/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  completeness: () => import("../views/completeness/View.tsx").then((m) => ({ default: m.View as ComponentType })),
  "graph-explorer": () =>
    import("../views/graph-explorer/View.tsx").then((m) => ({ default: m.LiveView as ComponentType })),
};

/** One lazy React view for each studio tab. */
export const STUDIO_VIEWS: Record<ViewId, LazyExoticComponent<ComponentType>> = {
  ingest: lazy(VIEW_LOADERS.ingest),
  domains: lazy(VIEW_LOADERS.domains),
  "relation-vocabulary": lazy(VIEW_LOADERS["relation-vocabulary"]),
  viewpoints: lazy(VIEW_LOADERS.viewpoints),
  review: lazy(VIEW_LOADERS.review),
  notifications: lazy(VIEW_LOADERS.notifications),
  "working-memory": lazy(VIEW_LOADERS["working-memory"]),
  health: lazy(VIEW_LOADERS.health),
  "front-matter": lazy(VIEW_LOADERS["front-matter"]),
  completeness: lazy(VIEW_LOADERS.completeness),
  "graph-explorer": lazy(VIEW_LOADERS["graph-explorer"]),
};

export function studioView(viewId: ViewId): LazyExoticComponent<ComponentType> {
  return STUDIO_VIEWS[viewId];
}

/** Load one studio view module directly (used by Node SSR tests). */
export async function loadStudioView(viewId: ViewId): Promise<ComponentType> {
  return (await VIEW_LOADERS[viewId]()).default;
}
