import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as vscode from "vscode";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMMANDS, CREATE_VIEWPOINT_FILTER, TREE_VIEW_ID, VIEW_IDS } from "./catalog.ts";
import { clearOpenViews } from "./host/panels.ts";
import { registerStatusBar } from "./host/status-bar.ts";
import type { StudioSidebarProvider } from "./host/tree.ts";
import { activate } from "./extension.ts";

const host = vi.hoisted(() => ({
  failUri: false,
  folders: [{ uri: { fsPath: "C:/workspaces/acme" } }] as { uri: { fsPath: string } }[],
  activeFile: undefined as string | undefined,
  trusted: true,
  highlightColor: "#336699" as string | undefined,
  configListeners: [] as ((event: { affectsConfiguration: (section: string) => boolean }) => void)[],
}));

const editor = vi.hoisted(() => ({
  showTextDocument: vi.fn(async () => undefined),
  showWarningMessage: vi.fn(async () => undefined),
  showInformationMessage: vi.fn(async () => undefined),
  showQuickPick: vi.fn(async (_items: unknown[], _options?: unknown): Promise<unknown> => undefined),
  executeCommand: vi.fn(async (_command: string, ..._args: unknown[]): Promise<unknown> => undefined),
}));

const live = vi.hoisted(() => ({
  locateOpenWorkspace: vi.fn((): string | undefined => undefined),
  connectedWorkspace: vi.fn(async (): Promise<{ name: string; path: string } | undefined> => undefined),
  connectedCaid: vi.fn(
    async (): Promise<{ name: string; path: string; baseUrl: string; token: string } | undefined> => undefined,
  ),
}));

vi.mock("./host/live-workspace.ts", () => ({
  locateOpenWorkspace: live.locateOpenWorkspace,
  connectedWorkspace: live.connectedWorkspace,
  connectedCaid: live.connectedCaid,
  onLiveWorkspaceCacheClear: vi.fn(() => () => {}),
}));

vi.mock("./host/diagnostics.ts", () => ({
  registerDiagnostics: vi.fn(),
  bindHost: vi.fn(),
}));

vi.mock("./host/status-bar.ts", () => ({
  registerStatusBar: vi.fn(),
}));

const handlers = new Map<string, (...args: unknown[]) => void>();
interface MockPanel {
  title: string;
  reveal: ReturnType<typeof vi.fn>;
  dispose: () => void;
  onMessage?: (message: unknown) => Promise<void> | void;
  onViewState?: (event: { webviewPanel: { active: boolean } }) => void;
  onDispose?: () => void;
  webview: { html: string; postMessage: ReturnType<typeof vi.fn> };
}
const panels: MockPanel[] = [];
let sidebarProvider: StudioSidebarProvider | undefined;
let mcp:
  | {
      id: string;
      provider: { provideMcpServerDefinitions: () => { command: string; args: string[] }[] };
    }
  | undefined;

vi.mock("vscode", () => {
  class McpStdioServerDefinition {
    label: string;
    command: string;
    args: string[];
    constructor(label: string, command: string, args: string[] = []) {
      this.label = label;
      this.command = command;
      this.args = args;
    }
  }
  return {
    ViewColumn: { Active: -1 },
    McpStdioServerDefinition,
    Uri: {
      joinPath: (...parts: unknown[]) => {
        const text = parts
          .map((part) => {
            if (typeof part === "string") return part;
            if (part && typeof part === "object" && "fsPath" in part) {
              return String((part as { fsPath: string }).fsPath);
            }
            return "";
          })
          .filter((part) => part !== "")
          .join("/");
        return { fsPath: text, toString: () => text };
      },
      file: (fsPath: string) => ({ fsPath, toString: () => fsPath }),
    },
    window: {
      showTextDocument: editor.showTextDocument,
      showWarningMessage: editor.showWarningMessage,
      showInformationMessage: editor.showInformationMessage,
      showQuickPick: editor.showQuickPick,
      get activeTextEditor() {
        if (!host.activeFile) return undefined;
        return { document: { uri: { fsPath: host.activeFile, scheme: "file" } } };
      },
      registerWebviewViewProvider: vi.fn((_id: string, provider: StudioSidebarProvider) => {
        sidebarProvider = provider;
        return { dispose() {} };
      }),
      createWebviewPanel: vi.fn((_type: string, title: string) => {
        const panel: MockPanel = {
          title,
          reveal: vi.fn(),
          dispose() {
            panel.onDispose?.();
          },
          onMessage: undefined,
          onViewState: undefined,
          onDispose: undefined,
          webview: {
            html: "",
            postMessage: vi.fn(),
          },
        };
        const fullPanel = Object.assign(panel, {
          onDidDispose: vi.fn((cb: () => void) => {
            panel.onDispose = cb;
            return { dispose() {} };
          }),
          onDidChangeViewState: vi.fn((cb: (event: { webviewPanel: { active: boolean } }) => void) => {
            panel.onViewState = cb;
            return { dispose() {} };
          }),
          webview: Object.assign(panel.webview, {
            cspSource: "vscode-webview:",
            asWebviewUri: (uri: { toString(): string }) => {
              if (host.failUri) {
                throw new Error("caid answered 500.");
              }
              return { toString: () => `vscode-webview://${uri.toString()}` };
            },
            onDidReceiveMessage: (handler: (message: unknown) => Promise<void> | void) => {
              panel.onMessage = handler;
              return { dispose() {} };
            },
          }),
        });
        panels.push(panel);
        return fullPanel;
      }),
    },
    commands: {
      registerCommand: vi.fn((id: string, handler: (...args: unknown[]) => void) => {
        handlers.set(id, handler);
        return { dispose() {} };
      }),
      executeCommand: editor.executeCommand,
    },
    languages: {
      createDiagnosticCollection: vi.fn((name: string) => ({ name, dispose() {} })),
    },
    workspace: {
      get workspaceFolders() {
        return host.folders;
      },
      get isTrusted() {
        return host.trusted;
      },
      getConfiguration: () => ({
        get: (key: string) => {
          if (key === "studio.highlight_color") return host.highlightColor;
          // Keep a trusted test window from starting a real caid.
          if (key === "autoStart") return false;
          return undefined;
        },
      }),
      onDidChangeConfiguration: (
        listener: (event: { affectsConfiguration: (section: string) => boolean }) => void,
      ) => {
        host.configListeners.push(listener);
        return { dispose() {} };
      },
    },
    lm: {
      registerMcpServerDefinitionProvider: vi.fn(
        (id: string, provider: NonNullable<typeof mcp>["provider"]) => {
          mcp = { id, provider };
          return { dispose() {} };
        },
      ),
    },
  };
});

function createMockWebviewView() {
  let onMessage: ((message: unknown) => void) | undefined;
  let onDispose: (() => void) | undefined;
  const postMessage = vi.fn();
  const webviewView = {
    webview: {
      options: {},
      html: "",
      cspSource: "vscode-webview:",
      postMessage,
      asWebviewUri: (uri: { toString(): string }) => {
        if (host.failUri) throw new Error("caid answered 500.");
        return { toString: () => `vscode-webview://${uri.toString()}` };
      },
      onDidReceiveMessage: (handler: (message: unknown) => void) => {
        onMessage = handler;
        return { dispose() {} };
      },
    },
    onDidDispose: (handler: () => void) => {
      onDispose = handler;
      return { dispose() {} };
    },
  };
  return {
    webviewView: webviewView as unknown as vscode.WebviewView,
    postMessage,
    sendMessage: (message: unknown) => onMessage?.(message),
    dispose: () => onDispose?.(),
  };
}

const extensionUri = { fsPath: "studio" };
const context = {
  subscriptions: [] as { dispose(): void }[],
  extensionUri,
} as unknown as vscode.ExtensionContext;

describe("extension host", () => {
  beforeEach(() => {
    handlers.clear();
    panels.length = 0;
    sidebarProvider = undefined;
    mcp = undefined;
    host.failUri = false;
    host.trusted = true;
    host.highlightColor = "#336699";
    host.configListeners.length = 0;
    host.folders = [{ uri: { fsPath: "C:/workspaces/acme" } }];
    host.activeFile = undefined;
    live.locateOpenWorkspace.mockReset();
    live.locateOpenWorkspace.mockImplementation(() => undefined);
    live.connectedWorkspace.mockReset();
    live.connectedWorkspace.mockImplementation(async () => undefined);
    live.connectedCaid.mockReset();
    live.connectedCaid.mockImplementation(async () => undefined);
    editor.executeCommand.mockClear();
    editor.showQuickPick.mockReset();
    editor.showQuickPick.mockResolvedValue(undefined);
    editor.showTextDocument.mockClear();
    vi.unstubAllGlobals();
    clearOpenViews();
    context.subscriptions.length = 0;
    vi.mocked(vscode.window.createWebviewPanel).mockClear();
    vi.mocked(vscode.window.registerWebviewViewProvider).mockClear();
    vi.mocked(registerStatusBar).mockClear();
  });

  it("calls registerStatusBar from activate", () => {
    activate(context);
    expect(registerStatusBar).toHaveBeenCalledWith(context);
  });

  it("registers the sidebar webview provider and cai-mcp", () => {
    activate(context);
    expect(vscode.window.registerWebviewViewProvider).toHaveBeenCalledWith(
      TREE_VIEW_ID,
      expect.anything(),
    );
    expect(mcp?.id).toBe("cai");
    const defined = mcp?.provider.provideMcpServerDefinitions() as { label?: string }[] | undefined;
    expect(defined?.[0]?.label).toBe("CAI");
  });

  it("activates lazily on workspaceContains:workspace.yaml", () => {
    const manifest = JSON.parse(readFileSync(resolve("package.json"), "utf8")) as {
      activationEvents: string[];
    };
    expect(manifest.activationEvents).toEqual(["workspaceContains:workspace.yaml"]);
  });

  it("broadcasts live accent updates to the sidebar and open panels on configuration change", () => {
    activate(context);
    const mockView = createMockWebviewView();
    sidebarProvider?.resolveWebviewView(mockView.webviewView);
    handlers.get(COMMANDS.openView)?.("health");
    const panel = panels[0];
    const beforeHtml = panel?.webview.html;

    host.highlightColor = "#11aa55";
    for (const listener of host.configListeners) {
      listener({ affectsConfiguration: (section) => section === "studio.highlight_color" });
    }
    expect(mockView.postMessage).toHaveBeenCalledWith({ type: "cai-accent", accent: "#11aa55" });
    expect(panel?.webview.postMessage).toHaveBeenCalledWith({ type: "cai-accent", accent: "#11aa55" });
    expect(panel?.webview.html).toBe(beforeHtml);

    host.highlightColor = "theme";
    for (const listener of host.configListeners) {
      listener({ affectsConfiguration: (section) => section === "studio.highlight_color" });
    }
    expect(mockView.postMessage).toHaveBeenCalledWith({ type: "cai-accent", accent: undefined });
    expect(panel?.webview.postMessage).toHaveBeenCalledWith({ type: "cai-accent", accent: undefined });
  });

  it("does not register cai-mcp in an untrusted window", () => {
    // covers: AC-048.4
    host.trusted = false;
    activate(context);
    expect(mcp).toBeUndefined();
  });

  it("registers cai-mcp for the resolved workspace", () => {
    // covers: AC-048.5 AC-048.18
    const extension = mkdtempSync(join(tmpdir(), "cai-ext-"));
    const plain = mkdtempSync(join(tmpdir(), "cai-plain-"));
    const chosen = mkdtempSync(join(tmpdir(), "cai-ws-"));
    mkdirSync(join(chosen, "notes"));
    writeFileSync(join(chosen, "workspace.yaml"), "name: Chosen\n");
    host.folders = [{ uri: { fsPath: plain } }, { uri: { fsPath: join(chosen, "notes") } }];
    host.activeFile = join(chosen, "notes", "a.md");
    const previous = extensionUri.fsPath;
    extensionUri.fsPath = extension;
    try {
      activate(context);
      expect(mcp?.provider.provideMcpServerDefinitions()).toEqual([
        { label: "CAI", command: "cai-mcp", args: ["--workspace", resolve(chosen)] },
      ]);
    } finally {
      extensionUri.fsPath = previous;
      rmSync(extension, { recursive: true, force: true });
      rmSync(plain, { recursive: true, force: true });
      rmSync(chosen, { recursive: true, force: true });
    }
  });

  it("paints the sidebar webview with its lightweight bundle, initial state, and handles sidebar actions", () => {
    live.locateOpenWorkspace.mockReturnValue("C:/workspaces/cai-vault");
    activate(context);
    // Startup must not block activate() synchronously on caid probes.
    expect(live.connectedCaid).not.toHaveBeenCalled();
    expect(sidebarProvider?.getState().workspace.name).toBe("cai-vault");

    const mockView = createMockWebviewView();
    sidebarProvider?.resolveWebviewView(mockView.webviewView);

    expect(mockView.webviewView.webview.html).toContain('data-view-id="sidebar"');
    expect(mockView.webviewView.webview.html).toContain("out/webview/sidebar.js");
    expect(mockView.webviewView.webview.html).toContain("out/webview/webview.css");
    expect(mockView.webviewView.webview.html).toContain('class="cai-shell cai-shell--sidebar"');
    expect(mockView.webviewView.webview.html).toContain('id="cai-initial-state"');
    expect(mockView.webviewView.webview.html).toContain("--cai-highlight:#336699");
    expect(mockView.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "cai-sidebar-state" }),
    );

    mockView.sendMessage({ type: "cai-sidebar-open", viewId: "ingest" });
    expect(panels).toHaveLength(1);
    expect(panels[0]?.webview.html).toContain('data-view-id="ingest"');
    expect(sidebarProvider?.getState().activeId).toBe("ingest");

    mockView.sendMessage({
      type: "cai-sidebar-open",
      viewId: "domains",
      domainId: "strategy",
      domainTitle: "Strategy",
    });
    expect(panels).toHaveLength(2);
    expect(panels[1]?.webview.html).toContain('data-domain-id="strategy"');
    expect(sidebarProvider?.getState().activeId).toBe("domains:strategy");

    // Switching back to the first panel updates activeId via onDidChangeViewState.
    panels[0]?.onViewState?.({ webviewPanel: { active: true } });
    expect(sidebarProvider?.getState().activeId).toBe("ingest");

    // Disposing the active panel clears activeId.
    panels[0]?.dispose();
    expect(sidebarProvider?.getState().activeId).toBeUndefined();

    // Workspace switcher triggers the switchWorkspace command.
    mockView.sendMessage({ type: "cai-sidebar-switch-workspace" });
    expect(editor.executeCommand).toHaveBeenCalledWith(COMMANDS.switchWorkspace);

    // Create new viewpoint opens viewpoints in create mode.
    mockView.sendMessage({ type: "cai-sidebar-create-viewpoint" });
    expect(panels.at(-1)?.webview.html).toContain('data-view-id="viewpoints"');
    expect(panels.at(-1)?.webview.html).toContain(`data-filter="${CREATE_VIEWPOINT_FILTER}"`);
  });

  it("reuses the editor tab for a view id", () => {
    activate(context);
    handlers.get(COMMANDS.openView)?.("review");
    handlers.get(COMMANDS.openView)?.("review");
    expect(vscode.window.createWebviewPanel).toHaveBeenCalledTimes(1);
    expect(panels[0]?.reveal).toHaveBeenCalledTimes(1);
    expect(panels[0]?.webview.html).toContain("cai-shell");
    expect(panels[0]?.webview.html).toContain("--cai-highlight:#336699");
    handlers.get(COMMANDS.openView)?.("connectors");
    expect(vscode.window.createWebviewPanel).toHaveBeenCalledTimes(1);
  });

  it("keeps a hidden tab's page only for the Graph explorer and views that hold unsaved input", () => {
    activate(context);
    handlers.get(COMMANDS.openView)?.("graph-explorer");
    handlers.get(COMMANDS.openView)?.("health");
    handlers.get(COMMANDS.openView)?.("viewpoints");
    const options = vi.mocked(vscode.window.createWebviewPanel).mock.calls.map((call) => (call[3] as { retainContextWhenHidden?: boolean }).retainContextWhenHidden);
    expect(options).toEqual([true, false, true]);
  });

  it("registers the side panel when the caid status probe throws", () => {
    vi.mocked(registerStatusBar).mockImplementationOnce(() => {
      throw new Error("caid answered 500.");
    });
    expect(() => activate(context)).not.toThrow();
    expect(vscode.window.registerWebviewViewProvider).toHaveBeenCalledWith(
      TREE_VIEW_ID,
      expect.anything(),
    );
    handlers.get(COMMANDS.openView)?.("health");
    expect(panels[0]?.webview.html).toContain('data-view-id="health"');
    expect(panels[0]?.webview.html).not.toContain("opens in this tab");
    expect(panels[0]?.webview.html).not.toContain("5190");
  });

  it("shows the view error state when the webview fails after caid answers", () => {
    host.failUri = true;
    activate(context);
    const mockView = createMockWebviewView();
    sidebarProvider?.resolveWebviewView(mockView.webviewView);
    expect(mockView.webviewView.webview.html).toContain("cai-state");
    expect(mockView.webviewView.webview.html).toContain("caid answered 500.");

    expect(() => handlers.get(COMMANDS.openView)?.("health")).not.toThrow();
    expect(panels).toHaveLength(1);
    expect(panels[0]?.webview.html).toContain("cai-state");
    expect(panels[0]?.webview.html).toContain("caid answered 500.");
    expect(panels[0]?.webview.html).not.toContain("opens in this tab");
    expect(panels[0]?.webview.html).not.toContain("5190");
  });

  it("opens VS Code native settings filtered to CAI Studio for cai.openSettings", async () => {
    activate(context);
    await handlers.get(COMMANDS.openSettings)?.();
    expect(editor.executeCommand).toHaveBeenCalledWith(
      "workbench.action.openSettings",
      "@ext:benvdbergh.cai-studio",
    );
  });

  it("opens a native QuickPick for cai.switchWorkspace with discovered workspaces and actions", async () => {
    live.locateOpenWorkspace.mockReturnValue("C:/workspaces/cai-vault");
    live.connectedWorkspace.mockResolvedValue({
      name: "cai-vault",
      path: "C:/workspaces/cai-vault",
    });
    editor.showQuickPick.mockImplementationOnce(async (items: unknown[]) => {
      const list = items as { label: string; action: string; workspacePath?: string }[];
      return list.find((item) => item.action === "openConfig");
    });
    activate(context);
    await handlers.get(COMMANDS.switchWorkspace)?.();
    expect(editor.showQuickPick).toHaveBeenCalledTimes(1);
    const [items] = editor.showQuickPick.mock.calls[0] as [
      { label: string; description?: string; action: string }[],
    ];
    expect(items.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        "$(folder) cai-vault",
        "$(folder-opened) Open folder...",
        "$(file-code) Open workspace.yaml",
        "$(settings-gear) Open CAI settings",
      ]),
    );
    expect(editor.showTextDocument).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: join("C:/workspaces/cai-vault", "workspace.yaml") }),
      { preview: false },
    );
    expect(panels).toHaveLength(0);

    editor.showQuickPick.mockImplementationOnce(async (items: unknown[]) => {
      const list = items as { action: string }[];
      return list.find((item) => item.action === "openSettings");
    });
    await handlers.get(COMMANDS.switchWorkspace)?.();
    expect(editor.executeCommand).toHaveBeenCalledWith(COMMANDS.openSettings);
  });

  it("forwards a domains call to the running caid session", async () => {
    live.connectedCaid.mockResolvedValue({
      name: "cai-vault",
      path: "C:/workspaces/cai-vault",
      baseUrl: "http://127.0.0.1:7422",
      token: "abc123token",
    });
    const fetchMock = vi.fn(async () => ({
      status: 200,
      text: async () => JSON.stringify({ name: "cai-vault" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    activate(context);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    live.connectedCaid.mockClear();
    fetchMock.mockClear();
    handlers.get(COMMANDS.openView)?.("health");
    expect(live.connectedCaid).not.toHaveBeenCalled();
    handlers.get(COMMANDS.openView)?.("domains");
    expect(live.connectedCaid).toHaveBeenCalledWith(["C:/workspaces/acme"], undefined);
    const panel = panels.at(-1);
    await panel?.onMessage?.({ type: "cai-call", id: 4, method: "GET", path: "/model" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:7422/model",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          authorization: "Bearer abc123token",
          "cai-api-version": "1",
        }),
      }),
    );
    expect(panel?.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "cai-result", id: 4, down: false, status: 200, body: { name: "cai-vault" } }),
    );
  });

  it("opens a review note inside the vault and refuses a path outside it", async () => {
    // The real path: on Windows the temp folder can be an 8.3 short name that the host expands.
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), "cai-open-note-")));
    try {
      mkdirSync(join(root, "vault", "markets"), { recursive: true });
      writeFileSync(join(root, "vault", "markets", "note.md"), "# Note\n");
      writeFileSync(join(root, "secret.md"), "outside\n");
      live.connectedCaid.mockResolvedValue({ name: "acme", path: root, baseUrl: "http://127.0.0.1:7422", token: "abc123token" });
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      editor.showTextDocument.mockClear();
      editor.showWarningMessage.mockClear();
      activate(context);
      handlers.get(COMMANDS.openView)?.("review");
      const panel = panels.at(-1);
      await panel?.onMessage?.({ type: "cai-open-note", path: "markets/note.md" });
      expect(editor.showTextDocument).toHaveBeenCalledWith(
        expect.objectContaining({ fsPath: join(root, "vault", "markets", "note.md") }),
        { preview: false },
      );
      await panel?.onMessage?.({ type: "cai-open-note", path: "../secret.md" });
      expect(editor.showTextDocument).toHaveBeenCalledTimes(1);
      expect(editor.showWarningMessage).toHaveBeenCalledWith("The file ../secret.md is not in the vault or the model folder.");
      expect(panel?.webview.postMessage).not.toHaveBeenCalled();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("opens a vault/ path, the note of a node, and another view from a fixture view", async () => {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), "cai-open-node-")));
    try {
      mkdirSync(join(root, "vault", "systems"), { recursive: true });
      mkdirSync(join(root, "model"), { recursive: true });
      writeFileSync(join(root, "vault", "systems", "ledger.md"), "# Ledger\n");
      writeFileSync(join(root, "model", "expectations.yaml"), "types: []\n");
      live.connectedCaid.mockResolvedValue({ name: "acme", path: root, baseUrl: "http://127.0.0.1:7422", token: "abc123token" });
      const fetchMock = vi.fn(async () => ({
        status: 200,
        text: async () =>
          JSON.stringify({ node: { id: "APP-1", kind: "entity" }, notes: [{ id: "NOTE-1", title: "Ledger", path: "systems/ledger.md", role: "primary" }] }),
      }));
      vi.stubGlobal("fetch", fetchMock);
      editor.showTextDocument.mockClear();
      editor.showWarningMessage.mockClear();
      activate(context);
      handlers.get(COMMANDS.openView)?.("health");
      const panel = panels.at(-1);
      const ledger = expect.objectContaining({ fsPath: join(root, "vault", "systems", "ledger.md") });
      await panel?.onMessage?.({ type: "cai-open-note", path: "vault/systems/ledger.md" });
      expect(editor.showTextDocument).toHaveBeenLastCalledWith(ledger, { preview: false });
      await panel?.onMessage?.({ type: "cai-open-note", node: "APP-1" });
      expect(fetchMock).toHaveBeenCalledWith("http://127.0.0.1:7422/node/APP-1", expect.objectContaining({ method: "GET" }));
      expect(editor.showTextDocument).toHaveBeenCalledTimes(2);
      expect(editor.showTextDocument).toHaveBeenLastCalledWith(ledger, { preview: false });
      const before = panels.length;
      await panel?.onMessage?.({ type: "cai-open-view", view: "viewpoints" });
      await panel?.onMessage?.({ type: "cai-open-view", view: "not-a-view" });
      expect(panels.length).toBe(before + 1);
      expect(panels.at(-1)?.webview.html).toContain('data-view-id="viewpoints"');
      await panel?.onMessage?.({ type: "cai-call", id: 9, method: "GET", path: "/model" });
      expect(panel?.webview.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "cai-result", id: 9, kind: "no_session", down: true }));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("opens a model file read-only and refuses a path that escapes through .. or a junction", async () => {
    const root = mkdtempSync(join(tmpdir(), "cai-open-model-"));
    const outside = mkdtempSync(join(tmpdir(), "cai-outside-"));
    try {
      mkdirSync(join(root, "vault"), { recursive: true });
      mkdirSync(join(root, "model", "domains"), { recursive: true });
      writeFileSync(join(root, "model", "expectations.yaml"), "types: []\n");
      writeFileSync(join(root, "model", "domains", "systems.md"), "# Systems\n");
      writeFileSync(join(outside, "secret.md"), "outside\n");
      writeFileSync(join(root, "secret.md"), "workspace root\n");
      symlinkSync(outside, join(root, "model", "link"), "junction");
      live.connectedCaid.mockResolvedValue({ name: "acme", path: root, baseUrl: "http://127.0.0.1:7422", token: "abc123token" });
      editor.showTextDocument.mockClear();
      editor.showWarningMessage.mockClear();
      editor.showInformationMessage.mockClear();
      editor.executeCommand.mockClear();
      activate(context);
      handlers.get(COMMANDS.openView)?.("completeness");
      const panel = panels.at(-1);
      await panel?.onMessage?.({ type: "cai-open-note", path: "model/expectations.yaml" });
      expect(editor.showTextDocument).toHaveBeenCalledTimes(1);
      expect(editor.executeCommand).toHaveBeenCalledWith("workbench.action.files.setActiveEditorReadonlyInSession");
      await panel?.onMessage?.({ type: "cai-open-note", path: "model/domains/systems.md" });
      expect(editor.showTextDocument).toHaveBeenCalledTimes(2);
      for (const path of ["model/link/secret.md", "model/../secret.md", "vault/../model/expectations.yaml", "model/missing.yaml", "models/expectations.yaml"]) {
        await panel?.onMessage?.({ type: "cai-open-note", path });
      }
      expect(editor.showTextDocument).toHaveBeenCalledTimes(2);
      expect(editor.showWarningMessage).toHaveBeenCalledTimes(5);
      editor.executeCommand.mockRejectedValueOnce(new Error("unknown command"));
      await panel?.onMessage?.({ type: "cai-open-note", path: "model/expectations.yaml" });
      expect(editor.showInformationMessage).toHaveBeenCalledWith(
        "model/expectations.yaml opened for editing. This VS Code cannot lock it read-only.",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("passes a filter to the target view and ignores it for a view that takes none", async () => {
    activate(context);
    handlers.get(COMMANDS.openView)?.("health");
    const panel = panels.at(-1);
    await panel?.onMessage?.({ type: "cai-open-view", view: "completeness", filter: "systems" });
    const completeness = panels.at(-1);
    expect(completeness?.webview.html).toContain('data-view-id="completeness"');
    expect(completeness?.webview.html).toContain('data-filter="systems"');
    await panel?.onMessage?.({ type: "cai-open-view", view: "completeness", filter: "portfolio" });
    expect(panels.filter((item) => item.webview.html.includes('data-view-id="completeness"')).length).toBe(1);
    expect(completeness?.webview.html).toContain('data-filter="portfolio"');
    expect(completeness?.reveal).toHaveBeenCalled();
    await panel?.onMessage?.({ type: "cai-open-view", view: "viewpoints", filter: "orphan-processes" });
    expect(panels.at(-1)?.webview.html).toContain('data-filter="orphan-processes"');
    await panel?.onMessage?.({ type: "cai-open-view", view: "review", filter: "x" });
    expect(panels.some((item) => item.webview.html.includes('data-filter="x"'))).toBe(false);
    await panel?.onMessage?.({ type: "cai-open-view", view: "domains", filter: "strategy" });
    expect(panels.at(-1)?.webview.html).toContain('data-domain-id="strategy"');
  });

  it("focuses the Problems panel for a Health check and publishes nothing", async () => {
    activate(context);
    handlers.get(COMMANDS.openView)?.("health");
    editor.executeCommand.mockClear();
    const diagnostics = vi.mocked(vscode.languages.createDiagnosticCollection);
    diagnostics.mockClear();
    await panels.at(-1)?.onMessage?.({ type: "cai-show-problems", check: "dangling-references" });
    expect(editor.executeCommand).toHaveBeenCalledWith("workbench.action.problems.focus");
    await panels.at(-1)?.onMessage?.({ type: "cai-show-problems", check: "" });
    expect(editor.executeCommand).toHaveBeenCalledTimes(1);
    expect(diagnostics).not.toHaveBeenCalled();
  });

  it("reads the session again when the first read misses", async () => {
    activate(context);
    await vi.waitFor(() => expect(live.connectedCaid).toHaveBeenCalled());
    live.connectedCaid.mockReset();
    live.connectedCaid.mockResolvedValueOnce(undefined);
    live.connectedCaid.mockResolvedValueOnce({
      name: "cai-vault",
      path: "C:/workspaces/cai-vault",
      baseUrl: "http://127.0.0.1:7422",
      token: "abc123token",
    });
    const fetchMock = vi.fn(async () => ({
      status: 200,
      text: async () => JSON.stringify({ name: "cai-vault" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    handlers.get(COMMANDS.openView)?.("review");
    await vi.waitFor(() => expect(live.connectedCaid).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    await Promise.resolve();
    const panel = panels.at(-1);
    await panel?.onMessage?.({ type: "cai-call", id: 5, method: "GET", path: "/model" });
    expect(live.connectedCaid).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:7422/model",
      expect.objectContaining({ method: "GET" }),
    );
    expect(panel?.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "cai-result", id: 5, down: false, status: 200 }),
    );
  });

  it("opens Health and Domains from the command palette", () => {
    activate(context);
    handlers.get(COMMANDS.runCheck)?.();
    handlers.get(COMMANDS.openDomain)?.();
    expect(panels.map((panel) => panel.webview.html)).toEqual([
      expect.stringContaining('data-view-id="health"'),
      expect.stringContaining('data-view-id="domains"'),
    ]);
    expect(panels[1]?.webview.html).not.toContain("data-domain-id");
    for (const html of panels.map((panel) => panel.webview.html)) {
      expect(html).not.toContain("opens in this tab");
    }
  });

  it("opens a shell document for each view", () => {
    activate(context);
    for (const viewId of VIEW_IDS) {
      handlers.get(COMMANDS.openView)?.(viewId);
    }
    expect(panels).toHaveLength(VIEW_IDS.length);
    for (const [index, viewId] of VIEW_IDS.entries()) {
      const html = panels[index]?.webview.html ?? "";
      expect(html).not.toContain("opens in this tab");
      expect(html).not.toContain("5190");
      expect(html).toContain(`data-view-id="${viewId}"`);
      expect(html).toContain('id="cai-view"');
      expect(html).toContain("out/webview/webview.js");
      expect(html).toContain("out/webview/webview.css");
    }
  });

  it("opens one tab per domain id", () => {
    activate(context);
    handlers.get(COMMANDS.openView)?.("domains", "organization", "Organization");
    handlers.get(COMMANDS.openView)?.("domains", "strategy", "Strategy");
    handlers.get(COMMANDS.openView)?.("domains", "organization", "Organization");
    expect(vscode.window.createWebviewPanel).toHaveBeenCalledTimes(2);
    expect(vi.mocked(vscode.window.createWebviewPanel).mock.calls.map((call) => call[1])).toEqual([
      "Organization",
      "Strategy",
    ]);
    expect(panels[0]?.reveal).toHaveBeenCalledTimes(1);
    expect(panels[0]?.webview.html).toContain('data-view-id="domains"');
    expect(panels[0]?.webview.html).toContain('data-domain-id="organization"');
    expect(panels[0]?.webview.html).toContain("<title>Organization</title>");
    expect(panels[1]?.webview.html).toContain('data-domain-id="strategy"');
    expect(panels[1]?.webview.html).toContain("<title>Strategy</title>");
  });

  it("updates workspace, domains, and live badges without leaking fixture counts or blocking on /review", async () => {
    live.connectedCaid.mockResolvedValue({
      name: "cai-vault",
      path: "C:/workspaces/cai-vault",
      baseUrl: "http://127.0.0.1:7422",
      token: "abc123token",
    });
    let resolveReview: ((value: { status: number; text: () => Promise<string> }) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const target = String(url);
        if (target.endsWith("/workspace")) {
          return {
            status: 200,
            text: async () => JSON.stringify({ name: "cai-vault", path: "C:/workspaces/cai-vault" }),
          };
        }
        if (target.endsWith("/model")) {
          return {
            status: 200,
            text: async () =>
              JSON.stringify({
                domains: [
                  {
                    id: "customers",
                    title: "Customers and markets",
                    root: "vault/customers",
                    hierarchy_relation: "",
                    description: "",
                  },
                ],
                types: [],
                relations: [],
              }),
          };
        }
        if (target.endsWith("/ingest/items")) {
          return {
            status: 200,
            text: async () => JSON.stringify({ items: [{ path: "a.md" }, { path: "b.md" }] }),
          };
        }
        if (target.endsWith("/notifications")) {
          return {
            status: 200,
            text: async () => JSON.stringify({ items: [{ id: "NT-1" }] }),
          };
        }
        if (target.endsWith("/review")) {
          return new Promise<{ status: number; text: () => Promise<string> }>((resolve) => {
            resolveReview = resolve;
          });
        }
        return { status: 404, text: async () => "" };
      }),
    );
    activate(context);
    // Fast endpoints update sidebar immediately while /review is still pending.
    await vi.waitFor(() => {
      const state = sidebarProvider?.getState();
      expect(state?.domains.map((d) => d.id)).toEqual(["customers"]);
      expect(state?.badges.ingest).toBe(2);
      expect(state?.badges.notifications).toBe(1);
    });
    const pendingState = sidebarProvider?.getState();
    expect(pendingState?.workspace.name).toBe("cai-vault");
    // No fixture counts leaked while live.
    expect(pendingState?.badges.review).toBeUndefined();
    expect(pendingState?.badges.workingMemory).toBeUndefined();
    expect(pendingState?.badges.frontMatter).toBeUndefined();
    expect(pendingState?.badges.health).toBeUndefined();

    // Once /review resolves, its live badge appears.
    resolveReview?.({
      status: 200,
      text: async () => JSON.stringify({ items: [{ id: "RV-1" }, { id: "RV-2" }, { id: "RV-3" }] }),
    });
    await vi.waitFor(() => {
      expect(sidebarProvider?.getState().badges.review).toBe(3);
    });
  });

  it("forwards GET /notifications for the notifications view", async () => {
    live.connectedCaid.mockResolvedValue({
      name: "cai-vault",
      path: "C:/workspaces/cai-vault",
      baseUrl: "http://127.0.0.1:7422",
      token: "abc123token",
    });
    const fetchMock = vi.fn(async () => ({
      status: 200,
      text: async () => JSON.stringify({ items: [{ id: "NT-1", title: "Done", detail: "", kind: "result", at: "2026-12-09T10:00:00Z", targets: [] }] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    activate(context);
    handlers.get(COMMANDS.openView)?.("notifications");
    const panel = panels.at(-1);
    await panel?.onMessage?.({ type: "cai-call", id: 12, method: "GET", path: "/notifications" });
    expect(panel?.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "cai-result", id: 12, kind: "ok", down: false, status: 200 }),
    );
  });

  it("forwards model and explorer-graph calls for the graph-explorer view", async () => {
    live.connectedCaid.mockResolvedValue({
      name: "cai-vault",
      path: "C:/workspaces/cai-vault",
      baseUrl: "http://127.0.0.1:7422",
      token: "abc123token",
    });
    const fetchMock = vi.fn(async (url: string) => ({
      status: 200,
      text: async () =>
        JSON.stringify(
          String(url).endsWith("/model")
            ? { domains: [], types: [], relations: [] }
            : { rows: [] },
        ),
    }));
    vi.stubGlobal("fetch", fetchMock);
    activate(context);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    live.connectedCaid.mockClear();
    fetchMock.mockClear();
    handlers.get(COMMANDS.openView)?.("graph-explorer");
    expect(live.connectedCaid).toHaveBeenCalledWith(["C:/workspaces/acme"], undefined);
    const panel = panels.at(-1);
    await panel?.onMessage?.({
      type: "cai-call",
      id: 14,
      method: "POST",
      path: "/graph/query",
      body: { name: "explorer-graph", params: { include_working: true, include_target: true, include_notes: true } },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:7422/graph/query",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer abc123token",
          "cai-api-version": "1",
        }),
      }),
    );
    expect(panel?.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "cai-result", id: 14, kind: "ok", down: false, status: 200, body: { rows: [] } }),
    );
  });
});
