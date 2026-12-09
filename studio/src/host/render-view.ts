import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isViewId } from "../catalog.ts";
import { loadStudioView } from "./studio-views.ts";

/** Render one studio view to HTML. The webview script renders the live tab. This helper stays for the unit test. */
export async function renderStudioView(viewId: string): Promise<string> {
  if (!isViewId(viewId)) {
    throw new Error("Unknown view.");
  }
  const view = await loadStudioView(viewId);
  const html = renderToStaticMarkup(createElement(view));
  if (html.trim() === "") {
    throw new Error("The view could not open.");
  }
  return html;
}
