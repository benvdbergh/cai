/** Arguments for the cai-mcp process the extension registers. */
export function mcpLaunchArgs(workspacePath: string | undefined): string[] {
  if (!workspacePath) {
    return [];
  }
  return ["--workspace", workspacePath];
}
