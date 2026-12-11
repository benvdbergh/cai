import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CaidTimeoutError, CaidUnreachableError, installCaidBridge, resetCaidBridge } from "../../caid/browser.ts";
import type { CaidCall } from "./caid.ts";
import { fixtureBundle } from "./fixture.ts";
import { CORE_ID, linksFromDetail, nodesFromTree } from "./model.ts";
import { FIXTURE_BANNER, View } from "./View.tsx";

afterEach(() => {
  cleanup();
  resetCaidBridge();
});

const LIVE_MODEL = {
  domains: [
    { id: "organization", title: "Organization", root: "vault/organization", hierarchy_relation: "REPORTS_INTO", description: "Departments, teams, and roles." },
    { id: "processes", title: "Processes", root: "vault/processes", hierarchy_relation: "PART_OF_PROCESS", description: "How work gets done." },
  ],
  types: [
    { name: "OrgUnit", prefix: "OU", domain: "organization", label: "Organizational unit" },
    { name: "Process", prefix: "PC", domain: "processes", label: "Process" },
  ],
  relations: [
    { type: "OWNED_BY", from: ["Process"], to: ["OrgUnit"], vocabulary: "assignment" },
    { type: "PART_OF_PROCESS", from: ["Process"], to: ["Process"], vocabulary: "composition" },
  ],
  unmapped: [],
  vocabulary: [],
};

function liveCall(extra?: (method: string, path: string, body?: unknown) => unknown): { call: CaidCall; calls: { method: string; path: string; body?: unknown }[] } {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const call: CaidCall = async (method, path, body) => {
    calls.push({ method, path, body });
    if (extra) {
      const result = extra(method, path, body);
      if (result !== undefined) return result;
    }
    if (method === "GET" && path === "/model") return LIVE_MODEL;
    if (method === "POST" && path === "/graph/query") {
      return { rows: [{ id: "OU-a1b2c3d4-e5f6", title: "Payments", type: "OrgUnit", parent_id: null }] };
    }
    if (method === "GET" && path.startsWith("/node/")) return { node: { id: "OU-a1b2c3d4-e5f6", state: "baseline" }, notes: [], edges: [] };
    if (method === "PUT" && path.endsWith("/edges")) return { results: [{ outcome: "add" }] };
    if (method === "POST" && path === "/nodes") return { node_id: "OU-0a0b0c0d-0e0f" };
    if (method === "POST" && /^\/nodes\/[^/]+\/retire$/.test(path)) return { id: "OU-a1b2c3d4-e5f6", status: "deprecated", closed_edges: [] };
    throw new Error(`unexpected ${method} ${path}`);
  };
  return { call, calls };
}

function allowed(method: string, path: string): boolean {
  if (method === "GET" && (path === "/model" || path.startsWith("/node/"))) return true;
  if (method === "POST" && path === "/graph/query") return true;
  if (method === "PUT" && /^\/nodes\/[^/]+\/edges$/.test(path)) return true;
  if (method === "POST" && (path === "/nodes" || /^\/nodes\/[^/]+\/retire$/.test(path))) return true;
  return false;
}

describe("Domains view", () => {
  it("shows the org chart for Organization", () => {
    // covers: AC-036.1
    render(<View connection="offline" initialDomainId="organization" />);
    expect(screen.getByRole("region", { name: "Org chart" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /OU-a1b2c3d4-e5f6/ })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Strategy pages" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Domain dashboard" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Domains" })).toBeNull();
    expect(screen.queryByText("Departments, teams, and roles.")).toBeNull();
    expect(screen.queryByText(/Root folder/)).toBeNull();
    expect(screen.queryByText(/Hierarchy relation/)).toBeNull();
  });

  it("shows the wiki for Strategy", () => {
    // covers: AC-036.2
    render(<View connection="offline" initialDomainId="strategy" />);
    expect(screen.getByRole("navigation", { name: "Strategy pages" })).toBeTruthy();
    expect(screen.getByLabelText("Search pages")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Theme" })).toBeTruthy();
  });

  it("shows the generic dashboard for another domain", () => {
    // covers: AC-036.3
    render(<View connection="offline" initialDomainId="processes" />);
    expect(screen.getByRole("region", { name: "Domain dashboard" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Hierarchy (graph)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Folder tree" })).toBeTruthy();
    expect(screen.getByText(/drift/)).toBeTruthy();
    expect(screen.getByText("vault/processes/order-to-cash/settlement-run")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Entities by type" })).toBeTruthy();
    expect(screen.getAllByText("Process step").length).toBeGreaterThan(0);
    // An inverse relation groups along its term: the assignment runs from Organization.
    expect(screen.getByRole("heading", { name: "from Organization" })).toBeTruthy();
  });

  it("reads an inverse relation along its term in the link list", () => {
    // covers: AC-036.3
    render(<View connection="offline" initialDomainId="processes" />);
    const side = screen.getByRole("complementary", { name: "Cross-domain links" });
    const line = Array.from(side.querySelectorAll("p")).find((item) => item.textContent?.includes("PC-d0e1f2a3-b4c5"));
    expect(line?.textContent).toBe("OU-b2c3d4e5-f6a7 Core Payments assignment PC-d0e1f2a3-b4c5 Settlement run");
    expect(side.textContent).not.toContain("OWNED_BY");
  });

  it("reads an inverse relation along its term in the wiki", () => {
    // covers: AC-036.9
    render(<View connection="offline" initialDomainId="strategy" />);
    const nav = screen.getByRole("navigation", { name: "Strategy pages" });
    fireEvent.click(within(nav).getByRole("button", { name: "Self-service onboarding" }));
    const article = screen.getByRole("article", { name: "Page reader" });
    expect(within(article).getByText("assignment")).toBeTruthy();
    expect(within(article).queryByText("OWNED_BY")).toBeNull();
  });

  it("marks a deprecated and an archived entity", async () => {
    // covers: AC-036.4
    const { call } = liveCall((method, path) => {
      if (method === "POST" && path === "/graph/query") {
        return {
          rows: [
            { id: "OU-a1b2c3d4-e5f6", title: "Payments", type: "OrgUnit", parent_id: null, status: "deprecated" },
            { id: "OU-b2c3d4e5-f6a7", title: "Core Payments", type: "OrgUnit", parent_id: "OU-a1b2c3d4-e5f6", status: "archived" },
          ],
        };
      }
      return undefined;
    });
    render(<View connection="live" call={call} />);
    expect(await screen.findByText("deprecated")).toBeTruthy();
    expect(screen.getByText("archived")).toBeTruthy();
    expect(screen.queryByText("retired")).toBeNull();
  });

  it("shows the error state on a domain-tree error and keeps no fixture rows", async () => {
    // covers: AC-036.11
    const { call, calls } = liveCall((method, path) => {
      if (method === "POST" && path === "/graph/query") throw new Error("The query failed.");
      return undefined;
    });
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("heading", { name: "Domains did not load" })).toBeTruthy();
    expect(screen.getByText("The query failed.")).toBeTruthy();
    expect(screen.queryByText(FIXTURE_BANNER)).toBeNull();
    expect(screen.queryByText("Core Payments")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    await screen.findByRole("heading", { name: "Domains did not load" });
    expect(calls.filter((item) => item.method === "POST" && item.path === "/graph/query").length).toBe(2);
  });

  it("drops a rejected edge and reads a two-parent id once", () => {
    // covers: AC-036.14
    const node = fixtureBundle().nodes[0]!;
    const links = linksFromDetail(node, {
      edges: [
        { type: "OWNED_BY", direction: "in", status: "rejected", node: { id: "PC-d0e1f2a3-b4c5", title: "Settlement run", domain: "processes" } },
        { type: "OWNED_BY", direction: "in", node: { id: "PC-e1f2a3b4-c5d6", title: "Payout run", domain: "processes" } },
      ],
    }, []);
    expect(links.map((link) => link.fromId)).toEqual(["PC-e1f2a3b4-c5d6"]);
    const nodes = nodesFromTree("organization", [
      { id: "OU-a1b2c3d4-e5f6", title: "Payments", type: "OrgUnit", parent_id: null },
      { id: "OU-b2c3d4e5-f6a7", title: "Core", type: "OrgUnit", parent_id: "OU-a1b2c3d4-e5f6" },
      { id: "OU-b2c3d4e5-f6a7", title: "Core", type: "OrgUnit", parent_id: "OU-zzzzzzzz-0000" },
    ], []);
    expect(nodes.map((item) => item.id)).toEqual(["OU-a1b2c3d4-e5f6", "OU-b2c3d4e5-f6a7"]);
    expect(nodes.every((item) => item.folder === "")).toBe(true);
  });

  it("draws a target entity with a dashed outline", () => {
    // covers: AC-036.4
    render(<View connection="offline" />);
    const box = screen.getByRole("button", { name: /Planned Risk/ });
    expect(box.getAttribute("data-state")).toBe("target");
    expect(box.style.outline).toContain("dashed");
  });

  it("shows core ids in the XYZ-a1b2c3d4-e5f6 form", () => {
    // covers: AC-036.5
    render(<View connection="offline" />);
    for (const node of fixtureBundle().nodes) expect(node.id).toMatch(CORE_ID);
    expect(screen.getAllByText("OU-a1b2c3d4-e5f6").length).toBeGreaterThan(0);
  });

  it("shows what other domains assign to the selected unit", () => {
    // covers: AC-036.6
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: /OU-b2c3d4e5-f6a7/ }));
    expect(screen.getByRole("heading", { name: "Owns (from other domains)" })).toBeTruthy();
    expect(screen.getByText("Settlement run")).toBeTruthy();
    expect(screen.getByText("PC-d0e1f2a3-b4c5")).toBeTruthy();
  });

  it("collapses and expands a branch", () => {
    // covers: AC-036.7
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: "Collapse Payments" }));
    expect(screen.queryByRole("button", { name: /OU-b2c3d4e5-f6a7/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expand Payments" }));
    expect(screen.getByRole("button", { name: /OU-b2c3d4e5-f6a7/ })).toBeTruthy();
  });

  it("renders a browsable org chart canvas with connectors, zoom controls, and detail pane selection", () => {
    // covers: AC-036.1
    const { container } = render(<View connection="offline" initialDomainId="organization" />);
    const stage = screen.getByRole("region", { name: "Org chart" });
    expect(stage.querySelectorAll("path.org-connector").length).toBeGreaterThan(0);
    expect(screen.getByRole("toolbar", { name: "Chart navigation" })).toBeTruthy();
    expect(screen.getByLabelText("Zoom level").textContent).toBe("100%");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByLabelText("Zoom level").textContent).toBe("120%");
    fireEvent.click(screen.getByRole("button", { name: "100%" }));
    expect(screen.getByLabelText("Zoom level").textContent).toBe("100%");
    fireEvent.click(screen.getByRole("button", { name: /OU-b2c3d4e5-f6a7/ }));
    const detail = screen.getByRole("complementary", { name: "Unit details" });
    expect(within(detail).getByRole("heading", { name: "Core Payments" })).toBeTruthy();
    expect(within(detail).getByText("reports to Payments")).toBeTruthy();
    expect(container.querySelector('.org-card[aria-pressed="true"]')?.textContent).toContain("Core Payments");
  });

  it("filters strategy pages by the search text", () => {
    // covers: AC-036.8
    render(<View connection="offline" initialDomainId="strategy" />);
    fireEvent.change(screen.getByLabelText("Search pages"), { target: { value: "psd2" } });
    const nav = screen.getByRole("navigation", { name: "Strategy pages" });
    expect(nav.textContent).toContain("PSD2");
    expect(nav.textContent).not.toContain("Self-service onboarding");
  });

  it("shows breadcrumbs, child pages, and a cross-domain link", () => {
    // covers: AC-036.9
    render(<View connection="offline" initialDomainId="strategy" />);
    const nav = screen.getByRole("navigation", { name: "Strategy pages" });
    fireEvent.click(within(nav).getByRole("button", { name: "Self-service onboarding" }));
    const article = screen.getByRole("article", { name: "Page reader" });
    expect(within(article).getByRole("button", { name: "Grow merchant volume" })).toBeTruthy();
    expect(within(article).getByRole("heading", { name: "Pages below this one" })).toBeTruthy();
    expect(within(article).getByRole("button", { name: "Merchant onboarding" })).toBeTruthy();
    expect(within(article).getByRole("heading", { name: "Links to other domains" })).toBeTruthy();
    expect(within(article).getByText("OU-a1b2c3d4-e5f6")).toBeTruthy();
  });

  it("shows live rows when the host session answers", async () => {
    // covers: AC-036.14
    installCaidBridge({
      postMessage(message) {
        const call = message as { id: number; method: string; path: string };
        const body =
          call.path === "/model"
            ? LIVE_MODEL
            : call.path === "/graph/query"
              ? { rows: [{ id: "OU-11111111-2222", title: "Treasury", type: "OrgUnit", parent_id: null }] }
              : { node: { id: "OU-11111111-2222", state: "baseline" }, notes: [], edges: [] };
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "cai-result", id: call.id, down: false, status: 200, body },
          }),
        );
      },
    });
    render(<View />);
    expect(await screen.findByRole("button", { name: /Treasury/ })).toBeTruthy();
    expect(screen.queryByText(FIXTURE_BANNER)).toBeNull();
    expect(screen.queryByText("Payments")).toBeNull();
  });

  it("shows fixture data when caid is down", async () => {
    // covers: AC-036.10
    const calls: string[] = [];
    const call: CaidCall = (method, path) => {
      calls.push(`${method} ${path}`);
      return Promise.reject(new CaidUnreachableError("caid is down"));
    };
    render(<View connection="probe" call={call} />);
    expect(await screen.findByRole("region", { name: "Org chart" })).toBeTruthy();
    expect(screen.getByText("caid is down. The rows are fixture data.")).toBeTruthy();
    expect(calls).toEqual(["GET /model"]);
  });

  it("never overwrites a live page with fixtures when GET /node fails or times out", async () => {
    const { call } = liveCall((method, path) => {
      if (method === "GET" && path.startsWith("/node/")) {
        throw new CaidTimeoutError("caid did not respond to GET /node/OU-a1b2c3d4-e5f6 within 15s.");
      }
      return undefined;
    });
    render(<View connection="probe" call={call} />);
    expect(await screen.findByRole("button", { name: /Payments/ })).toBeTruthy();
    expect(await screen.findByText(/Could not load node details/)).toBeTruthy();
    expect(screen.queryByText(FIXTURE_BANNER)).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("never overwrites a live page with fixtures when domain-tree fails with unreachable in probe mode", async () => {
    const { call } = liveCall((method, path) => {
      if (method === "POST" && path === "/graph/query") {
        throw new CaidUnreachableError("caid is down");
      }
      return undefined;
    });
    render(<View connection="probe" call={call} />);
    expect(await screen.findByRole("heading", { name: "Domains did not load" })).toBeTruthy();
    expect(screen.queryByText(FIXTURE_BANNER)).toBeNull();
  });

  it("shows ErrorState when the load fails", async () => {
    // covers: AC-036.11
    const call: CaidCall = () => Promise.reject(new Error("The model is invalid."));
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("heading", { name: "Domains did not load" })).toBeTruthy();
    expect(screen.getByText("The model is invalid.")).toBeTruthy();
  });

  it("shows LoadingState while the load is open", () => {
    // covers: AC-036.12
    const call: CaidCall = () => new Promise(() => undefined);
    render(<View connection="live" call={call} />);
    expect(screen.getByText("Loading domains")).toBeTruthy();
  });

  it("shows EmptyState when the model has no domain", async () => {
    // covers: AC-036.13
    const call: CaidCall = async () => ({ domains: [], types: [], relations: [], unmapped: [], vocabulary: [] });
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("heading", { name: "No domains" })).toBeTruthy();
  });

  it("loads the model and the domain tree from caid", async () => {
    // covers: AC-036.14
    const { call, calls } = liveCall();
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("button", { name: /Payments/ })).toBeTruthy();
    expect(calls.some((item) => item.method === "GET" && item.path === "/model")).toBe(true);
    expect(calls).toContainEqual({
      method: "POST",
      path: "/graph/query",
      body: { name: "domain-tree", params: { domain: "organization" } },
    });
    expect(calls.every((item) => allowed(item.method, item.path))).toBe(true);
  });

  it("retires an entity and hard-deletes it after confirm", () => {
    // covers: AC-036.15
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: "Retire entity" }));
    expect(screen.getByText("retired")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hard delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm hard delete" }));
    expect(screen.queryByRole("button", { name: /OU-a1b2c3d4-e5f6/ })).toBeNull();
  });

  it("retires through POST /nodes/{id}/retire and calls no delete route for hard delete", async () => {
    // covers: AC-036.16
    const { call, calls } = liveCall();
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("button", { name: /Payments/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retire entity" }));
    expect(await screen.findByText(/Retired OU-a1b2c3d4-e5f6/)).toBeTruthy();
    expect(calls).toContainEqual({ method: "POST", path: "/nodes/OU-a1b2c3d4-e5f6/retire", body: {} });
    fireEvent.click(screen.getByRole("button", { name: "Hard delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm hard delete" }));
    expect(screen.getByRole("status").textContent).toContain("Hard delete has no route yet");
    expect(calls.every((item) => allowed(item.method, item.path))).toBe(true);
    expect(calls.some((item) => item.method === "DELETE")).toBe(false);
  });

  it("offers a folder move and keeps the folder until confirm", () => {
    // covers: AC-036.17
    render(<View connection="offline" initialDomainId="processes" />);
    fireEvent.click(screen.getAllByRole("button", { name: /PC-b3c4d5e6-f7a8/ })[0]!);
    expect(screen.queryByRole("button", { name: "Move the folder" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Move under another parent" }));
    fireEvent.click(screen.getByRole("button", { name: /^Order to cash$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Apply move" }));
    expect(screen.getByText("vault/processes/finance-ops")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Move the folder" }));
    expect(screen.getByText("vault/processes/order-to-cash/finance-ops")).toBeTruthy();
  });

  it("names the overlay, the hub note, and the assembled skill", () => {
    // covers: AC-036.18
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: "Open overlay" }));
    expect(screen.getByRole("status").textContent).toContain("model/domains/organization.md");
    fireEvent.click(screen.getByRole("button", { name: "Open hub note" }));
    expect(screen.getByRole("status").textContent).toContain("vault/organization/_organization.md");
    fireEvent.click(screen.getByRole("button", { name: "Show assembled domain skill" }));
    expect(screen.getByRole("region", { name: "Assembled domain skill" }).textContent).toContain("REPORTS_INTO");
  });

  it("asks the host to open the overlay, the hub note, and Completeness", () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: "Open overlay" }));
    fireEvent.click(screen.getByRole("button", { name: "Open hub note" }));
    fireEvent.click(screen.getByRole("button", { name: "Open in Completeness" }));
    expect(postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: "cai-open-note", path: "model/domains/organization.md" },
      { type: "cai-open-note", path: "vault/organization/_organization.md" },
      { type: "cai-open-view", view: "completeness", filter: "organization" },
    ]);
  });

  it("creates a fixture entity with a core id", () => {
    // covers: AC-036.19
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: "Add entity" }));
    fireEvent.click(screen.getByRole("button", { name: "Organizational unit" }));
    fireEvent.change(screen.getByLabelText("New entity title"), { target: { value: "Risk office" } });
    fireEvent.click(screen.getByRole("button", { name: "Create entity" }));
    expect(screen.getAllByText("OU-00000001-e5f6")[0]?.textContent).toMatch(CORE_ID);
  });

  it("creates a live entity with POST /nodes", async () => {
    // covers: AC-036.20
    const { call, calls } = liveCall();
    render(<View connection="live" call={call} />);
    expect(await screen.findByRole("button", { name: /Payments/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add entity" }));
    fireEvent.click(screen.getByRole("button", { name: "Organizational unit" }));
    fireEvent.change(screen.getByLabelText("New entity title"), { target: { value: "Risk office" } });
    fireEvent.click(screen.getByRole("button", { name: "Create entity" }));
    expect(await screen.findByText(/Created OU-0a0b0c0d-0e0f\./)).toBeTruthy();
    expect(calls).toContainEqual({ method: "POST", path: "/nodes", body: { type: "OrgUnit", title: "Risk office" } });
  });

  it("calls PUT /nodes/{id}/edges for a cross-domain edge", async () => {
    // covers: AC-036.21
    const { call, calls } = liveCall((method, path) => {
      if (method === "POST" && path === "/graph/query") {
        return { rows: [{ id: "PC-d0e1f2a3-b4c5", title: "Settlement run", type: "Process", parent_id: null }] };
      }
      if (method === "GET" && path.startsWith("/node/")) {
        return { node: { id: "PC-d0e1f2a3-b4c5", state: "baseline" }, notes: [], edges: [] };
      }
      return undefined;
    });
    render(<View connection="live" call={call} initialDomainId="processes" />);
    expect((await screen.findAllByRole("button", { name: /PC-d0e1f2a3-b4c5/ })).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Add cross-domain edge" }));
    expect(screen.queryByRole("button", { name: /PART_OF_PROCESS/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "OWNED_BY assignment" }));
    fireEvent.change(screen.getByLabelText("Target node"), { target: { value: "OU-a1b2c3d4-e5f6" } });
    fireEvent.click(screen.getByRole("button", { name: "Add edge" }));
    expect(await screen.findByText("The edge is proposed.")).toBeTruthy();
    expect(calls).toContainEqual({
      method: "PUT",
      path: "/nodes/PC-d0e1f2a3-b4c5/edges",
      body: { edges: [{ type: "OWNED_BY", to: "OU-a1b2c3d4-e5f6", confidence: 0.9, state: "baseline" }] },
    });
  });
});
