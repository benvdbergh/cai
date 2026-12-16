import { basename, join } from "node:path";
import * as vscode from "vscode";
import { COMMANDS } from "../catalog.ts";
import { activeEditorPath } from "./active-file.ts";
import { commandView } from "./command-view.ts";
import { connectedWorkspace, locateOpenWorkspace } from "./live-workspace.ts";
import { openStudioView } from "./panels.ts";
import type { StudioSidebarProvider } from "./tree.ts";

const EXTENSION_SETTINGS_QUERY = "@ext:benvdbergh.cai-studio";

interface WorkspacePickItem extends vscode.QuickPickItem {
  action: "workspace" | "openFolder" | "openConfig" | "openSettings";
  workspacePath?: string;
}

async function switchWorkspace(): Promise<void> {
  const starts = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
  const activeFile = activeEditorPath();
  let openRoot: string | undefined;
  try {
    openRoot = locateOpenWorkspace(starts, activeFile);
  } catch {
    openRoot = undefined;
  }
  let live: { name: string; path: string } | undefined;
  try {
    live = await connectedWorkspace(starts, activeFile);
  } catch {
    live = undefined;
  }

  const items: WorkspacePickItem[] = [];
  const seen = new Set<string>();
  const addWorkspace = (name: string, path: string, active: boolean): void => {
    if (seen.has(path)) return;
    seen.add(path);
    items.push({
      label: `$(folder) ${name}`,
      description: active ? "active" : undefined,
      detail: path,
      action: "workspace",
      workspacePath: path,
    });
  };

  if (live) addWorkspace(live.name, live.path, true);
  if (openRoot) addWorkspace(basename(openRoot), openRoot, !live);
  for (const start of starts) {
    let root: string | undefined;
    try {
      root = locateOpenWorkspace([start]);
    } catch {
      root = undefined;
    }
    if (root) addWorkspace(basename(root), root, false);
  }

  const activeRoot = live?.path ?? openRoot;
  items.push({
    label: "$(folder-opened) Open folder...",
    description: "Open a workspace folder in VS Code",
    action: "openFolder",
  });
  if (activeRoot) {
    items.push({
      label: "$(file-code) Open workspace.yaml",
      description: activeRoot,
      action: "openConfig",
      workspacePath: activeRoot,
    });
  }
  items.push({
    label: "$(settings-gear) Open CAI settings",
    description: "Configure CAI Studio in VS Code settings",
    action: "openSettings",
  });

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: "Switch CAI workspace or open settings",
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (!picked) return;

  if (picked.action === "openFolder") {
    await vscode.commands.executeCommand("vscode.openFolder");
    return;
  }
  if (picked.action === "openConfig" && picked.workspacePath) {
    await vscode.window.showTextDocument(vscode.Uri.file(join(picked.workspacePath, "workspace.yaml")), {
      preview: false,
    });
    return;
  }
  if (picked.action === "openSettings") {
    await vscode.commands.executeCommand(COMMANDS.openSettings);
    return;
  }
  if (picked.action === "workspace" && picked.workspacePath && picked.workspacePath !== openRoot) {
    await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(picked.workspacePath));
  }
}

export function registerCommands(context: vscode.ExtensionContext, sidebar: StudioSidebarProvider): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.openView, (viewId: string, domainId?: string, domainTitle?: string) => {
      openStudioView(context, viewId, domainId, domainTitle);
      if (viewId === "domains") sidebar.refreshDomains();
    }),
    vscode.commands.registerCommand(COMMANDS.runCheck, () => {
      openStudioView(context, commandView(COMMANDS.runCheck) ?? "health");
    }),
    vscode.commands.registerCommand(COMMANDS.switchWorkspace, () => switchWorkspace()),
    vscode.commands.registerCommand(COMMANDS.openDomain, () => {
      openStudioView(context, commandView(COMMANDS.openDomain) ?? "domains");
      sidebar.refreshDomains();
    }),
    vscode.commands.registerCommand(COMMANDS.openSettings, () =>
      vscode.commands.executeCommand("workbench.action.openSettings", EXTENSION_SETTINGS_QUERY),
    ),
  );
}
