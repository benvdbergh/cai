import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultSidebarState } from "./model.ts";
import { Sidebar } from "./Sidebar.tsx";
import { SidebarWebview } from "./SidebarWebview.tsx";
import type { SidebarState } from "./types.ts";

const sidebarCss = readFileSync(resolve("src/sidebar/sidebar.css"), "utf8");

afterEach(() => {
  cleanup();
});

function sampleState(overrides: Partial<SidebarState> = {}): SidebarState {
  return {
    ...defaultSidebarState(),
    ...overrides,
  };
}

describe("Sidebar", () => {
  it("renders the clickable workspace switcher card without an embedded brand header", () => {
    const onSwitchWorkspace = vi.fn();
    render(
      <Sidebar
        state={sampleState({
          workspace: { name: "payments-platform", path: "~/work/payments-platform", branch: "main" },
        })}
        onOpenView={vi.fn()}
        onSwitchWorkspace={onSwitchWorkspace}
        onCreateViewpoint={vi.fn()}
      />,
    );

    expect(screen.queryByText("CAI")).toBeNull();
    expect(screen.queryByText("rev 4.0")).toBeNull();
    const switcher = screen.getByRole("button", { name: "Switch workspace: payments-platform" });
    expect(within(switcher).getByText("payments-platform")).toBeTruthy();
    expect(within(switcher).getByText("~/work/payments-platform · main")).toBeTruthy();

    fireEvent.click(switcher);
    expect(onSwitchWorkspace).toHaveBeenCalledTimes(1);
  });

  it("uses native VS Code theme variables with no hard-coded hex colors and full-bleed transparent background", () => {
    expect(sidebarCss).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(sidebarCss).toContain("background: transparent;");
    expect(sidebarCss).toContain("var(--vscode-badge-background)");
    expect(sidebarCss).toContain("var(--vscode-badge-foreground)");
    expect(sidebarCss).toContain("var(--vscode-button-background)");
    expect(sidebarCss).toContain("var(--vscode-focusBorder)");
    expect(sidebarCss).not.toContain("IBM Plex");
  });

  it("renders five collapsible sections expanded by default and toggles items on click", () => {
    render(
      <Sidebar
        state={sampleState()}
        onOpenView={vi.fn()}
        onSwitchWorkspace={vi.fn()}
        onCreateViewpoint={vi.fn()}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "Studio" });
    const headings = within(nav).getAllByRole("heading", { level: 2 });
    expect(headings.map((h) => h.textContent)).toEqual([
      "Workflow",
      "Domains",
      "Explore",
      "Viewpoints",
      "Operate",
    ]);

    const workflowToggle = screen.getByRole("button", { name: "Workflow" });
    expect(workflowToggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /Ingest/ })).toBeTruthy();

    fireEvent.click(workflowToggle);
    expect(workflowToggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: /Ingest/ })).toBeNull();

    fireEvent.click(workflowToggle);
    expect(workflowToggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: /Ingest/ })).toBeTruthy();
  });

  it("renders SVG icons and count badges, hiding zero counts except health score", () => {
    render(
      <Sidebar
        state={sampleState({
          badges: {
            ingest: 7,
            review: 0,
            notifications: 5,
            workingMemory: 0,
            frontMatter: 3,
            health: 84,
          },
        })}
        onOpenView={vi.fn()}
        onSwitchWorkspace={vi.fn()}
        onCreateViewpoint={vi.fn()}
      />,
    );

    const ingestBtn = screen.getByRole("button", { name: /Ingest/ });
    expect(ingestBtn.querySelector("svg")).not.toBeNull();
    expect(within(ingestBtn).getByText("7")).toBeTruthy();

    const reviewBtn = screen.getByRole("button", { name: /Review queue/ });
    expect(reviewBtn.querySelector(".cai-sb-badge")).toBeNull();

    const notificationsBtn = screen.getByRole("button", { name: /Notifications/ });
    expect(within(notificationsBtn).getByText("5")).toBeTruthy();

    const workingBtn = screen.getByRole("button", { name: /Working memory/ });
    expect(workingBtn.querySelector(".cai-sb-badge")).toBeNull();

    const frontMatterBtn = screen.getByRole("button", { name: /Front matter/ });
    expect(within(frontMatterBtn).getByText("3")).toBeTruthy();

    const healthBtn = screen.getByRole("button", { name: /Health overview/ });
    expect(within(healthBtn).getByText("84")).toBeTruthy();
  });

  it("invokes handlers for views, domains, viewpoints, and Create new viewpoint", () => {
    const onOpenView = vi.fn();
    const onCreateViewpoint = vi.fn();
    render(
      <Sidebar
        state={sampleState({
          viewpoints: [
            { id: "capability-heatmap", title: "Capability heatmap" },
            { id: "apps-without-capability", title: "Applications without a capability", tag: "agent" },
            { id: "future-state", title: "Future state", tag: "target" },
          ],
        })}
        onOpenView={onOpenView}
        onSwitchWorkspace={vi.fn()}
        onCreateViewpoint={onCreateViewpoint}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Ingest/ }));
    expect(onOpenView).toHaveBeenLastCalledWith("ingest", undefined);

    fireEvent.click(screen.getByRole("button", { name: "Organization" }));
    expect(onOpenView).toHaveBeenLastCalledWith("domains", {
      domainId: "organization",
      domainTitle: "Organization",
      filter: undefined,
    });

    fireEvent.click(screen.getByRole("button", { name: "Create new viewpoint" }));
    expect(onCreateViewpoint).toHaveBeenCalledTimes(1);

    const agentVp = screen.getByRole("button", { name: /Applications without a capability/ });
    expect(within(agentVp).getByText("agent")).toBeTruthy();
    fireEvent.click(agentVp);
    expect(onOpenView).toHaveBeenLastCalledWith("viewpoints", {
      domainId: undefined,
      domainTitle: undefined,
      filter: "apps-without-capability",
    });

    const targetVp = screen.getByRole("button", { name: /Future state/ });
    expect(within(targetVp).getByText("target")).toBeTruthy();
  });

  it("highlights the active row and keeps Phase 4 items disabled", () => {
    const onOpenView = vi.fn();
    render(
      <Sidebar
        state={sampleState({ activeId: "domains:strategy" })}
        onOpenView={onOpenView}
        onSwitchWorkspace={vi.fn()}
        onCreateViewpoint={vi.fn()}
      />,
    );

    const strategyBtn = screen.getByRole("button", { name: "Strategy" });
    expect(strategyBtn.classList.contains("cai-sb-row--active")).toBe(true);
    expect(strategyBtn.getAttribute("aria-current")).toBe("page");

    const ingestBtn = screen.getByRole("button", { name: /Ingest/ });
    expect(ingestBtn.classList.contains("cai-sb-row--active")).toBe(false);
    expect(ingestBtn.getAttribute("aria-current")).toBeNull();

    const connectors = screen.getByRole("button", { name: "Connectors" });
    const automations = screen.getByRole("button", { name: "Automations" });
    expect(connectors.hasAttribute("disabled")).toBe(true);
    expect(automations.hasAttribute("disabled")).toBe(true);
    expect(screen.getAllByText("Phase 4")).toHaveLength(2);

    fireEvent.click(connectors);
    fireEvent.click(automations);
    expect(onOpenView).not.toHaveBeenCalled();
  });
});

describe("SidebarWebview", () => {
  it("posts ready on mount, receives host state updates, and forwards clicks", () => {
    const postMessage = vi.fn();
    render(<SidebarWebview hostApi={{ postMessage }} />);

    expect(postMessage).toHaveBeenCalledWith({ type: "cai-sidebar-ready" });

    const nextState = sampleState({
      workspace: { name: "cai-vault", path: "C:/Users/me/cai-vault", branch: "dev" },
      badges: { ingest: 12, review: 4, notifications: 5, workingMemory: 7, frontMatter: 6, health: 91 },
      activeId: "review",
    });

    fireEvent(window, new MessageEvent("message", { data: { type: "cai-sidebar-state", state: nextState } }));

    expect(screen.getByText("cai-vault")).toBeTruthy();
    expect(screen.getByText("C:/Users/me/cai-vault · dev")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Review queue/ }).getAttribute("aria-current")).toBe("page");

    fireEvent.click(screen.getByRole("button", { name: "Switch workspace: cai-vault" }));
    expect(postMessage).toHaveBeenLastCalledWith({ type: "cai-sidebar-switch-workspace" });

    fireEvent.click(screen.getByRole("button", { name: "Create new viewpoint" }));
    expect(postMessage).toHaveBeenLastCalledWith({ type: "cai-sidebar-create-viewpoint" });

    fireEvent.click(screen.getByRole("button", { name: /Health overview/ }));
    expect(postMessage).toHaveBeenLastCalledWith({
      type: "cai-sidebar-open",
      viewId: "health",
      domainId: undefined,
      domainTitle: undefined,
      filter: undefined,
    });
  });
});

describe("SidebarWebview saved state", () => {
  it("saves collapsed groups and opens with them after the page reloads", () => {
    let saved: unknown;
    const hostApi = { postMessage: vi.fn(), getState: () => saved, setState: (next: unknown) => (saved = next) };
    render(<SidebarWebview hostApi={hostApi} initialState={sampleState()} />);
    fireEvent.click(screen.getByRole("button", { name: "Workflow" }));
    expect(saved).toEqual({ collapsed: { workflow: true } });
    cleanup();
    render(<SidebarWebview hostApi={hostApi} initialState={sampleState()} />);
    expect(screen.getByRole("button", { name: "Workflow" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: /Review queue/ })).toBeNull();
  });
});
