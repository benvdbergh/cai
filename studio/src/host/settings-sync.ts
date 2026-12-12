// Native `cai.*` settings reach caid through workspace.yaml (FEAT-041).
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
  let before: string;
  let after: string;
  try {
    before = readFileSync(file, "utf8");
    after = applySettingChanges(before, changes);
  } catch (error) {
    void vscode.window.showWarningMessage(`CAI could not save the setting to workspace.yaml: ${(error as Error).message}`);
    return;
  }
  if (after === before) return;
  // 00 principle 9: show the change first; the person confirms before the write.
  const names = changes.map((change) => change.key).join(", ");
  for (;;) {
    const picked = await vscode.window.showInformationMessage(
      `Save ${names} to workspace.yaml?`,
      "Save",
      "Show diff",
    );
    if (picked === "Show diff") {
      await showDiff(file, after);
      continue;
    }
    if (picked !== "Save") return;
    break;
  }
  try {
    if (readFileSync(file, "utf8") !== before) throw new Error("the file changed since the diff was made. Change the setting again.");
    writeFileSync(file, after);
  } catch (error) {
    void vscode.window.showWarningMessage(`CAI could not save the setting to workspace.yaml: ${(error as Error).message}`);
    return;
  }
  const next = await vscode.window.showInformationMessage(
    "CAI saved workspace.yaml. caid applies it on its next request; a port, embedding or backup setting applies after a restart. Reset the setting to undo.",
    "Service actions",
  );
  if (next) await vscode.commands.executeCommand(SERVICE_COMMAND);
}

async function showDiff(file: string, proposed: string): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "cai-settings-"));
  const preview = join(dir, "workspace.yaml");
  writeFileSync(preview, proposed);
  await vscode.commands.executeCommand(
    "vscode.diff",
    vscode.Uri.file(file),
    vscode.Uri.file(preview),
    "workspace.yaml ↔ proposed",
  );
}
