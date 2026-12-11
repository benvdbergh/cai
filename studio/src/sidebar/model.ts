/** The side panel's state before caid answers: the open workspace, if any, and no counts. */
import type { SidebarState, SidebarWorkspace } from "./types.ts";

export const NO_WORKSPACE: SidebarWorkspace = { name: "No workspace", path: "" };

export function emptySidebarState(workspace: SidebarWorkspace = NO_WORKSPACE): SidebarState {
  return { workspace, domains: [], viewpoints: [], badges: {} };
}
