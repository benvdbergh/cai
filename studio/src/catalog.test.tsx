import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_CONTAINER_ID,
  accentColor,
  entryHref,
  SHELL_GROUPS,
  TREE_VIEW_ID,
  viewTitle,
  VIEW_IDS,
} from "./catalog.ts";
import { fixtureBundle } from "./views/domains/fixture.ts";
import { commandView } from "./host/command-view.ts";
import { mcpLaunchArgs } from "./host/mcp-launch.ts";

describe("studio catalog", () => {
  it("lists the five side panel groups in order", () => {
    expect(SHELL_GROUPS.map((group) => group.label)).toEqual([
      "Workflow",
      "Domains",
      "Explore",
      "Viewpoints",
      "Operate",
    ]);
  });

  it("keeps Connectors and Automations disabled", () => {
    const disabled = SHELL_GROUPS.flatMap((group) => group.entries).filter((entry) => !entry.enabled);
    expect(disabled.map((entry) => entry.label)).toEqual(["Connectors", "Automations"]);
    expect(disabled.every((entry) => entry.viewId === undefined)).toBe(true);
  });

  it("uses the shell view ids", () => {
    const enabled = SHELL_GROUPS.flatMap((group) => group.entries)
      .map((entry) => entry.viewId)
      .filter((viewId) => viewId !== undefined);
    expect(new Set([...enabled, "domains"])).toEqual(new Set(VIEW_IDS));
    expect(VIEW_IDS).not.toContain("connectors");
    expect(VIEW_IDS).not.toContain("automations");
  });

  it("lists one entry per domain, then Relation vocabulary", () => {
    const domains = SHELL_GROUPS.find((group) => group.id === "domains");
    const labels = fixtureBundle().domains.map((domain) => domain.title);
    expect(domains?.entries.map((entry) => entry.label)).toEqual([...labels, "Relation vocabulary"]);
    expect(domains?.entries.slice(0, -1).every((entry) => entry.enabled && entry.viewId === "domains")).toBe(true);
    const organization = domains?.entries[0];
    expect(organization ? entryHref(organization) : "").toBe("?view=domains&domain=organization");
    expect(viewTitle("domains")).toBe("Domains");
  });

  it("maps the command palette to views", () => {
    expect(commandView("cai.runCheck")).toBe("health");
    expect(commandView("cai.switchWorkspace")).toBeUndefined();
    expect(commandView("cai.openDomain")).toBe("domains");
  });

  it("passes the workspace to cai-mcp", () => {
    expect(mcpLaunchArgs(undefined)).toEqual([]);
    expect(mcpLaunchArgs("C:/workspaces/acme")).toEqual(["--workspace", "C:/workspaces/acme"]);
  });

  it("accepts a hex accent and keeps theme on the focus border", () => {
    expect(accentColor("theme")).toBeUndefined();
    expect(accentColor("#336699")).toBe("#336699");
    expect(accentColor("#abc")).toBe("#abc");
    expect(accentColor("red")).toBeUndefined();
  });

  it("matches the extension manifest and exposes centralized VS Code settings", () => {
    const manifest = JSON.parse(readFileSync(resolve("package.json"), "utf8")) as {
      name: string;
      contributes: {
        viewsContainers: { activitybar: { id: string }[] };
        views: Record<string, { id: string }[]>;
        commands: { command: string; title: string; icon?: string }[];
        menus: { "view/title"?: { command: string; when?: string }[] };
        configuration: { title: string; properties: Record<string, { default: unknown; enum?: string[] }> }[];
      };
    };
    expect(manifest.name).toBe("cai-studio");
    expect(manifest.contributes.viewsContainers.activitybar.map((item) => item.id)).toEqual([
      ACTIVITY_CONTAINER_ID,
    ]);
    expect(manifest.contributes.views[ACTIVITY_CONTAINER_ID]?.map((item) => item.id)).toEqual([
      TREE_VIEW_ID,
    ]);
    expect(manifest.contributes.commands.map((command) => command.title)).toEqual(
      expect.arrayContaining([
        "CAI: Run check",
        "CAI: Switch workspace",
        "CAI: Open domain",
        "CAI: Open settings",
      ]),
    );
    expect(manifest.contributes.menus["view/title"]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ command: "cai.openSettings", when: "view == cai.views" }),
      ]),
    );
    const properties = Object.assign(
      {},
      ...manifest.contributes.configuration.map((section) => section.properties),
    ) as Record<string, { default: unknown; enum?: string[] }>;
    expect(properties["studio.highlight_color"]?.default).toBe("theme");
    expect(properties["cai.autoStart"]?.default).toBe(true);
    expect(properties["cai.workspace.path"]?.default).toBe("");
    expect(properties["cai.connectors.vault.root"]?.default).toBe("vault/");
    expect(properties["cai.confidence.trusted"]?.default).toBe(0.7);
    expect(properties["cai.ranking.core.halfLifeDays"]?.default).toBe(180);
    expect(properties["cai.autonomy.working.merge"]?.enum).not.toContain("auto");
    expect(properties["cai.autonomy.external.write"]?.enum).toEqual(["blocked"]);
    expect(properties["cai.ingest.bulkLimit"]?.default).toBe(25);
    expect(properties["cai.embedding.provider"]?.default).toBe("local");
    expect(properties["cai.ports.caid"]?.default).toBe(7421);
  });
});
