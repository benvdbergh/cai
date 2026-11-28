import * as vscode from "vscode";
import { SHELL_GROUPS, TREE_VIEW_ID, type ViewId } from "../catalog.ts";
import { parseBundle } from "../views/domains/model.ts";
import { forwardCaidCall } from "./caid-call.ts";
import { activeEditorPath } from "./active-file.ts";
import { connectedCaid } from "./live-workspace.ts";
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

function sameEntries(left: readonly EntryNode[], right: readonly EntryNode[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((item, index) => item.id === right[index]?.id && item.label === right[index]?.label);
}

function liveDomainEntries(domains: readonly { id: string; title: string }[]): EntryNode[] {
  const vocabulary = entryNodes("domains").filter((entry) => entry.viewId !== "domains");
  const items: EntryNode[] = domains.map((domain) => ({
    kind: "entry",
    id: domain.id,
    label: domain.title || domain.id,
    viewId: "domains",
    enabled: true,
  }));
  return [...items, ...vocabulary];
}

export class StudioTreeProvider implements vscode.TreeDataProvider<ShellNode> {
  private entries: EntryNode[] = entryNodes("domains");
  private generation = 0;
  private pending: Promise<void>;
  private readonly listeners = new Set<() => void>();
  readonly onDidChangeTreeData: vscode.Event<void> = (listener) => {
    const run = () => listener();
    this.listeners.add(run);
    return {
      dispose: () => {
        this.listeners.delete(run);
      },
    };
  };

  constructor(private readonly starts: readonly string[]) {
    this.pending = this.load(++this.generation);
  }

  /** Read GET /model once. A later domain tab reads it again. */
  refreshDomains(): void {
    this.pending = this.load(++this.generation);
  }

  private fire(): void {
    for (const listener of this.listeners) listener();
  }

  private async load(generation: number): Promise<void> {
    let next: EntryNode[] | undefined;
    try {
      const session = await connectedCaid(this.starts, activeEditorPath());
      if (generation !== this.generation) return;
      if (!session) return;
      const result = await forwardCaidCall(session, "GET", "/model", undefined);
      if (generation !== this.generation) return;
      if (result.down || result.status !== 200) return;
      next = liveDomainEntries(parseBundle(result.body).domains);
    } catch {
      return;
    }
    if (!next || generation !== this.generation || sameEntries(this.entries, next)) return;
    this.entries = next;
    queueMicrotask(() => this.fire());
  }

  async getChildren(element?: ShellNode): Promise<ShellNode[]> {
    try {
      if (!element) {
        return groupNodes();
      }
      if (element.kind === "group") {
        if (element.id === "domains") {
          await this.pending;
          return this.entries;
        }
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
      arguments: openViewArguments(
        node.viewId,
        node.viewId === "domains" ? node.id : undefined,
        node.viewId === "domains" ? node.label : undefined,
      ),
    };
  } else {
    item.contextValue = "cai.disabled";
    item.description = "Phase 4";
  }
  return item;
}

export function registerTree(context: vscode.ExtensionContext): StudioTreeProvider {
  const starts = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
  const provider = new StudioTreeProvider(starts);
  context.subscriptions.push(vscode.window.registerTreeDataProvider(TREE_VIEW_ID, provider));
  return provider;
}
