import { CaidUnreachableError, type CaidCall } from "../../caid/browser.ts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { LayoutRequest, LayoutResult, LayoutService } from "../../graph/index.ts";
import { loadViewpointBundle } from "./api.ts";
import { SAMPLE_LABEL } from "../../ui/kit/index.tsx";
import { HANDOFF_EVENT, type ViewpointBundle } from "./types.ts";
import { View } from "./View.tsx";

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
  vi.unstubAllGlobals();
  vi.stubGlobal("ResizeObserver", NoResizeObserver);
  vi.stubGlobal("DOMMatrixReadOnly", IdentityMatrix);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** A stand-in for ELK.js: one column per partition, one row per node in it. */
const requests: LayoutRequest[] = [];
const columnsLayout: LayoutService = {
  layout: async (request): Promise<LayoutResult> => {
    requests.push(request);
    const rows = new Map<number, number>();
    const nodes = request.nodes.map((node) => {
      const column = node.partition ?? 0;
      const row = rows.get(column) ?? 0;
      rows.set(column, row + 1);
      return { id: node.id, position: { x: 16 + column * 300, y: 32 + row * 100 }, width: node.width, height: node.height };
    });
    return { nodes, ran: "fixed", failed: false };
  },
};

const settle = () => act(async () => undefined);

async function showList(): Promise<void> {
  render(<View connection="offline" layoutService={columnsLayout} />);
  await screen.findByRole("heading", { name: "Capability heatmap" });
}

async function openDiagram(): Promise<void> {
  await showList();
  fireEvent.click(screen.getByRole("button", { name: "Payments dependency graph" }));
  await settle();
}

async function showLayout(layout: string): Promise<void> {
  await showList();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.click(screen.getByRole("button", { name: `Layout ${layout}` }));
  await settle();
}

function flowNode(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
}

function card(id: string): HTMLElement {
  const found = flowNode(id)?.querySelector<HTMLElement>(".cai-node-card");
  if (!found) throw new Error(`no card ${id}`);
  return found;
}

const at = (id: string): string => flowNode(id)?.style.transform ?? "";
const detailPanel = (): HTMLElement | null => document.querySelector<HTMLElement>('[aria-label="Node details"]');

async function moveDown(id: string): Promise<void> {
  fireEvent.click(flowNode(id)!);
  fireEvent.keyDown(flowNode(id)!, { key: "ArrowDown" });
  await settle();
}

describe("Viewpoints view", () => {
  it("lists user and agent viewpoints and hides a default dashboard", async () => {
    // covers: AC-037.1
    await showList();
    expect(screen.getByRole("button", { name: "Capability heatmap" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Applications without a capability\s?agent$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Payments dependency graph" })).toBeTruthy();
    expect(screen.queryByText("Portfolio dashboard")).toBeNull();
  });

  it("selects the viewpoint another view asks for and falls back when it is not listed", async () => {
    render(<View connection="offline" initialId="payments-dependency-graph" layoutService={columnsLayout} />);
    expect(await screen.findByRole("heading", { name: "Payments dependency graph" })).toBeTruthy();
    cleanup();
    render(<View connection="offline" initialId="not-a-viewpoint" layoutService={columnsLayout} />);
    expect(await screen.findByRole("heading", { name: "Capability heatmap" })).toBeTruthy();
  });

  it("opens a draft in the edit panel", async () => {
    // covers: AC-037.2
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Create new viewpoint" }));
    expect(screen.getByRole("heading", { name: "New viewpoint" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Query" })).toBeTruthy();
    expect(screen.getByRole("article").getAttribute("data-draft")).toBe("true");
  });

  it("updates the heading before save", async () => {
    // covers: AC-037.3
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    expect(screen.getByRole("heading", { name: "Thin support" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
  });

  it("shows the YAML diff on save", async () => {
    // covers: AC-037.4
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("region", { name: "Diff" }).textContent).toContain("title:");
  });

  it("keeps the stored title until confirm", async () => {
    // covers: AC-037.5
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Stored title: Capability heatmap")).toBeTruthy();
  });

  it("keeps the file id after confirm", async () => {
    // covers: AC-037.6
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    expect(screen.getByText("model/viewpoints/capability-heatmap.yaml")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Thin support" })).toBeTruthy();
  });

  it("reverts to the confirmed fields", async () => {
    // covers: AC-037.7
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Temp title" } });
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(screen.getByRole("heading", { name: "Capability heatmap" })).toBeTruthy();
    expect(screen.getByLabelText("Title")).toHaveProperty("value", "Capability heatmap");
  });

  it("shows the viewpoint file text", async () => {
    // covers: AC-037.8
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Open as YAML" }));
    expect(screen.getByRole("region", { name: "YAML" }).textContent).toContain("id: capability-heatmap");
  });

  it("names the five viewpoint tools in the hand-off", async () => {
    // covers: AC-037.9
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Ask an agent"), { target: { value: "Which teams own no capability?" } });
    fireEvent.click(screen.getByRole("button", { name: "Draft viewpoint" }));
    const status = screen.getByRole("status").textContent ?? "";
    for (const tool of ["list_viewpoints", "get_viewpoint", "save_viewpoint", "delete_viewpoint", "run_viewpoint"]) {
      expect(status).toContain(tool);
    }
  });

  it("calls no model for the hand-off", async () => {
    // covers: AC-037.10
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Ask an agent"), { target: { value: "Which teams own no capability?" } });
    fireEvent.click(screen.getByRole("button", { name: "Draft viewpoint" }));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows the dry-run diff before the pipeline hand-off", async () => {
    // covers: AC-037.11
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Run question pipeline" }));
    const diff = screen.getByRole("region", { name: "Diff" }).textContent ?? "";
    expect(diff).toContain("ingest-for-question");
    expect(diff).toContain("dry-run: true");
    expect(screen.queryByText(/sent to the IDE agent/i)).toBeNull();
  });

  it("shows each selected layout region", async () => {
    // covers: AC-037.12, AC-067.16
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    for (const layout of ["tree", "list", "graph", "matrix", "heatmap"]) {
      fireEvent.click(screen.getByRole("button", { name: `Layout ${layout}` }));
      const label = layout.charAt(0).toUpperCase() + layout.slice(1);
      expect(screen.getByRole("region", { name: label })).toBeTruthy();
    }
    await settle();
  });

  it("shows type, name, and domain label on a diagram element", async () => {
    // covers: AC-037.13, AC-067.10
    await openDiagram();
    const text = card("AP-0017").textContent ?? "";
    expect(text).toContain("Payments Gateway");
    expect(text).toContain("Application · Systems and applications");
    expect(flowNode("AP-0017")!.getAttribute("aria-label")).toBe("Payments Gateway, Application, Systems and applications");
  });

  it("sets no domain color on a diagram element", async () => {
    // covers: AC-037.14, AC-067.10
    await openDiagram();
    for (const element of [card("AP-0017"), flowNode("AP-0017")!]) {
      const style = (element.getAttribute("style") ?? "").toLowerCase();
      expect(style).not.toContain("background");
      expect(style).not.toContain("color");
      expect(style).not.toMatch(/#[0-9a-f]{3,8}/);
    }
  });

  it("draws a target element with a dashed outline", async () => {
    // covers: AC-037.15, AC-067.9
    await openDiagram();
    expect(card("AP-0090").getAttribute("data-target")).toBe("true");
    expect(card("AP-0017").getAttribute("data-target")).toBeNull();
  });

  it("offers a catalog relation and its term", async () => {
    // covers: AC-037.16, AC-067.6
    await openDiagram();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.click(flowNode("AP-0017")!);
    fireEvent.click(flowNode("AP-0021")!);
    expect(screen.getByRole("button", { name: "DEPENDS_ON (serving)" })).toBeTruthy();
  });

  it("offers Propose model change when no relation fits", async () => {
    // covers: AC-037.17, AC-067.6
    await openDiagram();
    fireEvent.click(screen.getByRole("button", { name: "Add Platform" }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.click(flowNode("AP-0017")!);
    fireEvent.click(flowNode("NEW-01")!);
    expect(screen.getByRole("button", { name: "Propose model change" })).toBeTruthy();
  });

  it("AC-067.6 lets the user drag a connection from one diagram card to another", async () => {
    await openDiagram();
    expect(screen.getByRole("group", { name: "Diagram drawing" }).getAttribute("data-connectable")).toBe("true");
    expect(flowNode("AP-0017")!.querySelectorAll(".react-flow__handle.connectable")).toHaveLength(2);
  });

  it("keeps the pending diff open on apply", async () => {
    // covers: AC-037.18, AC-067.8
    await openDiagram();
    fireEvent.click(screen.getByRole("button", { name: "Add Platform" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply to model" }));
    const diff = screen.getByRole("region", { name: "Diff" }).textContent ?? "";
    expect(diff).toContain("+ Platform");
    expect(screen.getByRole("button", { name: "Confirm write" })).toBeTruthy();
    expect(screen.queryByText(/caid was not called/)).toBeNull();
  });

  it("lists only the moved position in the diagram diff", async () => {
    // covers: AC-037.19, AC-067.4, AC-067.14
    await openDiagram();
    const before = at("AP-0017");
    await moveDown("AP-0017");
    expect(at("AP-0017")).not.toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Save diagram" }));
    const diff = screen.getByRole("region", { name: "Diff" }).textContent ?? "";
    expect(diff).toContain("+ diagram:");
    expect(diff).toContain("AP-0017");
    expect(diff).not.toContain("AP-0021");
  });

  it("clears moved positions on auto layout", async () => {
    // covers: AC-037.20, AC-067.5
    await openDiagram();
    const before = at("AP-0017");
    await moveDown("AP-0017");
    requests.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "Auto layout" }));
    await settle();
    expect(requests).toHaveLength(1);
    expect(at("AP-0017")).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Save diagram" }));
    expect(screen.getByRole("region", { name: "Diff" }).textContent).toContain("No position changes.");
  });

  it("AC-067.3 asks for one column per domain, in the model's domain order", async () => {
    const load = async (): Promise<ViewpointBundle> => {
      const bundle = await loadViewpointBundle();
      const vp = bundle.viewpoints.find((item) => item.id === "payments-dependency-graph")!;
      Object.assign(vp, { domains: ["systems", "portfolio"], types: ["Application", "Capability"], where: "" });
      return bundle;
    };
    requests.length = 0;
    render(<View load={load} initialId="payments-dependency-graph" layoutService={columnsLayout} />);
    await screen.findByRole("heading", { name: "Payments dependency graph" });
    await settle();
    const request = requests.find((item) => item.nodes.some((node) => node.partition !== undefined))!;
    const columnOf = (id: string) => request.nodes.find((node) => node.id === id)?.partition;
    expect(request.kind).toBe("layered");
    expect(columnOf("CA-0014")).toBe(columnOf("CA-0031"));
    expect(columnOf("AP-0017")).toBe(columnOf("AP-0021"));
    expect(columnOf("CA-0014")!).toBeLessThan(columnOf("AP-0017")!);
    expect(at("CA-0014").startsWith("translate(" + String(16 + columnOf("CA-0014")! * 300))).toBe(true);
  });

  it("AC-067.7 gives a staged add, rename and retire their change tone until applied", async () => {
    await openDiagram();
    fireEvent.click(screen.getByRole("button", { name: "Add Platform" }));
    await settle();
    expect(card("NEW-01").getAttribute("data-change")).toBe("added");
    expect(card("NEW-01").textContent).toContain("added");

    fireEvent.click(flowNode("AP-0044")!);
    fireEvent.change(screen.getByLabelText("Element name"), { target: { value: "Fraud Engine" } });
    expect(card("AP-0044").getAttribute("data-change")).toBe("changed");

    fireEvent.click(flowNode("AP-0021")!);
    fireEvent.click(screen.getByRole("button", { name: "Retire element" }));
    expect(card("AP-0021").getAttribute("data-change")).toBe("removed");
    fireEvent.click(flowNode("AP-0021")!);
    expect(screen.queryByRole("button", { name: "Retire element" })).toBeNull();
    expect(screen.getByText("Retire is staged. Apply to model retires this element.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Apply to model" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    await settle();
    expect(card("NEW-01").getAttribute("data-change")).toBeNull();
    expect(card("AP-0044").getAttribute("data-change")).toBeNull();
    expect(card("AP-0044").textContent).toContain("Fraud Engine");
    expect(flowNode("AP-0021")).toBeNull();
  });

  it("AC-067.12 highlights a clicked element and shows it in the shared detail panel", async () => {
    await openDiagram();
    fireEvent.click(flowNode("AP-0017")!);
    expect(card("AP-0017").getAttribute("data-selected")).toBe("true");
    expect(card("AP-0021").getAttribute("data-highlighted")).toBe("true");
    expect(card("AP-0096").getAttribute("data-dimmed")).toBe("true");
    const panel = detailPanel()!;
    expect(panel.textContent).toContain("Payments Gateway");
    expect(screen.getByRole("button", { name: "Open in Graph explorer" })).toBeTruthy();
  });

  it("AC-067.12 shows a staged element's staged values in the detail panel", async () => {
    await openDiagram();
    fireEvent.click(screen.getByRole("button", { name: "Add Platform" }));
    await settle();
    const panel = detailPanel()!;
    expect(panel.textContent).toContain("New Platform");
    expect(panel.textContent).toContain("Platform");
    expect(screen.queryByRole("button", { name: "Open in Graph explorer" })).toBeNull();
  });

  it("AC-067.12 shows a selected tree element in the shared detail panel", async () => {
    await showLayout("tree");
    fireEvent.click(flowNode("CA-0014")!);
    expect(card("CA-0014").getAttribute("data-selected")).toBe("true");
    expect(detailPanel()!.textContent).toContain("Refund handling");
  });

  it("AC-067.13 moves and stages nothing in the tree and graph layouts", async () => {
    for (const layout of ["tree", "graph"]) {
      await showLayout(layout);
      const id = layout === "tree" ? "CA-0014" : "AP-0017";
      expect(document.querySelectorAll(".react-flow__node.draggable")).toHaveLength(0);
      const before = at(id);
      await moveDown(id);
      expect(at(id)).toBe(before);
      expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
      cleanup();
    }
  });

  it("AC-067.1 lays the tree out with ELK.js mrtree, parents above children", async () => {
    requests.length = 0;
    await showLayout("tree");
    const request = requests.find((item) => item.kind === "mrtree")!;
    expect(request.direction).toBe("DOWN");
    expect(request.edges).toContainEqual(expect.objectContaining({ source: "PR-0002", target: "CA-0014" }));
    expect(flowNode("PR-0002")).toBeTruthy();
  });

  it("AC-067.2 draws the whole graph scope", async () => {
    requests.length = 0;
    await showLayout("graph");
    const request = requests.find((item) => item.kind === "layered")!;
    const drawn = [...document.querySelectorAll(".react-flow__node")].map((node) => node.getAttribute("data-id"));
    expect(drawn.sort()).toEqual(request.nodes.map((node) => node.id).sort());
    expect(drawn).toEqual(expect.arrayContaining(["CA-0014", "AP-0017", "AP-0021"]));
  });

  it("AC-067.15 draws positions the earlier editor saved where they were", async () => {
    const load = async (): Promise<ViewpointBundle> => {
      const bundle = await loadViewpointBundle();
      bundle.viewpoints.find((item) => item.id === "payments-dependency-graph")!.positions = { "AP-0017": [40, 300], "AP-0021": [400, 120] };
      return bundle;
    };
    render(<View load={load} initialId="payments-dependency-graph" layoutService={columnsLayout} />);
    await screen.findByRole("heading", { name: "Payments dependency graph" });
    await settle();
    expect(at("AP-0017")).toBe("translate(40px, 300px)");
    expect(at("AP-0021")).toBe("translate(400px, 120px)");
  });

  it("shows the fixture viewpoint when caid is down", async () => {
    // covers: AC-037.21, AC-067.17
    const down: CaidCall = () => Promise.reject(new CaidUnreachableError("caid is down"));
    render(<View connection="probe" call={down} layoutService={columnsLayout} />);
    expect(await screen.findByRole("heading", { name: "Capability heatmap" })).toBeTruthy();
    expect(screen.getByText(`${SAMPLE_LABEL} caid is not connected, so edits stay on this sample list.`)).toBeTruthy();
  });

  it("keeps dry-run true in the question pipeline hand-off", async () => {
    // covers: AC-037.11
    const seen: unknown[] = [];
    const listen = (event: Event): void => {
      seen.push((event as CustomEvent).detail);
    };
    window.addEventListener(HANDOFF_EVENT, listen);
    try {
      await showList();
      fireEvent.click(screen.getByRole("button", { name: "Run question pipeline" }));
      fireEvent.click(screen.getByRole("button", { name: "Send to IDE agent" }));
    } finally {
      window.removeEventListener(HANDOFF_EVENT, listen);
    }
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ kind: "question-pipeline", automation: "ingest-for-question", "dry-run": true });
  });

  it("scores a property measure from the property value", async () => {
    // covers: AC-067.16
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Layout list" }));
    fireEvent.change(screen.getByLabelText("Measure"), { target: { value: "maturity" } });
    expect(screen.getByText("Refund handling").parentElement?.lastElementChild?.textContent).toBe("4");
    expect(screen.getByText("Onboarding").parentElement?.lastElementChild?.textContent).toBe("2");
  });

  it("says that a sample save writes no file", async () => {
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Thin support" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    expect(screen.getByRole("status").textContent).toBe("Saved on the sample list. caid is not connected.");
  });

  it("calls no viewpoint route when offline", async () => {
    // covers: AC-037.22, AC-067.17
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await openDiagram();
    fireEvent.click(flowNode("AP-0017")!);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("loads live viewpoints, saves with PUT and deletes with DELETE", async () => {
    // covers: AC-037.4, AC-037.27
    const calls: { method: string; path: string; body?: unknown }[] = [];
    const call: CaidCall = async (method, path, body) => {
      calls.push({ method, path, body });
      if (method === "GET" && path === "/model") {
        return {
          domains: [{ id: "systems", title: "Systems", hierarchy_relation: "" }],
          types: [{ name: "App", domain: "systems", label: "Application" }],
          relations: [{ type: "RUNS_ON", from: ["App"], to: ["App"], vocabulary: "serving" }],
        };
      }
      if (method === "GET" && path === "/viewpoints") {
        return { viewpoints: [{ id: "apps", title: "Apps", question: "Which apps exist?", origin: "user", scope: { domains: ["systems"], types: ["App"], relations: ["RUNS_ON"], depth: 1 }, layout: "list", group_by: "none", measure: "count(RUNS_ON)" }] };
      }
      if (method === "POST" && path === "/viewpoints/apps/run") {
        return { nodes: [{ id: "APP-00000001-0001", title: "Booking", type: "App", type_label: "Application", domain: "systems", state: "baseline", layer: "core", status: "active", props: {}, in_scope: true }], edges: [] };
      }
      if (method === "PUT" && path === "/viewpoints/apps") return { viewpoint: {}, created: false };
      if (method === "DELETE" && path === "/viewpoints/apps") return { id: "apps", deleted: true };
      throw new Error(`unexpected ${method} ${path}`);
    };
    render(<View connection="live" call={call} layoutService={columnsLayout} />);
    expect(await screen.findByRole("heading", { name: "Apps" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "All apps" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    expect(await screen.findByText("Saved model/viewpoints/apps.yaml.")).toBeTruthy();
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.body).toMatchObject({ viewpoint: { title: "All apps", scope: { domains: ["systems"], types: ["App"] } } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm write" }));
    // The only viewpoint is gone, so the list is empty.
    expect(await screen.findByRole("heading", { name: "No viewpoints yet" })).toBeTruthy();
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/viewpoints/apps")).toBe(true);
  });

  it("AC-067.12 reads a live element's details from caid", async () => {
    const calls: string[] = [];
    const call: CaidCall = async (method, path) => {
      calls.push(`${method} ${path}`);
      if (method === "GET" && path === "/model") {
        return { domains: [{ id: "systems", title: "Systems", hierarchy_relation: "" }], types: [{ name: "App", domain: "systems", label: "Application" }], relations: [] };
      }
      if (method === "GET" && path === "/viewpoints") {
        return { viewpoints: [{ id: "apps", title: "Apps", origin: "user", scope: { domains: ["systems"], types: ["Application"], relations: ["RUNS_ON"], depth: 1 }, layout: "graph", group_by: "none", measure: "count(RUNS_ON)" }] };
      }
      if (method === "POST" && path === "/viewpoints/apps/run") {
        return { nodes: [{ id: "APP-1", title: "Booking", type: "App", type_label: "Application", domain: "systems", state: "baseline", layer: "core", status: "active", props: {} }], edges: [] };
      }
      if (method === "GET" && path.startsWith("/node/APP-1")) {
        return { node: { id: "APP-1", title: "Booking", type: "App", domain: "systems", state: "baseline", layer: "core" }, edges: [] };
      }
      throw new Error(`unexpected ${method} ${path}`);
    };
    render(<View connection="live" call={call} layoutService={columnsLayout} />);
    await screen.findByRole("heading", { name: "Apps" });
    await settle();
    fireEvent.click(flowNode("APP-1")!);
    await settle();
    expect(calls.some((entry) => entry.startsWith("GET /node/APP-1"))).toBe(true);
    expect(detailPanel()!.textContent).toContain("Booking");
  });

  it("shows LoadingState while the load is pending", () => {
    // covers: AC-037.23
    render(<View load={() => new Promise(() => undefined)} />);
    expect(screen.getByText("Loading viewpoints")).toBeTruthy();
  });

  it("shows ErrorState when the load fails", async () => {
    // covers: AC-037.24
    render(<View load={() => Promise.reject(new Error("offline"))} />);
    expect(await screen.findByRole("heading", { name: "Viewpoints did not load" })).toBeTruthy();
    expect(screen.getByText("offline")).toBeTruthy();
  });

  it("shows EmptyState when no user or agent viewpoint remains", async () => {
    // covers: AC-037.25
    render(
      <View
        load={async () => {
          const bundle = await loadViewpointBundle();
          return { ...bundle, viewpoints: bundle.viewpoints.filter((vp) => vp.origin === "default") };
        }}
      />,
    );
    expect(await screen.findByRole("heading", { name: "No viewpoints yet" })).toBeTruthy();
    expect(screen.queryByText("Portfolio dashboard")).toBeNull();
  });

  it("adds a user draft copy", async () => {
    // covers: AC-037.26
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(screen.getByRole("heading", { name: "Capability heatmap (copy)" })).toBeTruthy();
    expect(screen.getByRole("article").getAttribute("data-origin")).toBe("user");
    expect(screen.getByRole("article").getAttribute("data-draft")).toBe("true");
  });

  it("shows the removal diff before the row leaves", async () => {
    // covers: AC-037.27
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("region", { name: "Diff" }).textContent).toContain("model/viewpoints/capability-heatmap.yaml");
    expect(screen.getByRole("button", { name: "Capability heatmap" })).toBeTruthy();
  });

  it("shows a validation error for an empty title", async () => {
    // covers: AC-037.28
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toContain("Title is required.");
  });

  it("opens no diff when save is refused", async () => {
    // covers: AC-037.29
    await showList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
  });

  it("lists a position that names a missing node", async () => {
    // covers: AC-037.30, AC-067.11
    await openDiagram();
    expect(screen.getByText("Position for AP-4040 names a missing node.")).toBeTruthy();
  });

  it("draws no box for a missing node", async () => {
    // covers: AC-037.31, AC-067.11
    await openDiagram();
    expect(flowNode("AP-0017")).toBeTruthy();
    expect(document.querySelector('[data-id="AP-4040"]')).toBeNull();
  });

  it("opens directly in create mode when initialId is __new__", async () => {
    render(<View connection="offline" initialId="__new__" layoutService={columnsLayout} />);
    expect(await screen.findByRole("region", { name: "Query" })).toBeTruthy();
    expect(screen.getByRole("article", { name: "New viewpoint" }).getAttribute("data-draft")).toBe("true");
  });
});
