// Start, stop, and status actions for caid (FEAT-048).
import * as vscode from "vscode";
import { startDetachedCaid } from "../../../engine/api/client.ts";
import { activeEditorPath } from "./active-file.ts";
import { clearLiveWorkspaceCache } from "./live-workspace.ts";
import { foreignWorkspace, latestHostReport, readSession, refreshHost } from "./diagnostics.ts";
import { resetPanelSessions } from "./panels.ts";
import { clearProcessCommandsCache } from "./process-commands.ts";
import {
  autoStartDecision,
  autoStartEnabled,
  handleServiceAction,
  mcpLaunch,
  PROBLEMS_COMMAND,
  readCaidPort,
  selectWorkspaceRoot,
  SERVICE_COMMAND,
  serveLaunch,
  serviceActionItems,
  serviceActionLabel,
  stopManagedCaid,
  type ServiceAction,
} from "./lifecycle-core.ts";

export { mcpLaunch, selectWorkspaceRoot, SERVICE_COMMAND };

/** Register service actions and start caid when the setting allows it. */
export function registerLifecycle(context: vscode.ExtensionContext, onStarted?: () => void): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(SERVICE_COMMAND, () => {
      void openActions(context, onStarted);
    }),
  );
  if (vscode.workspace.isTrusted) {
    const timer = setTimeout(() => {
      void runAutoStart(context, onStarted);
    }, 0);
    if (typeof timer === "object" && timer !== null && "unref" in timer) timer.unref();
    context.subscriptions.push({ dispose: () => clearTimeout(timer) });
    return;
  }
  const grant = vscode.workspace.onDidGrantWorkspaceTrust;
  if (grant) {
    context.subscriptions.push(
      grant(() => {
        void runAutoStart(context, onStarted);
      }),
    );
  }
}

async function runAutoStart(context: vscode.ExtensionContext, onStarted?: () => void): Promise<void> {
  try {
    if (!vscode.workspace.isTrusted) return;
    const autoStart = autoStartEnabled(vscode.workspace.getConfiguration("cai").get("autoStart"));
    if (!autoStart) return;
    const workspace = currentWorkspace(context);
    if (!workspace) return;
    const livePid = readSession(workspace) !== undefined;
    if (livePid) return;
    const foreign = await foreignPath(workspace);
    if (autoStartDecision({ trusted: true, autoStart, workspace, livePid, foreign: foreign !== undefined }) === "skip") {
      return;
    }
    await startWorkspace(context, workspace);
    refreshHost(context);
    onStarted?.();
  } catch {
    // The status item shows unreachable when caid does not start.
  }
}

async function openActions(context: vscode.ExtensionContext, onStarted?: () => void): Promise<void> {
  const workspace = currentWorkspace(context);
  const foreign = latestHostReport(context)?.foreignWorkspace ?? (workspace ? await foreignPath(workspace) : undefined);
  const items = serviceActionItems(Boolean(foreign)).map((action) => ({
    label: serviceActionLabel(action),
    action,
  }));
  const picked = await vscode.window.showQuickPick(items, { placeHolder: "CAI service actions" });
  if (!picked) return;
  try {
    await handleServiceAction(picked.action, {
      trusted: vscode.workspace.isTrusted,
      workspace,
      foreignWorkspace: foreign,
      livePid: workspace ? readSession(workspace) !== undefined : false,
      stop: stopWorkspace,
      start: async (folder) => {
        await startWorkspace(context, folder);
        onStarted?.();
      },
      problems: async () => {
        await vscode.commands.executeCommand(PROBLEMS_COMMAND);
      },
      warn: (message) => {
        void vscode.window.showInformationMessage(message);
      },
    });
  } finally {
    refreshHost(context);
  }
}

function currentWorkspace(context: vscode.ExtensionContext): string | undefined {
  const reported = latestHostReport(context)?.workspace;
  if (reported) return reported;
  return selectWorkspaceRoot(folderPaths(), activeEditorPath());
}

function folderPaths(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
}

async function foreignPath(workspace: string): Promise<string | undefined> {
  const port = readCaidPort(workspace);
  if (port === undefined) return undefined;
  return (await foreignWorkspace(workspace, port))?.path;
}

async function startWorkspace(context: vscode.ExtensionContext, workspace: string): Promise<void> {
  try {
    await startDetachedCaid(workspace, serveLaunch(context.extensionUri.fsPath, workspace));
    clearLiveWorkspaceCache();
    resetPanelSessions();
    clearProcessCommandsCache();
  } catch {
    void vscode.window.showInformationMessage("caid did not start. Read .state/logs/caid.log in the workspace.");
  }
}

async function stopWorkspace(workspace: string): Promise<boolean> {
  const result = await stopManagedCaid(workspace);
  clearLiveWorkspaceCache();
  resetPanelSessions();
  clearProcessCommandsCache();
  return result !== "alive";
}

export type { ServiceAction };
