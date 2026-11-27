import * as vscode from "vscode";
import { mcpLaunchArgs } from "./mcp-launch.ts";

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
        const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
        return [new Stdio("CAI", "cai-mcp", mcpLaunchArgs(folder))];
      },
    }),
  );
}
