import * as vscode from "vscode";
import { activeEditorPath } from "./active-file.ts";
import { mcpLaunch, selectWorkspaceRoot } from "./lifecycle-core.ts";

interface StdioServer {
  label: string;
  command: string;
  args: string[];
}

interface StdioCtor {
  new (label: string, command: string, args?: string[]): StdioServer;
}

interface McpApi {
  registerMcpServerDefinitionProvider(
    id: string,
    provider: { provideMcpServerDefinitions: () => StdioServer[] },
  ): vscode.Disposable;
}

function mcpApi(host: typeof vscode): { api: McpApi; Stdio: StdioCtor } | undefined {
  const vendor = host as typeof vscode & {
    lm?: McpApi;
    McpStdioServerDefinition?: StdioCtor;
  };
  if (!vendor.lm || !vendor.McpStdioServerDefinition) {
    return undefined;
  }
  return { api: vendor.lm, Stdio: vendor.McpStdioServerDefinition };
}

export function registerMcp(context: vscode.ExtensionContext): void {
  const found = mcpApi(vscode);
  if (!found) {
    return;
  }
  const { api, Stdio } = found;
  context.subscriptions.push(
    api.registerMcpServerDefinitionProvider("cai", {
      provideMcpServerDefinitions() {
        const folders = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
        const workspace = selectWorkspaceRoot(folders, activeEditorPath());
        const launch = mcpLaunch(context.extensionUri.fsPath, workspace);
        return [new Stdio("CAI", launch.command, launch.args)];
      },
    }),
  );
}
