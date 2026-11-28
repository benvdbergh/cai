// Start, stop, and status actions for caid (FEAT-048).
import * as vscode from "vscode";
import { startDetachedCaid } from "../../../engine/api/client.ts";
import { activeEditorPath } from "./active-file.ts";
import { foreignWorkspace, latestHostReport, readSession, refreshHost } from "./diagnostics.ts";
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
export function registerLifecycle(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(SERVICE_COMMAND, () => {
      void openActions(context);
    }),
  );
  if (vscode.workspace.isTrusted) {
    void runAutoStart(context);
    return;
  }
  const grant = vscode.workspace.onDidGrantWorkspaceTrust;
  if (grant) {
    context.subscriptions.push(
      grant(() => {
        void runAutoStart(context);
      }),
    );
  }
}

async function runAutoStart(context: vscode.ExtensionContext): Promise<void> {
  try {
    if (!vscode.workspace.isTrusted) return;
    const autoStart = autoStartEnabled(vscode.workspace.getConfiguration("cai").get("autoStart"));
    const workspace = currentWorkspace(context);
    if (!workspace) return;
    const livePid = readSession(workspace) !== undefined;
    const foreign = await foreignPath(workspace);
    if (autoStartDecision({ trusted: true, autoStart, workspace, livePid, foreign: foreign !== undefined }) === "skip") {
      return;
    }
    await startWorkspace(context, workspace);
    refreshHost(context);
  } catch {
    // The status item shows unreachable when caid does not start.
  }
}

async function openActions(context: vscode.ExtensionContext): Promise<void> {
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
      start: (folder) => startWorkspace(context, folder),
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
  } catch {
    void vscode.window.showInformationMessage("caid did not start. Read .state/logs/caid.log in the workspace.");
  }
}

async function stopWorkspace(workspace: string): Promise<boolean> {
  const result = await stopManagedCaid(workspace);
  return result !== "alive";
}

export type { ServiceAction };
