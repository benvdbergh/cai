/** Fictional workspaces. This module does not write a folder. */

export interface WorkspaceRow {
  name: string;
  path: string;
  note: string;
  tag: "active" | "archived" | "";
}

/** A workspace whose caid answered. The view shows this row alone. */
export interface LiveWorkspace {
  name: string;
  path: string;
}

export const SAMPLE_LABEL = "Sample data. These rows are examples.";

/** One active row for the connected workspace. */
export function liveWorkspaceRow(live: LiveWorkspace): WorkspaceRow {
  return {
    name: live.name,
    path: live.path,
    note: "caid is running.",
    tag: "active",
  };
}

export interface WizardStep {
  id: string;
  label: string;
  text: string;
  cli: string;
}

export interface WorkspaceDiff {
  title: string;
  lines: string[];
}

export const FIXTURE_WORKSPACES: WorkspaceRow[] = [
  {
    name: "payments-platform",
    path: "workspaces/payments-platform",
    note: "7 domains. Last opened today.",
    tag: "active",
  },
  {
    name: "sandbox",
    path: "workspaces/sandbox",
    note: "The model is empty.",
    tag: "",
  },
  {
    name: "northwind-bank",
    path: "workspaces/northwind-bank.zip",
    note: "Archived on 2 Mar 2026.",
    tag: "archived",
  },
];

export const WIZARD_STEPS: WizardStep[] = [
  {
    id: "create",
    label: "Create",
    text: "Scaffold the workspace folder with an empty model, a Git repository, and a starter workspace.yaml.",
    cli: "cai workspace new",
  },
  {
    id: "connect",
    label: "Connect",
    text: "Declare the vault root, Jira projects, the org chart, and Confluence link settings. Store each credential in the OS keychain.",
    cli: "",
  },
  {
    id: "model",
    label: "Model",
    text: "Propose domains, types, relations, and expectations from a sample. You review the proposal and apply it. The first questions become viewpoints.",
    cli: "",
  },
  {
    id: "ingest",
    label: "Ingest",
    text: "Fit the existing content into the model. Use scan, plan, and apply by folder.",
    cli: "",
  },
  {
    id: "build",
    label: "Build",
    text: "Run the connectors, validation, graph, indexes, and the first health snapshot.",
    cli: "cai ingest run",
  },
  {
    id: "work",
    label: "Work",
    text: "Activate the workspace and generate the domain skills.",
    cli: "cai workspace use, cai sync-agents",
  },
];

export function createDiff(name: string): WorkspaceDiff {
  const root = `workspaces/${name}`;
  return {
    title: `Create ${name}`,
    lines: [
      `+ ${root}/.gitignore (.state/ ignored)`,
      `+ ${root}/workspace.yaml`,
      `+ ${root}/model/`,
      `+ ${root}/vault/`,
    ],
  };
}

export function switchDiff(from: string, to: string): WorkspaceDiff {
  return {
    title: `Switch to ${to}`,
    lines: [`~ active workspace: ${from} -> ${to}`],
  };
}

export function archiveDiff(name: string): WorkspaceDiff {
  return {
    title: `Archive ${name}`,
    lines: [`+ workspaces/${name}.zip (folder and a graph backup)`, `- workspaces/${name}/.state/`],
  };
}

export function wipeDiff(name: string): WorkspaceDiff {
  return {
    title: `Wipe ${name}`,
    lines: [`- workspaces/${name}/`, `- keychain entries for ${name}`],
  };
}
