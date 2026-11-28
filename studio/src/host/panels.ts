import * as vscode from "vscode";
import { isCaidCall } from "../caid/protocol.ts";
import { accentColor, isViewId, viewTitle, type ViewId } from "../catalog.ts";
import type { LiveWorkspace } from "../views/workspace/fixture.ts";
import { forwardCaidCall } from "./caid-call.ts";
import { viewErrorDocument, webviewDocument } from "./html.ts";
import { activeEditorPath } from "./active-file.ts";
import { connectedCaid, connectedWorkspace, locateOpenWorkspace, type ConnectedCaid } from "./live-workspace.ts";
import { studioPanelKey } from "./route.ts";

/** Views that read the running caid. Fixture-only views stay out of this set. */
const CAID_VIEWS = new Set(["ingest", "domains", "relation-vocabulary", "review", "working-memory"]);

const openPanels = new Map<string, vscode.WebviewPanel>();

export function clearOpenViews(): void {
  openPanels.clear();
}

export function openStudioView(
  context: vscode.ExtensionContext,
  viewId: string,
  domainId?: string,
  domainTitle?: string,
): void {
  if (!isViewId(viewId)) {
    return;
  }
  const routedDomain = viewId === "domains" && domainId ? domainId : undefined;
  const key = studioPanelKey(viewId, routedDomain);
  try {
    const existing = openPanels.get(key);
    if (existing) {
      existing.reveal(vscode.ViewColumn.Active);
      return;
    }
    const title = studioTabTitle(viewId, routedDomain, domainTitle);
    const panel = vscode.window.createWebviewPanel("cai.view", title, vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [context.extensionUri],
    });
    openPanels.set(key, panel);
    context.subscriptions.push(panel);
    const starts = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
    const session = CAID_VIEWS.has(viewId) ? openSession(starts) : undefined;
    if (session) void session();
    const listener = panel.webview.onDidReceiveMessage((message: unknown) => answerCaid(panel, session, message));
    context.subscriptions.push(listener);
    panel.onDidDispose(() => {
      openPanels.delete(key);
      listener.dispose();
    });
    if (viewId === "workspace") {
      openWorkspace(panel, context, title);
      return;
    }
    paint(panel, context, viewId, title, { domainId: routedDomain });
  } catch {
    // A view error must not throw into the side panel.
  }
}

function studioTabTitle(viewId: ViewId, domainId: string | undefined, domainTitle: string | undefined): string {
  if (viewId === "domains" && domainId) {
    const label = domainTitle?.trim() ?? "";
    if (label !== "") return label;
    return domainId;
  }
  return viewTitle(viewId);
}

function openWorkspace(panel: vscode.WebviewPanel, context: vscode.ExtensionContext, title: string): void {
  const starts = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
  let known: string | undefined;
  try {
    known = locateOpenWorkspace(starts, activeEditorPath());
  } catch {
    known = undefined;
  }
  if (!known) paint(panel, context, "workspace", title);
  void connectedWorkspace(starts, activeEditorPath()).then(
    (live) => {
      if (!openPanels.has("workspace")) return;
      if (!live && !known) return;
      paint(panel, context, "workspace", title, { live });
    },
    () => {
      if (!openPanels.has("workspace") || !known) return;
      paint(panel, context, "workspace", title);
    },
  );
}

/** Read the shared session. Read again when the previous read missed. */
function openSession(starts: readonly string[]): () => Promise<ConnectedCaid | undefined> {
  let pending: Promise<ConnectedCaid | undefined> | undefined;
  return () => {
    if (pending) return pending;
    let run: Promise<ConnectedCaid | undefined>;
    run = connectedCaid(starts, activeEditorPath())
      .catch(() => undefined)
      .then((live) => {
        if (pending === run && !live) pending = undefined;
        return live;
      });
    pending = run;
    return run;
  };
}

async function answerCaid(
  panel: vscode.WebviewPanel,
  session: (() => Promise<ConnectedCaid | undefined>) | undefined,
  message: unknown,
): Promise<void> {
  if (!isCaidCall(message)) return;
  try {
    let live = session ? await session() : undefined;
    if (session && !live) live = await session();
    const result = await forwardCaidCall(live, message.method, message.path, message.body);
    await panel.webview.postMessage({
      type: "cai-result",
      id: message.id,
      down: result.down,
      status: result.status,
      body: result.body,
    });
  } catch {
    try {
      await panel.webview.postMessage({ type: "cai-result", id: message.id, down: true, status: 0, body: {} });
    } catch {
      // The webview is gone.
    }
  }
}

function paint(
  panel: vscode.WebviewPanel,
  context: vscode.ExtensionContext,
  viewId: string,
  title: string,
  options?: { domainId?: string; live?: LiveWorkspace },
): void {
  try {
    const css = panel.webview.asWebviewUri(
      vscode.Uri.joinPath(context.extensionUri, "out", "webview", "webview.css"),
    );
    const script = panel.webview.asWebviewUri(
      vscode.Uri.joinPath(context.extensionUri, "out", "webview", "webview.js"),
    );
    const setting = vscode.workspace.getConfiguration().get<string>("studio.highlight_color");
    panel.webview.html = webviewDocument({
      title,
      viewId,
      domainId: options?.domainId,
      body: "",
      cssHref: css.toString(),
      scriptHref: script.toString(),
      cspSource: panel.webview.cspSource,
      accent: accentColor(setting),
      live: options?.live,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The view could not open.";
    panel.webview.html = viewErrorDocument({
      title,
      message,
      cspSource: panel.webview.cspSource,
    });
  }
}
