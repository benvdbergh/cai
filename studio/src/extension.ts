import * as vscode from "vscode";
import { accentColor } from "./catalog.ts";
import { registerCommands } from "./host/commands.ts";
import { pointEngineAtBundle } from "./host/engine-assets.ts";
import { registerLifecycle } from "./host/lifecycle.ts";
import { registerMcp } from "./host/mcp.ts";
import { broadcastAccent } from "./host/panels.ts";
import { registerSettingsSync } from "./host/settings-sync.ts";
import { registerStatusBar } from "./host/status-bar.ts";
import { registerSidebar } from "./host/tree.ts";

export function activate(context: vscode.ExtensionContext): void {
  if (typeof context.extensionPath === "string") pointEngineAtBundle(context.extensionPath);
  // Register the side panel before the caid probe.
  const sidebar = registerSidebar(context);
  registerCommands(context, sidebar);
  if (typeof vscode.workspace.onDidChangeConfiguration === "function") {
    context.subscriptions.push(
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (!event.affectsConfiguration("studio.highlight_color")) return;
        const setting = vscode.workspace.getConfiguration().get<string>("studio.highlight_color");
        const accent = accentColor(setting);
        sidebar.updateAccent(accent);
        broadcastAccent(accent);
      }),
    );
  }
  safeRegister(() => registerSettingsSync(context));
  safeRegister(() => registerStatusBar(context));
  safeRegister(() => registerMcp(context));
  safeRegister(() => registerLifecycle(context, () => void sidebar.refresh()));
}

function safeRegister(register: () => void): void {
  try {
    register();
  } catch {
    // A caid or host error must not block the side panel.
  }
}

export function deactivate(): void {}
