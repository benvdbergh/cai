/** Shared state and message types for the Studio sidebar webview and preview. */
import type { ViewId } from "../catalog.ts";

export interface SidebarWorkspace {
  name: string;
  path: string;
  branch?: string;
}

export interface SidebarDomain {
  id: string;
  title: string;
}

export interface SidebarViewpoint {
  id: string;
  title: string;
  tag?: "agent" | "draft" | "target";
}

export interface SidebarBadges {
  ingest?: number;
  review?: number;
  notifications?: number;
  workingMemory?: number;
  frontMatter?: number;
  health?: number;
}

export interface SidebarState {
  workspace: SidebarWorkspace;
  domains: readonly SidebarDomain[];
  viewpoints: readonly SidebarViewpoint[];
  badges: SidebarBadges;
  /** Active Studio item id: e.g. "ingest", "domains:organization", "viewpoints:capability-heatmap". */
  activeId?: string;
}

/** Messages posted from the sidebar webview to the extension host. */
export type SidebarToHostMessage =
  | { type: "cai-sidebar-ready" }
  | {
      type: "cai-sidebar-open";
      viewId: ViewId;
      domainId?: string;
      domainTitle?: string;
      filter?: string;
    }
  | { type: "cai-sidebar-switch-workspace" }
  | { type: "cai-sidebar-create-viewpoint" };

/** Messages posted from the extension host to the sidebar webview. */
export interface HostToSidebarMessage {
  type: "cai-sidebar-state";
  state: SidebarState;
}

export function isHostToSidebarMessage(value: unknown): value is HostToSidebarMessage {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<HostToSidebarMessage>;
  return candidate.type === "cai-sidebar-state" && typeof candidate.state === "object" && candidate.state !== null;
}

export function isSidebarToHostMessage(value: unknown): value is SidebarToHostMessage {
  if (typeof value !== "object" || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return (
    type === "cai-sidebar-ready" ||
    type === "cai-sidebar-open" ||
    type === "cai-sidebar-switch-workspace" ||
    type === "cai-sidebar-create-viewpoint"
  );
}
