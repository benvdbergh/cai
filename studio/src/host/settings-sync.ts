// Native `cai.*` settings reach caid through workspace.yaml (FEAT-041).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import { activeEditorPath } from "./active-file.ts";
import { selectWorkspaceRoot, SERVICE_COMMAND } from "./lifecycle-core.ts";
import { applySettingChanges, configuredWorkspace, yamlPath, type SettingChange } from "./settings-sync-core.ts";

/** Every `cai.*` setting that the Studio writes to workspace.yaml. */
function syncedKeys(context: vscode.ExtensionContext): string[] {
  const configuration = (context.extension?.packageJSON as { contributes?: { configuration?: unknown } } | undefined)?.contributes
    ?.configuration;
  const groups = Array.isArray(configuration) ? configuration : configuration ? [configuration] : [];
  return groups
    .flatMap((group) => Object.keys((group as { properties?: Record<string, unknown> }).properties ?? {}))
    .filter((key) => yamlPath(key) !== undefined);
}

/** The workspace folder: `cai.workspace.path` when set, else the open folder that holds workspace.yaml. */
export function studioWorkspace(): string | undefined {
  const folders = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
  const configured = configuredWorkspace(vscode.workspace.getConfiguration("cai").get("workspace.path"), folders[0]);
  if (configured && existsSync(join(configured, "workspace.yaml"))) return configured;
  return selectWorkspaceRoot(folders, activeEditorPath());
}

/** The value the person set at the narrowest scope, or undefined when none is set. */
function explicitValue(key: string): unknown {
  const info = vscode.workspace.getConfiguration().inspect(key);
  return info?.workspaceFolderValue ?? info?.workspaceValue ?? info?.globalValue;
}

export function registerSettingsSync(context: vscode.ExtensionContext): void {
  if (typeof vscode.workspace.onDidChangeConfiguration !== "function") return;
  const keys = syncedKeys(context);
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      const changed = keys.filter((key) => event.affectsConfiguration(key));
      if (changed.length === 0) return;
      void writeSettings(changed.map((key) => ({ key, value: explicitValue(key) })));
    }),
  );
}

async function writeSettings(changes: SettingChange[]): Promise<void> {
  if (!vscode.workspace.isTrusted) return;
  const workspace = studioWorkspace();
  if (!workspace) return;
  const file = join(workspace, "workspace.yaml");
  try {
    const before = readFileSync(file, "utf8");
    const after = applySettingChanges(before, changes);
    if (after === before) return;
    writeFileSync(file, after);
  } catch (error) {
    void vscode.window.showWarningMessage(`CAI could not save the setting to workspace.yaml: ${(error as Error).message}`);
    return;
  }
  const picked = await vscode.window.showInformationMessage(
    "CAI saved the setting to workspace.yaml. Restart caid to apply it.",
    "Service actions",
  );
  if (picked) await vscode.commands.executeCommand(SERVICE_COMMAND);
}
