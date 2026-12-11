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

/** Collapsed groups saved in the webview state. The page reloads when the side bar is shown again. */
function savedCollapsed(hostApi: VsCodeApi | undefined): Record<string, boolean> | undefined {
  try {
    const saved = hostApi?.getState?.() as { collapsed?: unknown } | undefined;
    const collapsed = saved?.collapsed;
    if (typeof collapsed !== "object" || collapsed === null) return undefined;
    return Object.fromEntries(Object.entries(collapsed).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"));
  } catch {
    return undefined;
  }
}

export function SidebarWebview({ hostApi, initialState }: SidebarWebviewProps): ReactElement {
  const [state, setState] = useState<SidebarState>(() => initialState ?? EMPTY_STATE);
  const [initialCollapsed] = useState(() => savedCollapsed(hostApi));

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
      initialCollapsed={initialCollapsed}
      onCollapsedChange={(collapsed) => {
        try {
          hostApi?.setState?.({ collapsed });
        } catch {
          // Host unavailable; the groups open again next time.
        }
      }}
    />
  );
}
