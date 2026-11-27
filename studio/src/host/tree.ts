import * as vscode from "vscode";
import { SHELL_GROUPS, TREE_VIEW_ID, type ViewId } from "../catalog.ts";
import { openViewArguments } from "./route.ts";

export interface GroupNode {
  kind: "group";
  id: string;
  label: string;
}

export interface EntryNode {
  kind: "entry";
  id: string;
  label: string;
  viewId?: ViewId;
  enabled: boolean;
}

export type ShellNode = GroupNode | EntryNode;

export function groupNodes(): GroupNode[] {
  return SHELL_GROUPS.map((group) => ({
    kind: "group",
    id: group.id,
    label: group.label,
  }));
}

export function entryNodes(groupId: string): EntryNode[] {
  const group = SHELL_GROUPS.find((item) => item.id === groupId);
  if (!group) {
    return [];
  }
  return group.entries.map((entry) => ({
    kind: "entry",
    id: entry.id,
    label: entry.label,
    viewId: entry.viewId,
    enabled: entry.enabled,
  }));
}

/** Tree item ids must be unique. A group and an entry can share a catalog id. */
export function treeItemId(node: ShellNode): string {
  return `${node.kind}:${node.id}`;
}

const PANEL_ERROR: EntryNode = {
  kind: "entry",
  id: "panel-error",
  label: "The side panel could not load.",
  enabled: false,
};

export class StudioTreeProvider implements vscode.TreeDataProvider<ShellNode> {
  getChildren(element?: ShellNode): ShellNode[] {
    try {
      if (!element) {
        return groupNodes();
      }
      if (element.kind === "group") {
        return entryNodes(element.id);
      }
      return [];
    } catch {
      return [PANEL_ERROR];
    }
  }

  getTreeItem(node: ShellNode): vscode.TreeItem {
    try {
      return treeItem(node);
    } catch {
      return treeItem(PANEL_ERROR);
    }
  }
}

function treeItem(node: ShellNode): vscode.TreeItem {
  if (node.kind === "group") {
    const item = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.Expanded);
    item.contextValue = "cai.group";
    item.id = treeItemId(node);
    return item;
  }
  const item = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.None);
  item.id = treeItemId(node);
  if (node.enabled && node.viewId) {
    item.contextValue = "cai.view";
    item.command = {
      command: "cai.openView",
      title: node.label,
      arguments: openViewArguments(node.viewId, node.viewId === "domains" ? node.id : undefined),
    };
  } else {
    item.contextValue = "cai.disabled";
    item.description = "Phase 4";
  }
  return item;
}

export function registerTree(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider(TREE_VIEW_ID, new StudioTreeProvider()),
  );
}
