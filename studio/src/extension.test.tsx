import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as vscode from "vscode";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMMANDS, TREE_VIEW_ID, VIEW_IDS } from "./catalog.ts";
import { registerDiagnostics } from "./host/diagnostics.ts";
import { clearOpenViews } from "./host/panels.ts";
import { registerStatusBar } from "./host/status-bar.ts";
import type { ShellNode } from "./host/tree.ts";
import { activate } from "./extension.ts";

const host = vi.hoisted(() => ({
  failUri: false,
  folders: [{ uri: { fsPath: "C:/workspaces/acme" } }] as { uri: { fsPath: string } }[],
  activeFile: undefined as string | undefined,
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
}));

vi.mock("./host/diagnostics.ts", () => ({
  registerDiagnostics: vi.fn(),
}));

vi.mock("./host/status-bar.ts", () => ({
  registerStatusBar: vi.fn(),
}));

const handlers = new Map<string, (...args: unknown[]) => void>();
const panels: {
  reveal: ReturnType<typeof vi.fn>;
  onMessage?: (message: unknown) => Promise<void> | void;
  webview: { html: string; postMessage: ReturnType<typeof vi.fn> };
}[] = [];
let tree: {
  getChildren(element?: ShellNode): Promise<ShellNode[]>;
  getTreeItem(node: ShellNode): {
    id?: string;
    command?: { arguments?: string[] };
    description?: string;
    contextValue?: string;
  };
} | undefined;
let mcp:
  | {
      id: string;
      provider: { provideMcpServerDefinitions: () => { command: string; args: string[] }[] };
    }
  | undefined;

vi.mock("vscode", () => {
  class TreeItem {
    label: string;
    collapsibleState?: number;
    command?: { command: string; title: string; arguments?: string[] };
    description?: string;
    contextValue?: string;
    id?: string;
    constructor(label: string, collapsibleState?: number) {
      this.label = label;
      this.collapsibleState = collapsibleState;
    }
  }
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
    TreeItem,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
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
    },
    window: {
      get activeTextEditor() {
        if (!host.activeFile) return undefined;
        return { document: { uri: { fsPath: host.activeFile, scheme: "file" } } };
      },
      registerTreeDataProvider: vi.fn((_id: string, provider: NonNullable<typeof tree>) => {
        tree = provider;
        return { dispose() {} };
      }),
      createWebviewPanel: vi.fn(() => {
        const panel = {
          reveal: vi.fn(),
          dispose() {},
          onDidDispose: vi.fn(() => ({ dispose() {} })),
          onMessage: undefined as ((message: unknown) => Promise<void> | void) | undefined,
          webview: {
            html: "",
            postMessage: vi.fn(),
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
          },
        };
        panels.push(panel);
        return panel;
      }),
    },
    commands: {
      registerCommand: vi.fn((id: string, handler: (...args: unknown[]) => void) => {
        handlers.set(id, handler);
        return { dispose() {} };
      }),
    },
    languages: {
      createDiagnosticCollection: vi.fn((name: string) => ({ name, dispose() {} })),
    },
    workspace: {
      get workspaceFolders() {
        return host.folders;
      },
      isTrusted: false,
      getConfiguration: () => ({
        get: (key: string) => (key === "studio.highlight_color" ? "#336699" : undefined),
      }),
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

const extensionUri = { fsPath: "studio" };
const context = {
  subscriptions: [] as { dispose(): void }[],
  extensionUri,
} as unknown as vscode.ExtensionContext;

describe("extension host", () => {
  beforeEach(() => {
    handlers.clear();
    panels.length = 0;
    tree = undefined;
    mcp = undefined;
    host.failUri = false;
    host.folders = [{ uri: { fsPath: "C:/workspaces/acme" } }];
    host.activeFile = undefined;
    live.locateOpenWorkspace.mockReset();
    live.locateOpenWorkspace.mockImplementation(() => undefined);
    live.connectedWorkspace.mockReset();
    live.connectedWorkspace.mockImplementation(async () => undefined);
    live.connectedCaid.mockReset();
    live.connectedCaid.mockImplementation(async () => undefined);
    vi.unstubAllGlobals();
    clearOpenViews();
    context.subscriptions.length = 0;
    vi.mocked(vscode.window.createWebviewPanel).mockClear();
    vi.mocked(registerStatusBar).mockClear();
    vi.mocked(registerDiagnostics).mockClear();
  });

  it("calls registerStatusBar from activate", () => {
    activate(context);
    expect(registerStatusBar).toHaveBeenCalledWith(context);
  });

  it("registers the tree, diagnostics, and cai-mcp", () => {
    activate(context);
    expect(vscode.window.registerTreeDataProvider).toHaveBeenCalledWith(TREE_VIEW_ID, expect.anything());
    expect(registerDiagnostics).toHaveBeenCalledWith(context);
    expect(mcp?.id).toBe("cai");
    const defined = mcp?.provider.provideMcpServerDefinitions() as { label?: string }[] | undefined;
    expect(defined?.[0]?.label).toBe("CAI");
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

  it("disables Connectors in the tree", async () => {
    activate(context);
    const explore = (await tree?.getChildren())?.find((node) => node.id === "explore");
    const connectors = explore ? (await tree?.getChildren(explore))?.find((node) => node.id === "connectors") : undefined;
    const item = connectors ? tree?.getTreeItem(connectors) : undefined;
    expect(item?.contextValue).toBe("cai.disabled");
    expect(item?.description).toBe("Phase 4");
    expect(item?.command).toBeUndefined();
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

  async function treeItemIds(): Promise<string[]> {
    const ids: string[] = [];
    const walk = async (node?: ShellNode): Promise<void> => {
      const children = (await tree?.getChildren(node)) ?? [];
      for (const child of children) {
        const item = tree?.getTreeItem(child);
        if (item?.id) {
          ids.push(item.id);
        }
        if (child.kind === "group") {
          await walk(child);
        }
      }
    };
    await walk();
    return ids;
  }

  it("keeps a unique tree id for the viewpoints group and entry", async () => {
    activate(context);
    const ids = await treeItemIds();
    expect(ids.filter((id) => id.endsWith("viewpoints"))).toEqual(["group:viewpoints", "entry:viewpoints"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("registers the side panel when the caid status probe throws", () => {
    vi.mocked(registerStatusBar).mockImplementationOnce(() => {
      throw new Error("caid answered 500.");
    });
    expect(() => activate(context)).not.toThrow();
    expect(vscode.window.registerTreeDataProvider).toHaveBeenCalledWith(TREE_VIEW_ID, expect.anything());
    handlers.get(COMMANDS.openView)?.("health");
    expect(panels[0]?.webview.html).toContain('data-view-id="health"');
    expect(panels[0]?.webview.html).not.toContain("opens in this tab");
    expect(panels[0]?.webview.html).not.toContain("5190");
  });

  it("shows the view error state when the webview fails after caid answers", async () => {
    host.failUri = true;
    activate(context);
    expect(vscode.window.registerTreeDataProvider).toHaveBeenCalledWith(TREE_VIEW_ID, expect.anything());
    expect(() => handlers.get(COMMANDS.openView)?.("health")).not.toThrow();
    expect(panels).toHaveLength(1);
    expect(panels[0]?.webview.html).toContain("cai-state");
    expect(panels[0]?.webview.html).toContain("caid answered 500.");
    expect(panels[0]?.webview.html).not.toContain("opens in this tab");
    expect(panels[0]?.webview.html).not.toContain("5190");
    const ids = await treeItemIds();
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("shows cai-vault and does not mark payments-platform active", async () => {
    live.locateOpenWorkspace.mockReturnValue("C:\\Users\\vandenbb\\cai-vault");
    live.connectedWorkspace.mockResolvedValue({
      name: "cai-vault",
      path: "C:\\Users\\vandenbb\\cai-vault",
    });
    activate(context);
    handlers.get(COMMANDS.switchWorkspace)?.();
    await vi.waitFor(() => {
      expect(panels.at(-1)?.webview.html).toContain("cai-vault");
    });
    const html = panels.at(-1)?.webview.html ?? "";
    expect(html).toContain('data-workspace-name="cai-vault"');
    expect(html).toContain('data-workspace-path="C:\\Users\\vandenbb\\cai-vault"');
    expect(html).not.toContain("payments-platform");
    expect(html).not.toContain("Sample data");
  });

  it("forwards a domains call to the running caid session", async () => {
    live.connectedCaid.mockResolvedValue({
      name: "cai-vault",
      path: "C:\\Users\\vandenbb\\cai-vault",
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

  it("reads the session again when the first read misses", async () => {
    activate(context);
    await vi.waitFor(() => expect(live.connectedCaid).toHaveBeenCalled());
    live.connectedCaid.mockReset();
    live.connectedCaid.mockResolvedValueOnce(undefined);
    live.connectedCaid.mockResolvedValueOnce(undefined);
    live.connectedCaid.mockResolvedValueOnce({
      name: "cai-vault",
      path: "C:\\Users\\vandenbb\\cai-vault",
      baseUrl: "http://127.0.0.1:7422",
      token: "abc123token",
    });
    const fetchMock = vi.fn(async () => ({
      status: 200,
      text: async () => JSON.stringify({ name: "cai-vault" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    handlers.get(COMMANDS.openView)?.("domains");
    const panel = panels.at(-1);
    await panel?.onMessage?.({ type: "cai-call", id: 5, method: "GET", path: "/model" });
    expect(live.connectedCaid).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:7422/model",
      expect.objectContaining({ method: "GET" }),
    );
    expect(panel?.webview.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "cai-result", id: 5, down: false, status: 200 }),
    );
  });

  it("opens Health, Workspace, and Domains from the command palette", () => {
    activate(context);
    handlers.get(COMMANDS.runCheck)?.();
    handlers.get(COMMANDS.switchWorkspace)?.();
    handlers.get(COMMANDS.openDomain)?.();
    expect(panels.map((panel) => panel.webview.html)).toEqual([
      expect.stringContaining('data-view-id="health"'),
      expect.stringContaining('data-view-id="workspace"'),
      expect.stringContaining('data-view-id="domains"'),
    ]);
    expect(panels[2]?.webview.html).not.toContain("data-domain-id");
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

  it("opens one tab per domain id", async () => {
    activate(context);
    const group = (await tree?.getChildren())?.find((node) => node.id === "domains");
    const entries = group ? ((await tree?.getChildren(group)) ?? []) : [];
    const organization = entries.find((node) => node.id === "organization");
    const strategy = entries.find((node) => node.id === "strategy");
    const vocabulary = entries.find((node) => node.id === "relation-vocabulary");
    const organizationArgs = organization ? tree?.getTreeItem(organization).command?.arguments : [];
    expect(organizationArgs).toEqual(["domains", "organization", "Organization"]);
    expect(vocabulary ? tree?.getTreeItem(vocabulary).command?.arguments : []).toEqual(["relation-vocabulary"]);
    handlers.get(COMMANDS.openView)?.(...(organizationArgs ?? []));
    handlers.get(COMMANDS.openView)?.(...(strategy ? (tree?.getTreeItem(strategy).command?.arguments ?? []) : []));
    handlers.get(COMMANDS.openView)?.(...(organizationArgs ?? []));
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

  it("lists workspace domains when caid answers", async () => {
    live.connectedCaid.mockResolvedValue({
      name: "cai-vault",
      path: "C:\\Users\\vandenbb\\cai-vault",
      baseUrl: "http://127.0.0.1:7422",
      token: "abc123token",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).endsWith("/model")) {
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
        return { status: 404, text: async () => "" };
      }),
    );
    activate(context);
    const group = (await tree?.getChildren())?.find((node) => node.id === "domains");
    const entries = group ? ((await tree?.getChildren(group)) ?? []) : [];
    expect(entries.map((node) => node.id)).toEqual(["customers", "relation-vocabulary"]);
    const customers = entries[0];
    expect(customers ? tree?.getTreeItem(customers).command?.arguments : []).toEqual([
      "domains",
      "customers",
      "Customers and markets",
    ]);
    const vocabulary = entries[1];
    expect(vocabulary ? tree?.getTreeItem(vocabulary).command?.arguments : []).toEqual(["relation-vocabulary"]);
  });
});
