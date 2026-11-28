import * as vscode from "vscode";
import { registerCommands } from "./host/commands.ts";
import { registerDiagnostics } from "./host/diagnostics.ts";
import { registerLifecycle } from "./host/lifecycle.ts";
import { registerMcp } from "./host/mcp.ts";
import { registerStatusBar } from "./host/status-bar.ts";
import { registerTree } from "./host/tree.ts";

export function activate(context: vscode.ExtensionContext): void {
  // Register the side panel before the caid probe.
  const tree = registerTree(context);
  registerCommands(context, tree);
  safeRegister(() => registerStatusBar(context));
  safeRegister(() => registerDiagnostics(context));
  safeRegister(() => registerMcp(context));
  safeRegister(() => registerLifecycle(context));
}

function safeRegister(register: () => void): void {
  try {
    register();
  } catch {
    // A caid or host error must not block the side panel.
  }
}

export function deactivate(): void {}
