import * as vscode from "vscode";
import { COMMANDS } from "../catalog.ts";
import { commandView } from "./command-view.ts";
import { openStudioView } from "./panels.ts";

export function registerCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.openView, (viewId: string) => {
      openStudioView(context, viewId);
    }),
    vscode.commands.registerCommand(COMMANDS.runCheck, () => {
      openStudioView(context, commandView(COMMANDS.runCheck) ?? "health");
    }),
    vscode.commands.registerCommand(COMMANDS.switchWorkspace, () => {
      openStudioView(context, commandView(COMMANDS.switchWorkspace) ?? "workspace");
    }),
    vscode.commands.registerCommand(COMMANDS.openDomain, () => {
      openStudioView(context, commandView(COMMANDS.openDomain) ?? "domains");
    }),
  );
}
