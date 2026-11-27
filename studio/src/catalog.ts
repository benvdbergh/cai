/** Side panel groups from 02 · Information architecture and navigation. */

import { fixtureBundle } from "./views/domains/fixture.ts";

export const ACTIVITY_CONTAINER_ID = "cai";
export const TREE_VIEW_ID = "cai.views";

export const COMMANDS = {
  openView: "cai.openView",
  runCheck: "cai.runCheck",
  switchWorkspace: "cai.switchWorkspace",
  openDomain: "cai.openDomain",
} as const;

export const VIEW_IDS = [
  "ingest",
  "domains",
  "relation-vocabulary",
  "viewpoints",
  "review",
  "notifications",
  "working-memory",
  "settings",
  "health",
  "front-matter",
  "completeness",
  "graph-explorer",
  "workspace",
] as const;

export type ViewId = (typeof VIEW_IDS)[number];

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isViewId(value: string): value is ViewId {
  return (VIEW_IDS as readonly string[]).includes(value);
}

export interface ShellEntry {
  id: string;
  label: string;
  viewId?: ViewId;
  enabled: boolean;
}

export interface ShellGroup {
  id: string;
  label: string;
  entries: readonly ShellEntry[];
}

/** Domain ids and titles come from the domains view fixture. */
const DOMAIN_PANEL_ENTRIES: readonly ShellEntry[] = fixtureBundle().domains.map((domain) => ({
  id: domain.id,
  label: domain.title,
  viewId: "domains",
  enabled: true,
}));

export function entryHref(entry: ShellEntry): string {
  if (!entry.viewId) {
    return "";
  }
  if (entry.viewId === "domains") {
    return `?view=domains&domain=${encodeURIComponent(entry.id)}`;
  }
  return `?view=${entry.viewId}`;
}

export const SHELL_GROUPS: readonly ShellGroup[] = [
  {
    id: "workflow",
    label: "Workflow",
    entries: [
      { id: "ingest", label: "Ingest", viewId: "ingest", enabled: true },
      { id: "review", label: "Review queue", viewId: "review", enabled: true },
      { id: "notifications", label: "Notifications", viewId: "notifications", enabled: true },
      { id: "working-memory", label: "Working memory", viewId: "working-memory", enabled: true },
    ],
  },
  {
    id: "domains",
    label: "Domains",
    entries: [
      ...DOMAIN_PANEL_ENTRIES,
      {
        id: "relation-vocabulary",
        label: "Relation vocabulary",
        viewId: "relation-vocabulary",
        enabled: true,
      },
    ],
  },
  {
    id: "explore",
    label: "Explore",
    entries: [
      { id: "graph-explorer", label: "Graph explorer", viewId: "graph-explorer", enabled: true },
      { id: "completeness", label: "Completeness", viewId: "completeness", enabled: true },
      { id: "front-matter", label: "Front matter", viewId: "front-matter", enabled: true },
      { id: "connectors", label: "Connectors", enabled: false },
    ],
  },
  {
    id: "viewpoints",
    label: "Viewpoints",
    entries: [
      { id: "viewpoints", label: "Viewpoints", viewId: "viewpoints", enabled: true },
    ],
  },
  {
    id: "operate",
    label: "Operate",
    entries: [
      { id: "health", label: "Health overview", viewId: "health", enabled: true },
      { id: "automations", label: "Automations", enabled: false },
    ],
  },
  {
    id: "configure",
    label: "Configure",
    entries: [
      { id: "settings", label: "Settings", viewId: "settings", enabled: true },
      { id: "workspace", label: "Workspace", viewId: "workspace", enabled: true },
    ],
  },
];

export function viewTitle(viewId: ViewId): string {
  if (viewId === "domains") {
    return "Domains";
  }
  for (const group of SHELL_GROUPS) {
    for (const entry of group.entries) {
      if (entry.viewId === viewId) {
        return entry.label;
      }
    }
  }
  return viewId;
}

/** A hex setting overrides the theme accent. The value theme keeps the focus border. */
export function accentColor(setting: string | undefined): string | undefined {
  if (setting && HEX_COLOR.test(setting)) {
    return setting;
  }
  return undefined;
}
