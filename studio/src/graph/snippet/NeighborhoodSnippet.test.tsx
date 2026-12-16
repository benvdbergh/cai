import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaidError, installCaidBridge, resetCaidBridge, type CaidCall } from "../../caid/browser.ts";
import { DetailPanel } from "../detail/DetailPanel.tsx";
import { fromNodeRead } from "../detail/data.ts";
import { NodeDetailPanel } from "../detail/NodeDetailPanel.tsx";
import { readModelLabels } from "../model.ts";
import { NeighborhoodSnippet, NodeSnippet, OPEN_SNIPPET_IN_EXPLORER, SNIPPET_LOAD_FAILED, SNIPPET_NO_EDGES } from "./NeighborhoodSnippet.tsx";

const elk = vi.hoisted(() => ({ loaded: false }));
vi.mock("../layout/layout-worker.ts", () => {
  elk.loaded = true;
  return { workerElk: vi.fn() };
});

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

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoResizeObserver);
  vi.stubGlobal("DOMMatrixReadOnly", IdentityMatrix);
});
afterEach(() => {
  cleanup();
  resetCaidBridge();
  vi.unstubAllGlobals();
});

const MODEL = {
  domains: [
    { id: "systems", title: "Systems" },
    { id: "org", title: "Organization" },
  ],
  types: [
    { name: "App", label: "Application" },
    { name: "Team", label: "Team" },
  ],
  relations: [{ type: "OWNED_BY", vocabulary: "assignment" }, { type: "USES" }],
  vocabulary: [],
};

const ref = (id: string, title: string, type = "App", extra: Record<string, unknown> = {}) => ({ id, kind: "entity", layer: "core", type, title, domain: "systems", state: "baseline", ...extra });
const link = (id: string, type: string, direction: "out" | "in", node: unknown, extra: Record<string, unknown> = {}) => ({
  id,
  type,
  direction,
  layer: "core",
  state: "baseline",
  confidence: 0.9,
  status: "active",
  node,
  ...extra,
});
const head = (id: string, title: string, type = "App") => ({ id, kind: "entity", layer: "core", type, domain: "systems", state: "baseline", title, summary: null, confidence: 1, status: "active", evidence: [] });

const NODES: Record<string, unknown> = {
  "AP-1": {
    node: head("AP-1", "Ticketing portal"),
    notes: [],
    sources: [],
    edges: [link("E-1", "OWNED_BY", "out", ref("TM-1", "Ferry operations", "Team")), link("E-2", "USES", "in", ref("AP-2", "Booking app"))],
  },
  "TM-1": {
    node: head("TM-1", "Ferry operations", "Team"),
    notes: [],
    sources: [],
    edges: [link("E-1", "OWNED_BY", "in", ref("AP-1", "Ticketing portal"))],
  },
  "AP-9": { node: head("AP-9", "Lonely app"), notes: [], sources: [], edges: [] },
};

function caid(nodes: Record<string, unknown> = NODES): CaidCall {
  return vi.fn(async (_method: string, path: string) => {
    if (path === "/model") return MODEL;
    const id = decodeURIComponent(path.replace(/^\/node\//, "").split("?")[0]!);
    const body = nodes[id];
    if (!body) throw new CaidError(404, `There is no node ${id}.`);
    return body;
  }) as CaidCall;
}

function detailOf(body: unknown) {
  return fromNodeRead(body, readModelLabels(MODEL))!;
}

async function drawSnippet(body: unknown, props: { include?: { include_target?: boolean }; onOpenInExplorer?: (id: string) => void } = {}) {
  const detail = detailOf(body);
  await act(async () => {
    render(
      <div style={{ width: 600, height: 400 }}>
        <NeighborhoodSnippet start={detail.node} edges={detail.edges} include={props.include} onOpenInExplorer={props.onOpenInExplorer ?? (() => undefined)} />
      </div>,
    );
  });
}

async function openPanel(id = "AP-1", props: Partial<Parameters<typeof NodeDetailPanel>[0]> = {}) {
  await act(async () => {
    render(<NodeDetailPanel nodeId={id} call={caid()} onClose={() => undefined} {...props} />);
  });
  await screen.findByRole("heading", { level: 2 });
  await act(async () => undefined);
}

function flowNode(id: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (!found) throw new Error(`no node ${id}`);
  return found;
}

const card = (id: string) => flowNode(id).querySelector(".cai-node-card") as HTMLElement;
const drawnIds = () => [...document.querySelectorAll(".react-flow__node")].map((el) => el.getAttribute("data-id"));
const snippetRegion = () => screen.getByRole("region", { name: /^Neighborhood of / });

describe("Neighborhood snippet in the shared detail panel", () => {
  // covers: AC-065.1
  it("AC-065.1 draws the node, its direct neighbors and the edges between them with node cards", async () => {
    await openPanel();
    expect(drawnIds()).toEqual(["AP-1", "TM-1", "AP-2"]);
    expect(card("TM-1").textContent).toContain("Ferry operations");
    expect(card("TM-1").textContent).toContain("Team · Systems");
  });

  // covers: AC-065.2
  it("AC-065.2 shows no snippet in the panel the Graph explorer uses, or when the host turns it off", async () => {
    render(<DetailPanel state={{ status: "ready", detail: detailOf(NODES["AP-1"]) }} onFollow={() => undefined} onClose={() => undefined} report={null} onReport={() => undefined} />);
    expect(screen.queryByRole("region", { name: /^Neighborhood of / })).toBeNull();
    cleanup();
    await openPanel("AP-1", { snippet: false });
    expect(screen.queryByRole("region", { name: /^Neighborhood of / })).toBeNull();
    expect(document.querySelector(".react-flow")).toBeNull();
  });

  // covers: AC-065.3
  it("AC-065.3 opens the explorer's local view with the start node selected", async () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    await openPanel();
    fireEvent.click(within(snippetRegion()).getByRole("button", { name: OPEN_SNIPPET_IN_EXPLORER }));
    expect(postMessage).toHaveBeenCalledWith({ type: "cai-open-view", view: "graph-explorer", filter: "AP-1" });
  });

  // covers: AC-065.5
  it("AC-065.5 starts from the node the panel shows after a move and after Back", async () => {
    await openPanel();
    expect(snippetRegion().getAttribute("aria-label")).toBe("Neighborhood of Ticketing portal: 2 neighbors through 2 relations.");
    fireEvent.click(screen.getAllByRole("button").find((b) => b.classList.contains("cai-edge-card") && b.textContent?.includes("Ferry operations"))!);
    await screen.findByRole("heading", { level: 2, name: "Ferry operations" });
    expect(snippetRegion().getAttribute("aria-label")).toBe("Neighborhood of Ferry operations: 1 neighbor through 1 relation.");
    await waitFor(() => expect(drawnIds()).toEqual(["TM-1", "AP-1"]));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { level: 2, name: "Ticketing portal" });
    await waitFor(() => expect(drawnIds()).toEqual(["AP-1", "TM-1", "AP-2"]));
  });

  // covers: AC-065.4
  it("AC-065.4 a click on a neighbor selects it in the drawing and the panel stays on the start node", async () => {
    await openPanel();
    fireEvent.click(flowNode("TM-1"));
    expect(card("TM-1").getAttribute("data-selected")).toBe("true");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Ticketing portal");
    expect(snippetRegion().getAttribute("aria-label")).toContain("Ticketing portal");
  });

  // covers: AC-065.7
  it("AC-065.7 says the node has no edges and still offers Open in Graph explorer", async () => {
    await openPanel("AP-9");
    expect(within(snippetRegion()).getByText(SNIPPET_NO_EDGES)).toBeTruthy();
    expect(within(snippetRegion()).getByRole("button", { name: OPEN_SNIPPET_IN_EXPLORER })).toBeTruthy();
    expect(document.querySelector(".react-flow")).toBeNull();
  });
});

describe("NeighborhoodSnippet", () => {
  // covers: AC-065.4
  it("AC-065.4 hover names a neighbor; a click highlights it and its edge and keeps the start node", async () => {
    const onOpenInExplorer = vi.fn();
    await drawSnippet(NODES["AP-1"], { onOpenInExplorer });
    fireEvent.mouseEnter(flowNode("AP-2"));
    expect(screen.getByRole("tooltip").textContent).toBe("Booking app · Application · Systems");
    fireEvent.mouseLeave(flowNode("AP-2"));
    fireEvent.click(flowNode("AP-2"));
    expect(card("AP-2").getAttribute("data-selected")).toBe("true");
    expect(card("AP-1").getAttribute("data-highlighted")).toBe("true");
    expect(card("TM-1").getAttribute("data-dimmed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: OPEN_SNIPPET_IN_EXPLORER }));
    expect(onOpenInExplorer).toHaveBeenCalledWith("AP-1");
  });

  // covers: AC-065.6
  it("AC-065.6 shows many neighbors through one relation as one group node with a count, which the user can unfold and fold", async () => {
    const teams = Array.from({ length: 7 }, (_, i) => link(`E-${i}`, "OWNED_BY", "out", ref(`TM-${i}`, `Team ${i}`, "Team")));
    await drawSnippet({ node: head("AP-1", "Ticketing portal"), edges: teams });
    expect(drawnIds()).toEqual(["AP-1", "group:AP-1:out:OWNED_BY"]);
    expect(card("group:AP-1:out:OWNED_BY").textContent).toContain("7 linked nodes");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Unfold Outgoing OWNED_BY (7)" }));
    });
    expect(drawnIds()).toHaveLength(8);
    expect(screen.getByRole("button", { name: "Fold Outgoing OWNED_BY (7)" }).getAttribute("aria-expanded")).toBe("true");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Fold Outgoing OWNED_BY (7)" }));
    });
    expect(drawnIds()).toEqual(["AP-1", "group:AP-1:out:OWNED_BY"]);
    await act(async () => {
      fireEvent.click(flowNode("group:AP-1:out:OWNED_BY"));
    });
    expect(drawnIds()).toHaveLength(8);
  });

  // covers: AC-065.9
  it("AC-065.9 shows the ID of a neighbor caid does not name", async () => {
    await drawSnippet({ node: head("AP-1", "Ticketing portal"), edges: [link("E-1", "USES", "out", ref("AP-77", ""))] });
    const title = card("AP-77").querySelector(".cai-node-card-title")!;
    expect(title.textContent).toBe("AP-77");
    expect(title.getAttribute("data-id")).toBe("true");
  });

  // covers: AC-065.10
  it("AC-065.10 draws a target neighbor dashed when the host shows target elements, and hides it otherwise", async () => {
    const body = { node: head("AP-1", "Ticketing portal"), edges: [link("E-1", "USES", "out", ref("AP-3", "Booking app")), link("E-2", "USES", "out", ref("AP-5", "Next portal", "App", { state: "target" }), { state: "target" })] };
    await drawSnippet(body);
    expect(drawnIds()).toEqual(["AP-1", "AP-3"]);
    cleanup();
    await drawSnippet(body, { include: { include_target: true } });
    expect(card("AP-5").getAttribute("data-target")).toBe("true");
  });

  // covers: AC-065.11
  it("AC-065.11 is named by a summary of the start node, its neighbors and relations", async () => {
    await drawSnippet(NODES["AP-1"]);
    expect(screen.getByRole("region", { name: "Neighborhood of Ticketing portal: 2 neighbors through 2 relations." })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Neighborhood of Ticketing portal: 2 neighbors through 2 relations." })).toBeTruthy();
  });

  // covers: AC-065.13
  it("AC-065.13 draws a start node with one neighbor without loading ELK.js", async () => {
    await drawSnippet(NODES["TM-1"]);
    expect(drawnIds()).toEqual(["TM-1", "AP-1"]);
    expect(screen.queryByRole("status")).toBeNull();
    expect(elk.loaded).toBe(false);
  });
});

describe("NodeSnippet", () => {
  // covers: AC-065.12
  it("AC-065.12 shows an error with a retry on a failed read, and the rest of the panel still shows", async () => {
    let fail = true;
    const ok = caid();
    const call: CaidCall = async (method, path, body) => {
      if (fail) throw new CaidError(500, "caid broke.");
      return ok(method, path, body);
    };
    render(
      <aside aria-label="Item">
        <h2>Add Ticketing portal USES Booking app</h2>
        <NodeSnippet nodeId="TM-1" call={call} onOpenInExplorer={() => undefined} />
      </aside>,
    );
    expect(await screen.findByText(SNIPPET_LOAD_FAILED)).toBeTruthy();
    expect(screen.getByText("caid broke.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Add Ticketing portal USES Booking app" })).toBeTruthy();
    fail = false;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Try again/ }));
    });
    expect(await screen.findByRole("region", { name: "Neighborhood of Ferry operations: 1 neighbor through 1 relation." })).toBeTruthy();
  });
});
