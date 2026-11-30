import { createElement, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { installCaidBridge, type VsCodeApi } from "../caid/browser.ts";
import { isViewId } from "../catalog.ts";
import "../ui/theme.css";
import type { LiveWorkspace } from "../views/workspace/fixture.ts";
import { studioView } from "./studio-views.ts";

function bindHostBridge(): void {
  const host = globalThis as { acquireVsCodeApi?: () => VsCodeApi };
  if (typeof host.acquireVsCodeApi !== "function") return;
  try {
    installCaidBridge(host.acquireVsCodeApi());
  } catch {
    // A second call throws. The first call already bound the bridge.
  }
}

bindHostBridge();

const mount = document.querySelector("#cai-view");
const viewId = mount?.getAttribute("data-view-id") ?? "";
if (mount instanceof HTMLElement && isViewId(viewId)) {
  const name = mount.getAttribute("data-workspace-name") ?? "";
  const path = mount.getAttribute("data-workspace-path") ?? "";
  const domainId = mount.getAttribute("data-domain-id") ?? "";
  const live: LiveWorkspace | undefined =
    viewId === "workspace" && name !== "" && path !== "" ? { name, path } : undefined;
  const filter = mount.getAttribute("data-filter") ?? "";
  const props: { live?: LiveWorkspace; initialDomainId?: string; domainId?: string; initialId?: string } = {};
  if (live) props.live = live;
  if (viewId === "domains" && domainId !== "") props.initialDomainId = domainId;
  if (viewId === "completeness" && filter !== "") props.domainId = filter;
  if (viewId === "viewpoints" && filter !== "") props.initialId = filter;
  const view = studioView(viewId) as ComponentType<typeof props>;
  createRoot(mount).render(createElement(view, props));
}
