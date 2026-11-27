import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isViewId } from "../catalog.ts";
import type { LiveWorkspace } from "../views/workspace/fixture.ts";
import { studioView } from "./studio-views.ts";

/** Render one studio view to HTML. The extension host does this. The webview script does it again. */
export function renderStudioView(viewId: string, live?: LiveWorkspace): string {
  if (!isViewId(viewId)) {
    throw new Error("Unknown view.");
  }
  const view = studioView(viewId) as ComponentType<{ live?: LiveWorkspace }>;
  const html = renderToStaticMarkup(createElement(view, live ? { live } : {}));
  if (html.trim() === "") {
    throw new Error("The view could not open.");
  }
  return html;
}
