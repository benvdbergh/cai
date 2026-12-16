import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import * as vscode from "vscode";
import { accentColor, COMMANDS, CREATE_VIEWPOINT_FILTER, TREE_VIEW_ID } from "../catalog.ts";
import { emptySidebarState, NO_WORKSPACE } from "../sidebar/model.ts";
import { isSidebarToHostMessage, type SidebarBadges, type SidebarDomain, type SidebarState } from "../sidebar/types.ts";
import { parseBundle } from "../views/domains/model.ts";
import { activeEditorPath } from "./active-file.ts";
import { forwardCaidCall } from "./caid-call.ts";
import { bindHost } from "./diagnostics.ts";
import { viewErrorDocument, webviewDocument } from "./html.ts";
import { connectedCaid, locateOpenWorkspace } from "./live-workspace.ts";
import { getActivePanelId, onActivePanelChange, onCaidWrite, openStudioView } from "./panels.ts";

const REFRESH_COOLDOWN_MS = 2_000;
/** Wait this long after a view's write before the side panel reads its counts again. */
const WRITE_REFRESH_MS = 300;

function readGitBranch(workspacePath: string): string | undefined {
  try {
    const head = readFileSync(join(workspacePath, ".git", "HEAD"), "utf8").trim();
    const prefix = "ref: refs/heads/";
    if (head.startsWith(prefix)) return head.slice(prefix.length);
    return head.length >= 7 ? head.slice(0, 7) : undefined;
  } catch {
    return undefined;
  }
}

function listCount(body: unknown): number | undefined {
  if (Array.isArray(body)) return body.length;
  if (typeof body === "object" && body !== null && Array.isArray((body as { items?: unknown }).items)) {
    return (body as { items: unknown[] }).items.length;
  }
  return undefined;
}

/** The notifications badge counts what the user has not marked seen (FEAT-062). */
export function unseenCount(body: unknown): number | undefined {
  if (typeof body === "object" && body !== null) {
    const unseen = (body as { unseen?: unknown }).unseen;
    if (typeof unseen === "number" && Number.isInteger(unseen) && unseen >= 0) return unseen;
  }
  return listCount(body);
}

function workspaceField(body: unknown, key: "name" | "path"): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

export class StudioSidebarProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private state: SidebarState;
  private generation = 0;
  private inFlight: Promise<void> | undefined;
  private lastRefreshAt = 0;
  private writeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly starts: readonly string[],
  ) {
    const openPath = this.findOpenWorkspace();
    this.state = {
      ...emptySidebarState(
        openPath ? { name: basename(openPath), path: openPath, branch: readGitBranch(openPath) } : NO_WORKSPACE,
      ),
      activeId: getActivePanelId(),
    };
    const timer = setTimeout(() => {
      void this.refresh();
    }, 0);
    if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
  }

  getState(): SidebarState {
    return this.state;
  }

  setActive(activeId: string | undefined): void {
    if (this.state.activeId === activeId) return;
    this.state = { ...this.state, activeId };
    this.postState();
  }

  refreshDomains(): void {
    void this.refresh();
  }

  repaint(): void {
    if (this.view) this.paint(this.view);
  }

  updateAccent(accent: string | undefined): void {
    if (!this.view) return;
    try {
      void this.view.webview.postMessage({ type: "cai-accent", accent });
    } catch {
      // Webview disposed.
    }
  }

  /** Read the counts again after a view wrote to caid. Writes close together share one read. */
  refreshAfterWrite(): void {
    if (this.writeTimer) clearTimeout(this.writeTimer);
    this.writeTimer = setTimeout(() => {
      this.writeTimer = undefined;
      void (this.inFlight ?? Promise.resolve()).then(() => this.refresh());
    }, WRITE_REFRESH_MS);
    if (typeof this.writeTimer === "object" && this.writeTimer !== null && "unref" in this.writeTimer) this.writeTimer.unref();
  }

  refresh(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    const run = this.runRefresh().finally(() => {
      if (this.inFlight === run) this.inFlight = undefined;
      this.lastRefreshAt = Date.now();
    });
    this.inFlight = run;
    return run;
  }

  private async runRefresh(): Promise<void> {
    const generation = ++this.generation;
    try {
      const session = await connectedCaid(this.starts, activeEditorPath());
      if (generation !== this.generation) return;
      if (!session) {
        const openPath = this.findOpenWorkspace();
        const workspace = openPath
          ? { name: basename(openPath), path: openPath, branch: readGitBranch(openPath) }
          : NO_WORKSPACE;
        // caid is not running: show the workspace and no counts rather than invented ones.
        this.state = {
          ...this.state,
          workspace,
          domains: [],
          badges: {},
        };
        this.postState();
        return;
      }

      // Only live endpoints populate badges.
      this.state = {
        ...this.state,
        workspace: {
          name: session.name,
          path: session.path,
          branch: readGitBranch(session.path),
        },
        badges: {},
      };
      this.postState();

      const updateBadge = (key: keyof SidebarBadges, count: number | undefined): void => {
        if (generation !== this.generation || count === undefined) return;
        this.state = {
          ...this.state,
          badges: { ...this.state.badges, [key]: count },
        };
        this.postState();
      };

      const workspaceTask = forwardCaidCall(session, "GET", "/workspace", undefined).then((res) => {
        if (generation !== this.generation || res.kind !== "ok") return;
        const wsName = workspaceField(res.body, "name") ?? session.name;
        const wsPath = workspaceField(res.body, "path") ?? session.path;
        this.state = {
          ...this.state,
          workspace: {
            name: wsName,
            path: wsPath,
            branch: readGitBranch(wsPath),
          },
        };
        this.postState();
      });

      const modelTask = forwardCaidCall(session, "GET", "/model", undefined).then((res) => {
        if (generation !== this.generation || res.kind !== "ok") return;
        const parsed = parseBundle(res.body).domains;
        const domains: readonly SidebarDomain[] = parsed.map((domain) => ({
          id: domain.id,
          title: domain.title || domain.id,
        }));
        this.state = { ...this.state, domains };
        this.postState();
      });

      const ingestTask = forwardCaidCall(session, "GET", "/ingest/items", undefined).then((res) => {
        if (res.kind !== "ok") return;
        updateBadge("ingest", listCount(res.body));
      });

      const notificationsTask = forwardCaidCall(session, "GET", "/notifications", undefined).then((res) => {
        if (res.kind !== "ok") return;
        updateBadge("notifications", unseenCount(res.body));
      });

      const reviewTask = forwardCaidCall(session, "GET", "/review", undefined).then((res) => {
        if (res.kind !== "ok") return;
        updateBadge("review", listCount(res.body));
      });

      await Promise.allSettled([workspaceTask, modelTask, ingestTask, notificationsTask, reviewTask]);
    } catch {
      // Keep the last valid state when a probe fails.
    }
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };
    this.paint(webviewView);

    const listener = webviewView.webview.onDidReceiveMessage((message: unknown) => {
      if (!isSidebarToHostMessage(message)) return;
      if (message.type === "cai-sidebar-ready") {
        this.postState();
        if (!this.inFlight && Date.now() - this.lastRefreshAt > REFRESH_COOLDOWN_MS) {
          void this.refresh();
        }
        return;
      }
      if (message.type === "cai-sidebar-switch-workspace") {
        void vscode.commands.executeCommand(COMMANDS.switchWorkspace);
        return;
      }
      if (message.type === "cai-sidebar-create-viewpoint") {
        openStudioView(this.context, "viewpoints", undefined, undefined, CREATE_VIEWPOINT_FILTER);
        return;
      }
      if (message.type === "cai-sidebar-open") {
        openStudioView(
          this.context,
          message.viewId,
          message.domainId,
          message.domainTitle,
          message.filter,
        );
        if (message.viewId === "domains") this.refreshDomains();
      }
    });
    this.context.subscriptions.push(listener);
    webviewView.onDidDispose?.(() => {
      if (this.view === webviewView) this.view = undefined;
      listener.dispose();
    });
    this.postState();
  }

  private findOpenWorkspace(): string | undefined {
    try {
      return locateOpenWorkspace(this.starts, activeEditorPath());
    } catch {
      return undefined;
    }
  }

  private paint(webviewView: vscode.WebviewView): void {
    try {
      const css = webviewView.webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, "out", "webview", "webview.css"),
      );
      const script = webviewView.webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, "out", "webview", "sidebar.js"),
      );
      const setting = vscode.workspace.getConfiguration().get<string>("studio.highlight_color");
      webviewView.webview.html = webviewDocument({
        title: "Studio",
        viewId: "sidebar",
        body: "",
        cssHref: css.toString(),
        scriptHref: script.toString(),
        cspSource: webviewView.webview.cspSource,
        accent: accentColor(setting),
        initialState: this.state,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The side panel could not load.";
      webviewView.webview.html = viewErrorDocument({
        title: "Studio",
        message,
        cspSource: webviewView.webview.cspSource,
      });
    }
  }

  private postState(): void {
    if (!this.view) return;
    try {
      void this.view.webview.postMessage({ type: "cai-sidebar-state", state: this.state });
    } catch {
      // Webview disposed.
    }
  }
}

export function registerSidebar(context: vscode.ExtensionContext): StudioSidebarProvider {
  const starts = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
  const provider = new StudioSidebarProvider(context, starts);
  context.subscriptions.push(
    // The side panel keeps no page while hidden: it reloads from the host's state and its saved groups.
    vscode.window.registerWebviewViewProvider(TREE_VIEW_ID, provider),
  );
  const stopListening = onActivePanelChange((activeId) => provider.setActive(activeId));
  context.subscriptions.push({ dispose: stopListening });
  const stopWrites = typeof onCaidWrite === "function" ? onCaidWrite(() => provider.refreshAfterWrite()) : undefined;
  if (stopWrites) context.subscriptions.push({ dispose: stopWrites });
  let wasRunning = false;
  if (typeof bindHost === "function") {
    bindHost(context, (report) => {
      const running = report.caidState === "running";
      if (running && !wasRunning) {
        void provider.refresh();
      }
      wasRunning = running;
    });
  }
  return provider;
}
