import type { ComponentType } from "react";
import type { ViewId } from "../catalog.ts";
import { View as CompletenessView } from "../views/completeness/View.tsx";
import { View as DomainsView } from "../views/domains/View.tsx";
import { View as FrontMatterView } from "../views/front-matter/View.tsx";
import { View as GraphExplorerView } from "../views/graph-explorer/View.tsx";
import { View as HealthView } from "../views/health/View.tsx";
import { View as IngestView } from "../views/ingest/View.tsx";
import { View as NotificationsView } from "../views/notifications/View.tsx";
import { View as RelationVocabularyView } from "../views/relation-vocabulary/View.tsx";
import { View as ReviewView } from "../views/review/View.tsx";
import { View as SettingsView } from "../views/settings/View.tsx";
import { View as ViewpointsView } from "../views/viewpoints/View.tsx";
import { View as WorkingMemoryView } from "../views/working-memory/View.tsx";
import { View as WorkspaceView } from "../views/workspace/View.tsx";

/** One React view for each studio tab. */
export const STUDIO_VIEWS: Record<ViewId, ComponentType> = {
  ingest: IngestView,
  domains: DomainsView,
  "relation-vocabulary": RelationVocabularyView,
  viewpoints: ViewpointsView,
  review: ReviewView,
  notifications: NotificationsView,
  "working-memory": WorkingMemoryView,
  settings: SettingsView,
  health: HealthView,
  "front-matter": FrontMatterView,
  completeness: CompletenessView,
  "graph-explorer": GraphExplorerView,
  workspace: WorkspaceView,
};

export function studioView(viewId: ViewId): ComponentType {
  return STUDIO_VIEWS[viewId];
}
