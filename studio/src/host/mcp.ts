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

interface FoundMcp {
  api: McpApi;
  Stdio: StdioCtor;
}

function mcpApi(host: typeof vscode): FoundMcp | undefined {
  const vendor = host as typeof vscode & {
    lm?: McpApi;
    McpStdioServerDefinition?: StdioCtor;
  };
  if (!vendor.lm || !vendor.McpStdioServerDefinition) {
    return undefined;
  }
  return { api: vendor.lm, Stdio: vendor.McpStdioServerDefinition };
}

/** cai-mcp can start caid, so an untrusted window registers nothing until trust is granted (AC-048.4). */
export function registerMcp(context: vscode.ExtensionContext): void {
  const found = mcpApi(vscode);
  if (!found) {
    return;
  }
  if (vscode.workspace.isTrusted) {
    provide(context, found);
    return;
  }
  const grant = vscode.workspace.onDidGrantWorkspaceTrust;
  if (grant) {
    context.subscriptions.push(grant(() => provide(context, found)));
  }
}

function provide(context: vscode.ExtensionContext, { api, Stdio }: FoundMcp): void {
  context.subscriptions.push(
    api.registerMcpServerDefinitionProvider("cai", {
      provideMcpServerDefinitions() {
        if (!vscode.workspace.isTrusted) return [];
        const folders = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
        const workspace = selectWorkspaceRoot(folders, activeEditorPath());
        const launch = mcpLaunch(context.extensionUri.fsPath, workspace);
        return [new Stdio("CAI", launch.command, launch.args)];
      },
    }),
  );
}
