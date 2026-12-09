import { useEffect, useState, type ReactElement } from "react";
import type { VsCodeApi } from "../caid/browser.ts";
import { Sidebar } from "./Sidebar.tsx";
import { isHostToSidebarMessage, type SidebarState, type SidebarToHostMessage } from "./types.ts";

const EMPTY_STATE: SidebarState = {
  workspace: { name: "", path: "" },
  domains: [],
  viewpoints: [],
  badges: {},
};

export interface SidebarWebviewProps {
  hostApi?: VsCodeApi;
  initialState?: SidebarState;
}

export function SidebarWebview({ hostApi, initialState }: SidebarWebviewProps): ReactElement {
  const [state, setState] = useState<SidebarState>(() => initialState ?? EMPTY_STATE);

  function post(message: SidebarToHostMessage): void {
    try {
      hostApi?.postMessage(message);
    } catch {
      // Host unavailable; ignore.
    }
  }

  useEffect(() => {
    function onMessage(event: MessageEvent): void {
      if (isHostToSidebarMessage(event.data)) {
        setState(event.data.state);
      }
    }
    window.addEventListener("message", onMessage);
    post({ type: "cai-sidebar-ready" });
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, [hostApi]);

  return (
    <Sidebar
      state={state}
      onOpenView={(viewId, options) => {
        post({
          type: "cai-sidebar-open",
          viewId,
          domainId: options?.domainId,
          domainTitle: options?.domainTitle,
          filter: options?.filter,
        });
      }}
      onSwitchWorkspace={() => post({ type: "cai-sidebar-switch-workspace" })}
      onCreateViewpoint={() => post({ type: "cai-sidebar-create-viewpoint" })}
    />
  );
}
