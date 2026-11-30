import * as vscode from "vscode";
import { isCaidCall, isOpenNote, isOpenView, isShowProblems, type OpenNoteMessage } from "../caid/protocol.ts";
import { accentColor, isViewId, viewTitle, type ViewId } from "../catalog.ts";
import type { LiveWorkspace } from "../views/workspace/fixture.ts";
import { forwardCaidCall } from "./caid-call.ts";
import { viewErrorDocument, webviewDocument } from "./html.ts";
import { activeEditorPath } from "./active-file.ts";
import { connectedCaid, connectedWorkspace, locateOpenWorkspace, type ConnectedCaid } from "./live-workspace.ts";
import { PROBLEMS_COMMAND } from "./lifecycle-core.ts";
import { notePathOf, trustedFile } from "./open-note.ts";
import { studioPanelKey } from "./route.ts";

/** Views that read the running caid. Fixture-only views stay out of this set. */
const CAID_VIEWS = new Set(["ingest", "domains", "relation-vocabulary", "review", "working-memory"]);

const openPanels = new Map<string, vscode.WebviewPanel>();

export function clearOpenViews(): void {
  openPanels.clear();
}

/** These views take a filter from another view: a domain id, or a viewpoint id. Domains routes its id as a tab. */
const FILTER_VIEWS = new Set(["completeness", "viewpoints"]);

export function openStudioView(
  context: vscode.ExtensionContext,
  viewId: string,
  domainId?: string,
  domainTitle?: string,
  filter?: string,
): void {
  if (!isViewId(viewId)) {
    return;
  }
  const routedDomain = viewId === "domains" && domainId ? domainId : undefined;
  const routedFilter = FILTER_VIEWS.has(viewId) && filter ? filter : undefined;
  const key = studioPanelKey(viewId, routedDomain);
  try {
    const existing = openPanels.get(key);
    if (existing) {
      if (routedFilter) paint(existing, context, viewId, existing.title, { filter: routedFilter });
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
    const session = openSession(starts);
    const reads = CAID_VIEWS.has(viewId);
    if (reads) void session();
    const listener = panel.webview.onDidReceiveMessage((message: unknown) => {
      if (isOpenNote(message)) return openNote(session, starts, message);
      if (isOpenView(message)) return openFromView(context, message.view, message.filter);
      if (isShowProblems(message)) return showProblems();
      return answerCaid(panel, reads ? session : undefined, message);
    });
    context.subscriptions.push(listener);
    panel.onDidDispose(() => {
      openPanels.delete(key);
      listener.dispose();
    });
    if (viewId === "workspace") {
      openWorkspace(panel, context, title);
      return;
    }
    paint(panel, context, viewId, title, { domainId: routedDomain, filter: routedFilter });
  } catch {
    // A view error must not throw into the side panel.
  }
}

/** A view opens another view. The host ignores a name that is not a Studio view. */
function openFromView(context: vscode.ExtensionContext, view: string, filter: string | undefined): void {
  if (view === "domains") openStudioView(context, view, filter);
  else openStudioView(context, view, undefined, undefined, filter);
}

/**
 * Health has no live problem list, so the host publishes nothing for a check.
 * The Problems panel already holds the model findings and workspace problems (FEAT-046).
 */
async function showProblems(): Promise<void> {
  try {
    await vscode.commands.executeCommand(PROBLEMS_COMMAND);
  } catch {
    // The panel did not open. The view stays as it is.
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

/** Open a note from the connected workspace, or from the open folder when caid is down. A node id needs caid. */
async function openNote(
  session: () => Promise<ConnectedCaid | undefined>,
  starts: readonly string[],
  message: OpenNoteMessage,
): Promise<void> {
  try {
    const live = await session();
    let path: string | undefined;
    if ("path" in message) {
      path = message.path;
    } else {
      const answer = await forwardCaidCall(live, "GET", `/node/${encodeURIComponent(message.node)}`, undefined);
      path = !answer.down && answer.status === 200 ? notePathOf(answer.body) : undefined;
      if (!path) {
        void vscode.window.showWarningMessage(
          answer.down ? `caid is down. The note of ${message.node} did not open.` : `${message.node} has no note in the vault.`,
        );
        return;
      }
    }
    const workspace = live?.path ?? locateOpenWorkspace(starts, activeEditorPath());
    const target = workspace ? trustedFile(workspace, path) : undefined;
    if (!target) {
      void vscode.window.showWarningMessage(`The file ${path} is not in the vault or the model folder.`);
      return;
    }
    await vscode.window.showTextDocument(vscode.Uri.file(target.file), { preview: false });
    if (target.readOnly) await openReadOnly(path);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "The note did not open.";
    void vscode.window.showWarningMessage(reason);
  }
}

/** Model files are not edited here. When VS Code cannot set the editor read-only, say so. */
async function openReadOnly(path: string): Promise<void> {
  try {
    await vscode.commands.executeCommand("workbench.action.files.setActiveEditorReadonlyInSession");
  } catch {
    void vscode.window.showInformationMessage(`${path} opened for editing. This VS Code cannot lock it read-only.`);
  }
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
  options?: { domainId?: string; filter?: string; live?: LiveWorkspace },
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
      filter: options?.filter,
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
