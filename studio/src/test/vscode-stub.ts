/** Test stand-in so Vite can resolve the vscode import. Tests replace this module. */
export class TreeItem {
  label: string;
  collapsibleState?: number;
  command?: { command: string; title: string; arguments?: string[] };
  description?: string;
  contextValue?: string;
  id?: string;
  constructor(label: string, collapsibleState?: number) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}

export const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 };
export const ViewColumn = { Active: -1 };

export class McpStdioServerDefinition {
  label: string;
  command: string;
  args: string[];
  constructor(label: string, command: string, args: string[] = []) {
    this.label = label;
    this.command = command;
    this.args = args;
  }
}

export const Uri = {
  joinPath: (...parts: unknown[]) => parts,
};

export const window = {
  registerWebviewViewProvider: () => ({ dispose() {} }),
};
export const commands = {};
export const languages = {};
export const workspace = {
  onDidChangeConfiguration: () => ({ dispose() {} }),
};
export const lm = {};
