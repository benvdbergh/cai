import * as vscode from "vscode";
import { COMMANDS } from "../catalog.ts";
import { commandView } from "./command-view.ts";
import { openStudioView } from "./panels.ts";
import type { StudioTreeProvider } from "./tree.ts";

export function registerCommands(context: vscode.ExtensionContext, tree: StudioTreeProvider): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(COMMANDS.openView, (viewId: string, domainId?: string, domainTitle?: string) => {
      openStudioView(context, viewId, domainId, domainTitle);
      if (viewId === "domains") tree.refreshDomains();
    }),
    vscode.commands.registerCommand(COMMANDS.runCheck, () => {
      openStudioView(context, commandView(COMMANDS.runCheck) ?? "health");
    }),
    vscode.commands.registerCommand(COMMANDS.switchWorkspace, () => {
      openStudioView(context, commandView(COMMANDS.switchWorkspace) ?? "workspace");
    }),
    vscode.commands.registerCommand(COMMANDS.openDomain, () => {
      openStudioView(context, commandView(COMMANDS.openDomain) ?? "domains");
      tree.refreshDomains();
    }),
  );
}
