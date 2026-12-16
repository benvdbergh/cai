import * as vscode from "vscode";
import { isCaidCall, isOpenNote, isOpenView, isShowProblems, type OpenNoteMessage } from "../caid/protocol.ts";
import { accentColor, CREATE_VIEWPOINT_FILTER, isViewId, viewTitle, type ViewId } from "../catalog.ts";
import { forwardCaidCall } from "./caid-call.ts";
import { viewErrorDocument, webviewDocument } from "./html.ts";
import { activeEditorPath } from "./active-file.ts";
import { connectedCaid, locateOpenWorkspace, onLiveWorkspaceCacheClear, type ConnectedCaid } from "./live-workspace.ts";
import { PROBLEMS_COMMAND } from "./lifecycle-core.ts";
import { notePathOf, trustedFile } from "./open-note.ts";
import { studioPanelKey } from "./route.ts";

/** Views that read the running caid. Fixture-only views stay out of this set. */
const CAID_VIEWS = new Set([
  "ingest",
  "domains",
  "relation-vocabulary",
  "review",
  "notifications",
  "working-memory",
  "graph-explorer",
]);

/**
 * Views that keep their page while the tab is hidden: the Graph explorer, whose 3D scene is costly
 * to rebuild, and the views that hold input the user has not saved yet. The read-only views
 * (Health, Completeness, Front matter, Notifications) drop their page and reload when shown again.
 */
const RETAINED_VIEWS: ReadonlySet<ViewId> = new Set<ViewId>([
  "graph-explorer",
  "domains",
  "ingest",
  "relation-vocabulary",
  "review",
  "viewpoints",
  "working-memory",
]);

export function retainsContext(viewId: ViewId): boolean {
  return RETAINED_VIEWS.has(viewId);
}

const openPanels = new Map<string, vscode.WebviewPanel>();
const panelSessions = new Set<SessionHandle>();
const panelActiveIds = new Map<string, string>();
const activeListeners = new Set<(activeId: string | undefined) => void>();
const writeListeners = new Set<() => void>();
let currentActiveId: string | undefined;

/** Invalidate cached caid sessions on every open panel. */
export function resetPanelSessions(): void {
  for (const session of panelSessions) session.reset();
}

if (typeof onLiveWorkspaceCacheClear === "function") {
  onLiveWorkspaceCacheClear(resetPanelSessions);
}

function setActivePanelId(next: string | undefined): void {
  if (currentActiveId === next) return;
  currentActiveId = next;
  for (const listener of activeListeners) listener(next);
}

export function getActivePanelId(): string | undefined {
  return currentActiveId;
}

export function onActivePanelChange(listener: (activeId: string | undefined) => void): () => void {
  activeListeners.add(listener);
  return () => {
    activeListeners.delete(listener);
  };
}

/**
 * Called after a view's write to caid succeeded, such as marking notifications seen or deciding a
 * review item, so the side panel can read its counts again (FEAT-062).
 */
export function onCaidWrite(listener: () => void): () => void {
  writeListeners.add(listener);
  return () => {
    writeListeners.delete(listener);
  };
}

export function clearOpenViews(): void {
  openPanels.clear();
  panelSessions.clear();
  panelActiveIds.clear();
  activeListeners.clear();
  writeListeners.clear();
  currentActiveId = undefined;
}

/** Push a live accent color update to every open studio webview panel. */
export function broadcastAccent(accent: string | undefined): void {
  for (const panel of openPanels.values()) {
    try {
      void panel.webview.postMessage({ type: "cai-accent", accent });
    } catch {
      // Panel disposed.
    }
  }
}

function sidebarActiveId(viewId: ViewId, domainId?: string, filter?: string): string {
  if (viewId === "domains" && domainId) return `domains:${domainId}`;
  if (viewId === "viewpoints" && filter && filter !== CREATE_VIEWPOINT_FILTER) {
    return `viewpoints:${filter}`;
  }
  return viewId;
}

/** These views take a filter from another view: a domain id, a viewpoint id, or a node id. Domains routes its id as a tab. */
const FILTER_VIEWS = new Set(["completeness", "viewpoints", "graph-explorer"]);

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
  const activeId = sidebarActiveId(viewId, routedDomain, routedFilter);
  try {
    const existing = openPanels.get(key);
    if (existing) {
      if (routedFilter) {
        panelActiveIds.set(key, activeId);
        paint(existing, context, viewId, existing.title, { filter: routedFilter });
      }
      setActivePanelId(panelActiveIds.get(key) ?? activeId);
      existing.reveal(vscode.ViewColumn.Active);
      return;
    }
    const title = studioTabTitle(viewId, routedDomain, domainTitle);
    const panel = vscode.window.createWebviewPanel("cai.view", title, vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: retainsContext(viewId),
      localResourceRoots: [context.extensionUri],
    });
    openPanels.set(key, panel);
    panelActiveIds.set(key, activeId);
    setActivePanelId(activeId);
    context.subscriptions.push(panel);
    const starts = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
    const session = openSession(starts);
    panelSessions.add(session);
    const reads = CAID_VIEWS.has(viewId);
    if (reads) void session.get();
    const listener = panel.webview.onDidReceiveMessage((message: unknown) => {
      if (isOpenNote(message)) return openNote(session, starts, message);
      if (isOpenView(message)) return openFromView(context, message.view, message.filter);
      if (isShowProblems(message)) return showProblems();
      return answerCaid(panel, reads ? session : undefined, message);
    });
    context.subscriptions.push(listener);
    const viewStateListener = panel.onDidChangeViewState?.((event) => {
      if (event.webviewPanel.active) {
        setActivePanelId(panelActiveIds.get(key));
      }
    });
    if (viewStateListener) context.subscriptions.push(viewStateListener);
    panel.onDidDispose(() => {
      const disposedActive = panelActiveIds.get(key);
      openPanels.delete(key);
      panelSessions.delete(session);
      panelActiveIds.delete(key);
      listener.dispose();
      viewStateListener?.dispose();
      if (currentActiveId === disposedActive) {
        setActivePanelId(undefined);
      }
    });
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

interface SessionHandle {
  get: () => Promise<ConnectedCaid | undefined>;
  reset: () => void;
}

/** Read the shared session. Read again when the previous read missed or was reset. */
function openSession(starts: readonly string[]): SessionHandle {
  let pending: Promise<ConnectedCaid | undefined> | undefined;
  return {
    get() {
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
    },
    reset() {
      pending = undefined;
    },
  };
}

/** Open a note from the connected workspace, or from the open folder when caid is down. A node id needs caid. */
async function openNote(
  session: SessionHandle,
  starts: readonly string[],
  message: OpenNoteMessage,
): Promise<void> {
  try {
    const live = await session.get();
    let path: string | undefined;
    if ("path" in message) {
      path = message.path;
    } else {
      const answer = await forwardCaidCall(live, "GET", `/node/${encodeURIComponent(message.node)}`, undefined);
      path = answer.kind === "ok" ? notePathOf(answer.body) : undefined;
      if (!path) {
        void vscode.window.showWarningMessage(
          answer.kind === "timeout"
            ? `caid did not respond in time. The note of ${message.node} did not open.`
            : answer.down
              ? `caid is down. The note of ${message.node} did not open.`
              : `${message.node} has no note in the vault.`,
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
  session: SessionHandle | undefined,
  message: unknown,
): Promise<void> {
  if (!isCaidCall(message)) return;
  try {
    const live = session ? await session.get() : undefined;
    let result = await forwardCaidCall(live, message.method, message.path, message.body);
    // Only reset and retry when caid was actually unreachable; never reset on timeout or blocked path.
    if (session && live && result.kind === "unreachable") {
      session.reset();
      const refreshed = await session.get();
      if (refreshed && refreshed.baseUrl !== live.baseUrl) {
        result = await forwardCaidCall(refreshed, message.method, message.path, message.body);
      }
    }
    if (result.kind === "ok" && message.method !== "GET") {
      for (const listener of writeListeners) listener();
    }
    await panel.webview.postMessage({
      type: "cai-result",
      id: message.id,
      kind: result.kind,
      down: result.down,
      status: result.status,
      body: result.body,
      ...(result.message !== undefined ? { message: result.message } : {}),
      ...(result.elapsedMs !== undefined ? { elapsedMs: result.elapsedMs } : {}),
    });
  } catch (error) {
    try {
      await panel.webview.postMessage({
        type: "cai-result",
        id: message.id,
        kind: "host_error",
        down: false,
        status: 0,
        body: {},
        message: error instanceof Error ? error.message : "The extension host failed to forward the call.",
      });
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
  options?: { domainId?: string; filter?: string },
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
