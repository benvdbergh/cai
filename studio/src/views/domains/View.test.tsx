import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CaidTimeoutError, CaidUnreachableError, installCaidBridge, resetCaidBridge } from "../../caid/browser.ts";
import { fixedLayout, OPEN_IN_EXPLORER_LABEL, type LayoutRequest, type LayoutService } from "../../graph/index.ts";
import type { CaidCall } from "./caid.ts";
import { fixtureBundle } from "./fixture.ts";
import { ASSIGNED_HEADING } from "./HierarchyView.tsx";
import { CORE_ID, linksFromDetail, nodesFromTree } from "./model.ts";
import { FIXTURE_BANNER, missingRelationText, View as DomainsView, type ViewProps } from "./View.tsx";

/** jsdom has no layout: React Flow needs these to mount. */
class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
class IdentityMatrix {
  m22 = 1;
  constructor(_transform?: string) {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoResizeObserver);
  vi.stubGlobal("DOMMatrixReadOnly", IdentityMatrix);
});
afterEach(() => {
  cleanup();
  resetCaidBridge();
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** Records each layout request and answers at once with a grid, so a test sees the drawing. */
function recorder(): { service: LayoutService; requests: LayoutRequest[] } {
  const requests: LayoutRequest[] = [];
  return {
    requests,
    service: {
      async layout(request) {
        requests.push(request);
        return { nodes: fixedLayout("grid", request.nodes), ran: "fixed", failed: false };
      },
    },
  };
}

function View(props: ViewProps) {
  return <DomainsView layoutService={recorder().service} {...props} />;
}

async function show(props: ViewProps = {}): Promise<void> {
  await act(async () => {
    render(<View {...props} />);
  });
}

function flowNode(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
}

function card(id: string): HTMLElement {
  const found = flowNode(id)?.querySelector<HTMLElement>(".cai-node-card");
  if (!found) throw new Error(`no card ${id}`);
  return found;
}

async function findCard(id: string): Promise<HTMLElement> {
  await screen.findByRole("region", { name: "Hierarchy view" });
  await vi.waitFor(() => card(id));
  return card(id);
}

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
    { type: "REPORTS_INTO", from: ["OrgUnit"], to: ["OrgUnit"], vocabulary: "composition" },
    { type: "OWNED_BY", from: ["Process"], to: ["OrgUnit"], vocabulary: "assignment" },
    { type: "PART_OF_PROCESS", from: ["Process"], to: ["Process"], vocabulary: "composition" },
  ],
  unmapped: [],
  vocabulary: [],
};

// A workspace that names its domains and relations unlike cai-vault (FEAT-066).
const PEOPLE_MODEL = {
  domains: [
    { id: "people", title: "People", root: "vault/people", hierarchy_relation: "REPORTS_INTO" },
    { id: "work", title: "Work", root: "vault/work" },
  ],
  types: [
    { name: "Unit", prefix: "UN", domain: "people", label: "Unit" },
    { name: "Job", prefix: "JB", domain: "work", label: "Job" },
  ],
  relations: [
    { type: "REPORTS_INTO", from: ["Unit"], to: ["Unit"], vocabulary: "composition" },
    { type: "HANDLED_BY", from: ["Job"], to: ["Unit"], vocabulary: "assignment" },
    { type: "OWNED_BY", from: ["Job"], to: ["Unit"] },
  ],
  unmapped: [],
  vocabulary: [],
};

const PEOPLE_ROWS = [
  { id: "UN-11111111-0001", title: "Finance", type: "Unit", parent_id: null, state: "baseline" },
  { id: "UN-11111111-0002", title: "Payroll", type: "Unit", parent_id: "UN-11111111-0001", state: "target" },
];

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
    if (method === "GET" && path.startsWith("/node/")) return { node: { id: "OU-a1b2c3d4-e5f6", title: "Payments", type: "OrgUnit", state: "baseline" }, notes: [], edges: [] };
    if (method === "PUT" && path.endsWith("/edges")) return { results: [{ outcome: "add" }] };
    if (method === "POST" && path === "/nodes") return { node_id: "OU-0a0b0c0d-0e0f" };
    if (method === "POST" && /^\/nodes\/[^/]+\/retire$/.test(path)) return { id: "OU-a1b2c3d4-e5f6", status: "deprecated", closed_edges: [] };
    throw new Error(`unexpected ${method} ${path}`);
  };
  return { call, calls };
}

function peopleCall(rows: unknown[] = PEOPLE_ROWS, edges: unknown[] = []): CaidCall {
  return liveCall((method, path) => {
    if (method === "GET" && path === "/model") return PEOPLE_MODEL;
    if (method === "POST" && path === "/graph/query") return { rows };
    if (method === "GET" && path.startsWith("/node/")) {
      return { node: { id: "UN-11111111-0001", title: "Finance", type: "Unit", domain: "people", state: "baseline" }, notes: [], edges };
    }
    return undefined;
  }).call;
}

function allowed(method: string, path: string): boolean {
  if (method === "GET" && (path === "/model" || path.startsWith("/node/"))) return true;
  if (method === "POST" && path === "/graph/query") return true;
  if (method === "PUT" && /^\/nodes\/[^/]+\/edges$/.test(path)) return true;
  if (method === "POST" && (path === "/nodes" || /^\/nodes\/[^/]+\/retire$/.test(path))) return true;
  return false;
}

async function openPages(): Promise<HTMLElement> {
  fireEvent.click(screen.getByRole("button", { name: "Pages" }));
  return screen.getByRole("navigation", { name: "Pages" });
}

describe("Domains view", () => {
  it("AC-036.1 AC-066.1 shows the hierarchy view for a domain with a composition hierarchy", async () => {
    await show({ connection: "offline", initialDomainId: "organization" });
    expect(screen.getByRole("region", { name: "Hierarchy view" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Organization hierarchy" })).toBeTruthy();
    expect(flowNode("OU-a1b2c3d4-e5f6")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hierarchy" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("navigation", { name: "Pages" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Domain dashboard" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Domains" })).toBeNull();
    expect(screen.queryByText("Departments, teams, and roles.")).toBeNull();
    expect(screen.queryByText(/Root folder/)).toBeNull();
    expect(screen.queryByText(/Hierarchy relation/)).toBeNull();
  });

  it("AC-066.2 shows the hierarchy view for a unit domain with the ID people", async () => {
    await show({ connection: "live", call: peopleCall() });
    expect(await findCard("UN-11111111-0001")).toBeTruthy();
    expect(screen.getByRole("group", { name: "People hierarchy" })).toBeTruthy();
  });

  it("AC-066.3 AC-036.3 shows the generic dashboard for a domain with no hierarchy relation", async () => {
    await show({ connection: "offline", initialDomainId: "systems" });
    expect(screen.getByRole("region", { name: "Domain dashboard" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hierarchy" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Hierarchy view" })).toBeNull();
  });

  it("AC-066.4 shows the generic dashboard and says that the hierarchy relation is missing", async () => {
    const call = liveCall((method, path) => {
      if (method === "GET" && path === "/model") return { ...PEOPLE_MODEL, relations: PEOPLE_MODEL.relations.filter((item) => item.type !== "REPORTS_INTO") };
      if (method === "POST" && path === "/graph/query") return { rows: PEOPLE_ROWS };
      return undefined;
    }).call;
    await show({ connection: "live", call });
    expect(await screen.findByRole("region", { name: "Domain dashboard" })).toBeTruthy();
    expect(screen.getByText(missingRelationText("REPORTS_INTO"))).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Hierarchy view" })).toBeNull();
  });

  it("AC-066.5 switches a hierarchy domain to the generic dashboard and back", async () => {
    await show({ connection: "offline", initialDomainId: "organization" });
    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));
    expect(screen.getByRole("region", { name: "Domain dashboard" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Hierarchy view" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Hierarchy" }));
    });
    expect(screen.getByRole("region", { name: "Hierarchy view" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Domain dashboard" })).toBeNull();
  });

  it("AC-066.6 opens the first domain in the model's order when no domain is requested", async () => {
    const { call, calls } = liveCall((method, path) => {
      if (method === "GET" && path === "/model") return { ...PEOPLE_MODEL, domains: [PEOPLE_MODEL.domains[1], PEOPLE_MODEL.domains[0]] };
      return undefined;
    });
    await show({ connection: "live", call });
    expect(await screen.findByRole("heading", { name: "This domain is empty" })).toBeTruthy();
    expect(calls.some((item) => item.method === "POST" && item.path === "/graph/query")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Open overlay" }));
    expect(screen.getByText(/model\/domains\/work\.md/)).toBeTruthy();
  });

  it("AC-066.7 draws each element as a node card, laid out by the ELK.js tree layout from the top down", async () => {
    const { service, requests } = recorder();
    await act(async () => {
      render(<DomainsView connection="live" call={peopleCall()} layoutService={service} />);
    });
    await findCard("UN-11111111-0002");
    expect(card("UN-11111111-0001").getAttribute("data-size")).toBe("full");
    const last = requests[requests.length - 1]!;
    expect(last.kind).toBe("mrtree");
    expect(last.direction).toBe("DOWN");
    expect(last.edges).toEqual([{ id: "UN-11111111-0001>UN-11111111-0002", source: "UN-11111111-0001", target: "UN-11111111-0002" }]);
  });

  it("AC-066.8 shows both parent edges of an element with two parents, with the layered layout", async () => {
    const { service, requests } = recorder();
    const rows = [
      ...PEOPLE_ROWS,
      { id: "UN-11111111-0003", title: "Shared desk", type: "Unit", parent_id: "UN-11111111-0001" },
      { id: "UN-11111111-0003", title: "Shared desk", type: "Unit", parent_id: "UN-11111111-0002" },
    ];
    await act(async () => {
      render(<DomainsView connection="live" call={peopleCall(rows)} layoutService={service} />);
    });
    await findCard("UN-11111111-0003");
    const last = requests[requests.length - 1]!;
    expect(last.kind).toBe("layered");
    expect(last.edges.filter((edge) => edge.target === "UN-11111111-0003").map((edge) => edge.source)).toEqual(["UN-11111111-0001", "UN-11111111-0002"]);
  });

  it("AC-066.10 AC-066.11 AC-036.6 lists items assigned by term, not a relation named OWNED_BY with no term", async () => {
    const edges = [
      { type: "HANDLED_BY", direction: "in", node: { id: "JB-22222222-0001", title: "Payroll run", type: "Job", domain: "work" } },
      { type: "OWNED_BY", direction: "in", node: { id: "JB-22222222-0002", title: "Audit", type: "Job", domain: "work" } },
    ];
    await show({ connection: "live", call: peopleCall(PEOPLE_ROWS, edges) });
    const assigned = await screen.findByRole("region", { name: ASSIGNED_HEADING });
    await vi.waitFor(() => expect(within(assigned).getByText("Payroll run")).toBeTruthy());
    expect(within(assigned).queryByText("Audit")).toBeNull();
    const panel = await screen.findByRole("complementary", { name: "Node details" });
    await vi.waitFor(() => expect(within(panel).getByRole("heading", { name: "Incoming · OWNED_BY" })).toBeTruthy());
    expect(within(panel).getAllByText("Audit").length).toBeGreaterThan(0);
  });

  it("AC-036.6 lists what other domains assign to the selected unit in the fixture", async () => {
    await show({ connection: "offline" });
    await act(async () => {
      fireEvent.click(flowNode("OU-b2c3d4e5-f6a7")!);
    });
    const assigned = screen.getByRole("region", { name: ASSIGNED_HEADING });
    expect(within(assigned).getByText("Settlement run")).toBeTruthy();
    expect(within(assigned).getByText("Processes")).toBeTruthy();
    expect(within(assigned).queryByText("PC-d0e1f2a3-b4c5")).toBeNull();
  });

  it("AC-066.12 AC-036.7 collapses and expands a branch and lays it out again", async () => {
    const { service, requests } = recorder();
    await act(async () => {
      render(<DomainsView connection="offline" layoutService={service} />);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Collapse Payments" }));
    });
    expect(flowNode("OU-b2c3d4e5-f6a7")).toBeNull();
    expect(flowNode("OU-a1b2c3d4-e5f6")).toBeTruthy();
    const collapsed = requests.length;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Expand Payments" }));
    });
    expect(flowNode("OU-b2c3d4e5-f6a7")).toBeTruthy();
    expect(requests.length).toBeGreaterThan(collapsed);
    expect(requests[requests.length - 1]!.nodes.map((node) => node.id)).toContain("OU-b2c3d4e5-f6a7");
  });

  it("AC-066.13 a click selects the element and the shared detail panel shows it with Open in Graph explorer", async () => {
    await show({ connection: "offline" });
    await act(async () => {
      fireEvent.click(flowNode("OU-b2c3d4e5-f6a7")!);
    });
    expect(card("OU-b2c3d4e5-f6a7").getAttribute("data-selected")).toBe("true");
    const panel = screen.getByRole("complementary", { name: "Node details" });
    expect(await within(panel).findByRole("heading", { name: "Core Payments" })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: OPEN_IN_EXPLORER_LABEL })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Unit details" })).toBeNull();
  });

  it("AC-066.14 AC-036.4 draws a target element with a dashed outline", async () => {
    await show({ connection: "offline" });
    expect(card("OU-d4e5f6a7-b8c9").getAttribute("data-target")).toBe("true");
    expect(card("OU-a1b2c3d4-e5f6").getAttribute("data-target")).toBeNull();
  });

  it("AC-066.15 shows a target element from the domain-tree row's state", async () => {
    await show({ connection: "live", call: peopleCall() });
    expect((await findCard("UN-11111111-0002")).getAttribute("data-target")).toBe("true");
  });

  it("AC-066.16 takes no card color from the type, and shows the type as text", async () => {
    await show({ connection: "offline" });
    for (const id of ["OU-a1b2c3d4-e5f6", "TM-c3d4e5f6-a7b8"]) expect(card(id).getAttribute("style")).toBeNull();
    expect(card("TM-c3d4e5f6-a7b8").textContent).toContain("Team");
    expect(card("OU-a1b2c3d4-e5f6").textContent).toContain("Organizational unit");
  });

  it("AC-066.17 offers zoom and fit as buttons that the keyboard reaches", async () => {
    await show({ connection: "offline" });
    const canvas = screen.getByRole("group", { name: "Organization hierarchy" });
    for (const name of ["Zoom In", "Zoom Out", "Fit View"]) {
      const button = within(canvas).getByRole("button", { name });
      expect(button.tagName).toBe("BUTTON");
      expect(button.tabIndex).toBe(0);
      button.focus();
      expect(document.activeElement).toBe(button);
      await act(async () => {
        fireEvent.click(button);
      });
    }
    const viewport = canvas.querySelector<HTMLElement>(".react-flow__viewport")!;
    const before = viewport.style.transform;
    await act(async () => {
      fireEvent.click(within(canvas).getByRole("button", { name: "Zoom In" }));
    });
    await vi.waitFor(() => expect(viewport.style.transform).not.toBe(before));
  });

  it("AC-066.18 AC-036.8 opens Pages on any domain and filters them by the search text", async () => {
    await show({ connection: "offline", initialDomainId: "organization" });
    const orgPages = await openPages();
    expect(orgPages.textContent).toContain("Core Payments");
    cleanup();
    await show({ connection: "offline", initialDomainId: "strategy" });
    await openPages();
    fireEvent.change(screen.getByLabelText("Search pages"), { target: { value: "psd2" } });
    const nav = screen.getByRole("navigation", { name: "Pages" });
    expect(nav.textContent).toContain("PSD2");
    expect(nav.textContent).not.toContain("Self-service onboarding");
  });

  it("AC-066.18 AC-036.9 shows breadcrumbs, child pages, and a cross-domain link in Pages", async () => {
    await show({ connection: "offline", initialDomainId: "strategy" });
    const nav = await openPages();
    expect(screen.getByRole("heading", { name: "Theme" })).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Self-service onboarding" }));
    const article = screen.getByRole("article", { name: "Page reader" });
    expect(within(article).getByRole("button", { name: "Grow merchant volume" })).toBeTruthy();
    expect(within(article).getByRole("heading", { name: "Pages below this one" })).toBeTruthy();
    expect(within(article).getByRole("button", { name: "Merchant onboarding" })).toBeTruthy();
    expect(within(article).getByRole("heading", { name: "Links to other domains" })).toBeTruthy();
    expect(within(article).getByText("OU-a1b2c3d4-e5f6")).toBeTruthy();
    // An inverse relation reads along its term.
    expect(within(article).getByText("assignment")).toBeTruthy();
    expect(within(article).queryByText("OWNED_BY")).toBeNull();
  });

  it("AC-036.3 shows the generic dashboard with drift and links grouped along their term", async () => {
    await show({ connection: "offline", initialDomainId: "processes" });
    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));
    expect(screen.getByRole("region", { name: "Domain dashboard" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Hierarchy (graph)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Folder tree" })).toBeTruthy();
    expect(screen.getByText(/drift/)).toBeTruthy();
    expect(screen.getByText("vault/processes/order-to-cash/settlement-run")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Entities by type" })).toBeTruthy();
    expect(screen.getAllByText("Process step").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "from Organization" })).toBeTruthy();
    const side = screen.getByRole("complementary", { name: "Cross-domain links" });
    const line = Array.from(side.querySelectorAll("p")).find((item) => item.textContent?.includes("PC-d0e1f2a3-b4c5"));
    expect(line?.textContent).toBe("OU-b2c3d4e5-f6a7 Core Payments assignment PC-d0e1f2a3-b4c5 Settlement run");
    expect(side.textContent).not.toContain("OWNED_BY");
  });

  it("AC-036.4 marks a deprecated and an archived entity", async () => {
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
    await show({ connection: "live", call });
    expect((await findCard("OU-a1b2c3d4-e5f6")).textContent).toContain("deprecated");
    expect(card("OU-b2c3d4e5-f6a7").textContent).toContain("archived");
  });

  it("AC-036.11 shows the error state on a domain-tree error and keeps no fixture rows", async () => {
    const { call, calls } = liveCall((method, path) => {
      if (method === "POST" && path === "/graph/query") throw new Error("The query failed.");
      return undefined;
    });
    await show({ connection: "live", call });
    expect(await screen.findByRole("heading", { name: "Domains did not load" })).toBeTruthy();
    expect(screen.getByText("The query failed.")).toBeTruthy();
    expect(screen.queryByText(FIXTURE_BANNER)).toBeNull();
    expect(screen.queryByText("Core Payments")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    await screen.findByRole("heading", { name: "Domains did not load" });
    expect(calls.filter((item) => item.method === "POST" && item.path === "/graph/query").length).toBe(2);
  });

  it("AC-036.14 drops a rejected edge and reads a two-parent id once", () => {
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

  it("AC-036.5 shows core ids in the XYZ-a1b2c3d4-e5f6 form", async () => {
    await show({ connection: "offline" });
    for (const node of fixtureBundle().nodes) expect(node.id).toMatch(CORE_ID);
    expect((await screen.findAllByText("OU-a1b2c3d4-e5f6")).length).toBeGreaterThan(0);
  });

  it("AC-036.14 shows live rows when the host session answers", async () => {
    installCaidBridge({
      postMessage(message) {
        const call = message as { id: number; method: string; path: string };
        const body =
          call.path === "/model"
            ? LIVE_MODEL
            : call.path === "/graph/query"
              ? { rows: [{ id: "OU-11111111-2222", title: "Treasury", type: "OrgUnit", parent_id: null }] }
              : { node: { id: "OU-11111111-2222", title: "Treasury", state: "baseline" }, notes: [], edges: [] };
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "cai-result", id: call.id, down: false, status: 200, body },
          }),
        );
      },
    });
    await show();
    expect((await findCard("OU-11111111-2222")).textContent).toContain("Treasury");
    expect(screen.queryByText(FIXTURE_BANNER)).toBeNull();
    expect(screen.queryByText("Payments")).toBeNull();
  });

  it("AC-036.10 AC-066.19 shows the fixture's hierarchy view when caid is down", async () => {
    const calls: string[] = [];
    const call: CaidCall = (method, path) => {
      calls.push(`${method} ${path}`);
      return Promise.reject(new CaidUnreachableError("caid is down"));
    };
    await show({ connection: "probe", call });
    expect(await screen.findByRole("region", { name: "Hierarchy view" })).toBeTruthy();
    expect(screen.getByText("caid is down. The rows are fixture data.")).toBeTruthy();
    const panel = screen.getByRole("complementary", { name: "Node details" });
    expect(await within(panel).findByRole("heading", { name: "Payments" })).toBeTruthy();
    expect(calls).toEqual(["GET /model"]);
  });

  it("never overwrites a live page with fixtures when GET /node fails or times out", async () => {
    const { call } = liveCall((method, path) => {
      if (method === "GET" && path.startsWith("/node/")) {
        throw new CaidTimeoutError("caid did not respond to GET /node/OU-a1b2c3d4-e5f6 within 15s.");
      }
      return undefined;
    });
    await show({ connection: "probe", call });
    expect(await findCard("OU-a1b2c3d4-e5f6")).toBeTruthy();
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
    await show({ connection: "probe", call });
    expect(await screen.findByRole("heading", { name: "Domains did not load" })).toBeTruthy();
    expect(screen.queryByText(FIXTURE_BANNER)).toBeNull();
  });

  it("AC-036.11 shows ErrorState when the load fails", async () => {
    const call: CaidCall = () => Promise.reject(new Error("The model is invalid."));
    await show({ connection: "live", call });
    expect(await screen.findByRole("heading", { name: "Domains did not load" })).toBeTruthy();
    expect(screen.getByText("The model is invalid.")).toBeTruthy();
  });

  it("AC-036.12 shows LoadingState while the load is open", () => {
    const call: CaidCall = () => new Promise(() => undefined);
    render(<View connection="live" call={call} />);
    expect(screen.getByText("Loading domains")).toBeTruthy();
  });

  it("AC-036.13 shows EmptyState when the model has no domain", async () => {
    const call: CaidCall = async () => ({ domains: [], types: [], relations: [], unmapped: [], vocabulary: [] });
    await show({ connection: "live", call });
    expect(await screen.findByRole("heading", { name: "No domains" })).toBeTruthy();
  });

  it("AC-036.14 loads the model and the domain tree from caid", async () => {
    const { call, calls } = liveCall();
    await show({ connection: "live", call });
    expect(await findCard("OU-a1b2c3d4-e5f6")).toBeTruthy();
    expect(calls.some((item) => item.method === "GET" && item.path === "/model")).toBe(true);
    expect(calls).toContainEqual({
      method: "POST",
      path: "/graph/query",
      body: { name: "domain-tree", params: { domain: "organization" } },
    });
    expect(calls.every((item) => allowed(item.method, item.path))).toBe(true);
  });

  it("AC-036.15 retires an entity and hard-deletes it after confirm", async () => {
    await show({ connection: "offline" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Retire entity" }));
    });
    expect(card("OU-a1b2c3d4-e5f6").textContent).toContain("deprecated");
    fireEvent.click(screen.getByRole("button", { name: "Hard delete" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm hard delete" }));
    });
    expect(flowNode("OU-a1b2c3d4-e5f6")).toBeNull();
  });

  it("AC-036.16 retires through POST /nodes/{id}/retire and calls no delete route for hard delete", async () => {
    const { call, calls } = liveCall();
    await show({ connection: "live", call });
    await findCard("OU-a1b2c3d4-e5f6");
    fireEvent.click(screen.getByRole("button", { name: "Retire entity" }));
    expect(await screen.findByText(/Retired OU-a1b2c3d4-e5f6/)).toBeTruthy();
    expect(calls).toContainEqual({ method: "POST", path: "/nodes/OU-a1b2c3d4-e5f6/retire", body: {} });
    fireEvent.click(screen.getByRole("button", { name: "Hard delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm hard delete" }));
    expect(screen.getByText(/Hard delete has no route yet/)).toBeTruthy();
    expect(calls.every((item) => allowed(item.method, item.path))).toBe(true);
    expect(calls.some((item) => item.method === "DELETE")).toBe(false);
  });

  it("AC-036.17 offers a folder move and keeps the folder until confirm", async () => {
    await show({ connection: "offline", initialDomainId: "processes" });
    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));
    fireEvent.click(screen.getAllByRole("button", { name: /PC-b3c4d5e6-f7a8/ })[0]!);
    expect(screen.queryByRole("button", { name: "Move the folder" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Move under another parent" }));
    fireEvent.click(screen.getByRole("button", { name: /^Order to cash$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Apply move" }));
    expect(screen.getByText("vault/processes/finance-ops")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Move the folder" }));
    expect(screen.getByText("vault/processes/order-to-cash/finance-ops")).toBeTruthy();
  });

  it("AC-036.18 names the overlay, the hub note, and the assembled skill", async () => {
    await show({ connection: "offline" });
    fireEvent.click(screen.getByRole("button", { name: "Open overlay" }));
    expect(screen.getByText(/model\/domains\/organization\.md/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open hub note" }));
    expect(screen.getByText(/vault\/organization\/_organization\.md/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show assembled domain skill" }));
    expect(screen.getByRole("region", { name: "Assembled domain skill" }).textContent).toContain("REPORTS_INTO");
  });

  it("asks the host to open the overlay, the hub note, and Completeness", async () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    await show({ connection: "offline" });
    fireEvent.click(screen.getByRole("button", { name: "Open overlay" }));
    fireEvent.click(screen.getByRole("button", { name: "Open hub note" }));
    fireEvent.click(screen.getByRole("button", { name: "Open in Completeness" }));
    expect(postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: "cai-open-note", path: "model/domains/organization.md" },
      { type: "cai-open-note", path: "vault/organization/_organization.md" },
      { type: "cai-open-view", view: "completeness", filter: "organization" },
    ]);
  });

  it("AC-036.19 creates a fixture entity with a core id", async () => {
    await show({ connection: "offline" });
    fireEvent.click(screen.getByRole("button", { name: "Add entity" }));
    fireEvent.click(screen.getByRole("button", { name: "Organizational unit" }));
    fireEvent.change(screen.getByLabelText("New entity title"), { target: { value: "Risk office" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Create entity" }));
    });
    expect(flowNode("OU-00000001-e5f6")).toBeTruthy();
    expect((await screen.findAllByText("OU-00000001-e5f6"))[0]?.textContent).toMatch(CORE_ID);
  });

  it("AC-036.20 creates a live entity with POST /nodes", async () => {
    const { call, calls } = liveCall();
    await show({ connection: "live", call });
    await findCard("OU-a1b2c3d4-e5f6");
    fireEvent.click(screen.getByRole("button", { name: "Add entity" }));
    fireEvent.click(screen.getByRole("button", { name: "Organizational unit" }));
    fireEvent.change(screen.getByLabelText("New entity title"), { target: { value: "Risk office" } });
    fireEvent.click(screen.getByRole("button", { name: "Create entity" }));
    expect(await screen.findByText(/Created OU-0a0b0c0d-0e0f\./)).toBeTruthy();
    expect(calls).toContainEqual({ method: "POST", path: "/nodes", body: { type: "OrgUnit", title: "Risk office" } });
  });

  it("AC-036.21 calls PUT /nodes/{id}/edges for a cross-domain edge", async () => {
    const { call, calls } = liveCall((method, path) => {
      if (method === "POST" && path === "/graph/query") {
        return { rows: [{ id: "PC-d0e1f2a3-b4c5", title: "Settlement run", type: "Process", parent_id: null }] };
      }
      if (method === "GET" && path.startsWith("/node/")) {
        return { node: { id: "PC-d0e1f2a3-b4c5", title: "Settlement run", state: "baseline" }, notes: [], edges: [] };
      }
      return undefined;
    });
    await show({ connection: "live", call, initialDomainId: "processes" });
    await findCard("PC-d0e1f2a3-b4c5");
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
