import { createElement } from "react";
import { createRoot } from "react-dom/client";
import type { VsCodeApi } from "../caid/browser.ts";
import { SidebarWebview } from "../sidebar/SidebarWebview.tsx";
import type { SidebarState } from "../sidebar/types.ts";
import "../ui/theme.css";
import { applyAccentStyle } from "./html.ts";

function acquireHostApi(): VsCodeApi | undefined {
  const host = globalThis as { acquireVsCodeApi?: () => VsCodeApi };
  if (typeof host.acquireVsCodeApi !== "function") return undefined;
  try {
    return host.acquireVsCodeApi();
  } catch {
    return undefined;
  }
}

function readInitialState(): SidebarState | undefined {
  const node = document.querySelector("#cai-initial-state");
  if (!node?.textContent) return undefined;
  try {
    const parsed: unknown = JSON.parse(node.textContent);
    if (typeof parsed === "object" && parsed !== null) {
      return parsed as SidebarState;
    }
  } catch {
    // Fall back to defaultSidebarState inside SidebarWebview.
  }
  return undefined;
}

window.addEventListener("message", (event: MessageEvent) => {
  const data = event.data as { type?: unknown; accent?: unknown } | null;
  if (data && data.type === "cai-accent") {
    const accent = typeof data.accent === "string" ? data.accent : undefined;
    applyAccentStyle(document.body.style, accent);
  }
});

const vscodeApi = acquireHostApi();
const mount = document.querySelector("#cai-view");
if (mount instanceof HTMLElement) {
  createRoot(mount).render(
    createElement(SidebarWebview, {
      hostApi: vscodeApi,
      initialState: readInitialState(),
    }),
  );
}
