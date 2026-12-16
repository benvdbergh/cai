/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { forwardRef, useImperativeHandle, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasHandle, GraphCanvasProps } from "./canvas/GraphCanvas.tsx";
import { EMPTY_GRAPH, type ExplorerGraph } from "./graph.ts";
import { FIXTURE, GATEWAY_ID, LEDGER_ID } from "./fixture.ts";
import { initialExplorerState } from "./state.ts";
import { visibleGraph } from "./visible.ts";

// jsdom has no WebGL: a stand-in canvas lists nodes as buttons and records camera calls.
const canvas = vi.hoisted(() => ({
  props: null as GraphCanvasProps | null,
  calls: [] as string[],
  unavailable: false,
}));

vi.mock("./canvas/GraphCanvas.tsx", () => ({
  GraphCanvas: forwardRef<CanvasHandle, GraphCanvasProps>(function FakeCanvas(props, ref): ReactElement {
    canvas.props = props;
    useImperativeHandle(ref, () => ({
      rotate: (d) => canvas.calls.push(`rotate ${d}`),
      zoom: (d) => canvas.calls.push(`zoom ${d}`),
      pan: (r, u) => canvas.calls.push(`pan ${r} ${u}`),
      fit: () => canvas.calls.push("fit"),
      fitWhenSettled: () => canvas.calls.push("fit settled"),
      setAutoOrbit: (on) => canvas.calls.push(`orbit ${on}`),
    }));
    if (canvas.unavailable) {
      queueMicrotask(() => props.onUnavailable("WebGL is off."));
    }
    return (
      <div data-testid="fake-canvas">
        {props.graph.nodes.map((node) => (
          <button
            key={node.id}
            type="button"
            data-node={node.id}
            onClick={() => props.onSelect(node.id)}
            onMouseEnter={() => props.onHover(node.id, { x: 5, y: 5 })}
            onMouseLeave={() => props.onHover(null, null)}
          >
            {node.title}
          </button>
        ))}
      </div>
    );
  }),
}));

const {
  View,
  LiveView,
  CANVAS_LABEL,
  EMPTY_TITLE,
  GRAPH_TITLE,
  LOADING_LABEL,
  NO_WEBGL_TITLE,
  SAMPLE_GRAPH_LABEL,
  TRUNCATED_LABEL,
} = await import("./View.tsx");

beforeEach(() => {
  canvas.props = null;
  canvas.calls = [];
  canvas.unavailable = false;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function nodeButton(id: string): HTMLElement {
  const found = screen.getByTestId("fake-canvas").querySelector(`[data-node="${id}"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`no node ${id}`);
  return found;
}

describe("Graph explorer", () => {
  // covers: AC-045.12
  it("AC-045.12 shows the whole graph as nodes and edges in the 3D canvas", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    render(<View />);
    expect(screen.getByRole("heading", { name: GRAPH_TITLE })).toBeTruthy();
    // First load applies the default filters (AC-052.4): everything else is drawn.
    const firstLoad = visibleGraph(FIXTURE, initialExplorerState());
    expect(firstLoad.nodes.length).toBeGreaterThan(0);
    expect(canvas.props?.graph.nodes).toHaveLength(firstLoad.nodes.length);
    expect(canvas.props?.graph.edges).toHaveLength(firstLoad.edges.length);
    expect(screen.getByRole("status").textContent).toContain(`${firstLoad.nodes.length} nodes`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // covers: AC-045.13, AC-045.14
  it("AC-045.14 rotates, pans, zooms, fits and orbits from keyboard-reachable buttons without changing node data", () => {
    render(<View />);
    const before = canvas.props?.graph;
    const camera = screen.getByRole("toolbar", { name: "Camera" });
    for (const name of ["Rotate left", "Rotate right", "Pan left", "Pan up", "Zoom in", "Zoom out", "Fit"]) {
      const button = within(camera).getByRole("button", { name });
      expect(button.tagName).toBe("BUTTON");
      fireEvent.click(button);
    }
    const orbit = within(camera).getByRole("button", { name: "Orbit" });
    expect(orbit.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(orbit);
    expect(orbit.getAttribute("aria-pressed")).toBe("true");
    expect(canvas.calls).toEqual(["rotate -1", "rotate 1", "pan -1 0", "pan 0 1", "zoom 1", "zoom -1", "fit", "orbit true"]);
    expect(canvas.props?.graph).toBe(before);
  });

  // covers: AC-045.14
  it("AC-045.14 moves the camera with keys when the canvas has focus", () => {
    render(<View />);
    const stage = screen.getByRole("application", { name: CANVAS_LABEL });
    fireEvent.keyDown(stage, { key: "ArrowLeft" });
    fireEvent.keyDown(stage, { key: "ArrowUp", shiftKey: true });
    fireEvent.keyDown(stage, { key: "+" });
    fireEvent.keyDown(stage, { key: "f" });
    expect(canvas.calls).toEqual(["rotate -1", "pan 0 1", "zoom 1", "fit"]);
  });

  // covers: AC-045.15
  it("AC-045.15 names a hovered node with its ID, title and type", () => {
    render(<View />);
    fireEvent.mouseEnter(nodeButton(LEDGER_ID));
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain(LEDGER_ID);
    expect(tip.textContent).toContain("Ledger Service");
    expect(tip.textContent).toContain("Application");
    fireEvent.mouseLeave(nodeButton(LEDGER_ID));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  // covers: AC-062.6
  it("AC-062.6 says target in the hover text of a target node, and not for a baseline node", () => {
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Target state" }));
    const target = canvas.props?.graph.nodes.find((node) => node.state === "target");
    if (!target) throw new Error("no target node drawn");
    fireEvent.mouseEnter(nodeButton(target.id));
    expect(screen.getByRole("tooltip").textContent).toContain("target");
    fireEvent.mouseLeave(nodeButton(target.id));
    fireEvent.mouseEnter(nodeButton(LEDGER_ID));
    expect(screen.getByRole("tooltip").textContent).not.toContain("target");
  });

  // covers: AC-045.16
  it("AC-045.16 selecting a node emphasizes it and its direct neighbors and dims the rest", () => {
    render(<View />);
    expect(canvas.props?.emphasis).toBeNull();
    fireEvent.click(nodeButton(LEDGER_ID));
    expect(canvas.props?.selectedId).toBe(LEDGER_ID);
    expect(canvas.props?.emphasis?.nodes.has(GATEWAY_ID)).toBe(true);
    expect(canvas.props?.emphasis?.nodes.size).toBeLessThan(FIXTURE.nodes.length);
    expect(screen.getByRole("status").textContent).toContain("Ledger Service");
    fireEvent.keyDown(screen.getByRole("application"), { key: "Escape" });
    expect(canvas.props?.emphasis).toBeNull();
  });

  // covers: AC-055.4
  it("AC-055.4 opens a node named by another view in its local view, selected", () => {
    render(<View initialNodeId={LEDGER_ID} />);
    expect(canvas.props?.selectedId).toBe(LEDGER_ID);
    expect(screen.getByRole("button", { name: "Local" }).getAttribute("aria-pressed")).toBe("true");
    expect(canvas.props?.graph.nodes.length).toBeLessThan(FIXTURE.nodes.length);
    expect(canvas.props?.graph.nodes.some((node) => node.id === LEDGER_ID)).toBe(true);
  });

  // covers: AC-055.1, AC-055.2, AC-055.5
  it("AC-055.1 AC-055.2 AC-055.5 switches to the local view, changes depth, fits, and keeps the selection", () => {
    render(<View />);
    const local = screen.getByRole("button", { name: "Local" }) as HTMLButtonElement;
    expect(local.disabled).toBe(true);
    fireEvent.click(nodeButton(LEDGER_ID));
    expect(local.disabled).toBe(false);
    fireEvent.click(local);
    const atTwo = canvas.props?.graph.nodes.length ?? 0;
    expect(atTwo).toBeLessThan(FIXTURE.nodes.length);
    expect(canvas.calls).toContain("fit settled");
    const depth = screen.getByRole("slider", { name: /Depth/ });
    expect((depth as HTMLInputElement).value).toBe("2");
    fireEvent.change(depth, { target: { value: "1" } });
    expect(canvas.props?.graph.nodes.length).toBeLessThan(atTwo);
    fireEvent.click(screen.getByRole("button", { name: "Whole graph" }));
    // Back to the whole graph under the first-load filters (AC-052.4).
    expect(canvas.props?.graph.nodes).toHaveLength(visibleGraph(FIXTURE, initialExplorerState()).nodes.length);
    expect(canvas.props?.selectedId).toBe(LEDGER_ID);
    expect(screen.queryByRole("slider", { name: /Depth/ })).toBeNull();
  });

  it("selects an edge's from node when another view names the edge (AC-062.8)", () => {
    // covers: AC-062.8
    const edge = FIXTURE.edges[0]!;
    render(<View initialNodeId={edge.id} />);
    expect(canvas.props?.selectedId).toBe(edge.from);
  });

  it("ignores an unknown node named on open", () => {
    render(<View initialNodeId="APP-00000000-0000" />);
    expect(canvas.props?.selectedId).toBeNull();
  });

  // covers: AC-045.18
  it("AC-045.18 shows a loading state before the load finishes", () => {
    render(<View status="loading" />);
    expect(screen.getByText(LOADING_LABEL)).toBeTruthy();
    expect(canvas.props).toBeNull();
  });

  // covers: AC-045.19
  it("AC-045.19 shows an error state with a retry after a failed load", () => {
    const retry = vi.fn();
    render(<View status="error" detail="caid did not answer." onRetry={retry} />);
    expect(screen.getByText("caid did not answer.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("shows an error with a retry when the 3D view cannot start", async () => {
    canvas.unavailable = true;
    render(<View />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText(NO_WEBGL_TITLE)).toBeTruthy();
    canvas.unavailable = false;
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(screen.queryByText(NO_WEBGL_TITLE)).toBeNull();
    expect(screen.getByTestId("fake-canvas")).toBeTruthy();
  });

  // covers: AC-045.20
  it("AC-045.20 shows an empty state for a graph with no nodes", () => {
    render(<View graph={EMPTY_GRAPH} />);
    expect(screen.getByText(EMPTY_TITLE)).toBeTruthy();
    expect(canvas.props).toBeNull();
  });

  // covers: AC-045.21
  it("AC-045.21 says when the graph is sample data, and not otherwise", () => {
    render(<View />);
    expect(screen.getByText(SAMPLE_GRAPH_LABEL)).toBeTruthy();
    cleanup();
    const live: ExplorerGraph = { ...FIXTURE };
    render(<View graph={live} />);
    expect(screen.queryByText(SAMPLE_GRAPH_LABEL)).toBeNull();
  });

  describe("live graph (FEAT-051)", () => {
    const MODEL = { domains: [{ id: "systems", title: "Systems" }], types: [{ name: "App", label: "Application" }], relations: [] };
    const row = (id: string) => ({ element: "node", id, kind: "entity", layer: "core", type: "App", type_label: null, domain: "systems", state: "baseline", title: `Live ${id}`, confidence: 1, status: "active", path: null });

    it("AC-051.1 shows the live graph from caid and no sample data label", async () => {
      const call = vi.fn(async (_method: string, path: string) => (path === "/model" ? MODEL : { rows: [row("APP-1"), row("APP-2")] }));
      render(<LiveView connection="live" call={call} />);
      expect(await screen.findByText("Live APP-1")).toBeTruthy();
      expect(screen.queryByText(SAMPLE_GRAPH_LABEL)).toBeNull();
      expect(screen.queryByText(TRUNCATED_LABEL)).toBeNull();
      expect(call).toHaveBeenCalledWith("POST", "/graph/query", expect.objectContaining({ name: "explorer-graph" }));
    });

    it("AC-051.5 shows that the graph is cut when caid says so", async () => {
      const call = vi.fn(async (_method: string, path: string) => (path === "/model" ? MODEL : { rows: [row("APP-1")], truncated: true }));
      render(<LiveView connection="live" call={call} />);
      expect(await screen.findByText(TRUNCATED_LABEL)).toBeTruthy();
    });

    it("shows the sample graph, labeled, when caid is offline", () => {
      render(<LiveView connection="offline" />);
      expect(screen.getByText(SAMPLE_GRAPH_LABEL)).toBeTruthy();
    });

    it("shows an error with retry when the read fails", async () => {
      const call = vi.fn(async () => {
        throw new Error("caid answered 500.");
      });
      render(<LiveView connection="live" call={call} />);
      expect(await screen.findByRole("button", { name: /retry|try again/i })).toBeTruthy();
    });
  });
});
