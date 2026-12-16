import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fixedLayout } from "../layout/fixed.ts";
import type { LayoutResult, LayoutService } from "../layout/service.ts";
import type { EdgeView, NodeView } from "../model.ts";
import { edgeLabel, GraphCanvas, LAYOUT_FAILED, lineText, parentsFirst } from "./GraphCanvas.tsx";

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
afterEach(cleanup);
afterAll(() => {
  vi.unstubAllGlobals();
});

const node = (id: string, title: string, extra: Partial<NodeView> = {}): NodeView => ({
  id,
  title,
  named: true,
  typeLabel: "Application",
  domain: "systems",
  domainTitle: "Systems",
  kind: "entity",
  layer: "core",
  state: "baseline",
  status: "active",
  confidence: 1,
  ...extra,
});
const edge = (id: string, from: string, to: string, extra: Partial<EdgeView> = {}): EdgeView => ({
  id,
  relation: "DEPENDS_ON",
  term: "serving",
  from,
  to,
  layer: "core",
  state: "baseline",
  status: "active",
  confidence: 1,
  ...extra,
});

const NODES = [node("a", "Alpha"), node("b", "Beta"), node("c", "Gamma"), node("d", "Delta")];
const EDGES = [edge("a-b", "a", "b"), edge("b-c", "b", "c", { status: "proposed" }), edge("c-d", "c", "d", { confidence: 0.2 })];

/** Fixed positions straight away, so a test sees the laid-out drawing. */
const instant: LayoutService = {
  layout: async (request): Promise<LayoutResult> => ({ nodes: fixedLayout("row", request.nodes), ran: "fixed", failed: false }),
};

async function draw(props: Partial<Parameters<typeof GraphCanvas>[0]> = {}) {
  await act(async () => {
    render(
      <div style={{ width: 800, height: 600 }}>
        <GraphCanvas nodes={NODES} edges={EDGES} label="Test drawing" layoutService={instant} {...props} />
      </div>,
    );
  });
}

function flowNode(id: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  if (!found) throw new Error(`no node ${id}`);
  return found;
}

function card(id: string): HTMLElement {
  return flowNode(id).querySelector(".cai-node-card") as HTMLElement;
}

describe("GraphCanvas", () => {
  it("draws a card for each node, named for screen readers", async () => {
    await draw();
    expect([...document.querySelectorAll(".react-flow__node")].map((el) => el.getAttribute("data-id"))).toEqual(["a", "b", "c", "d"]);
    expect(flowNode("a").getAttribute("aria-label")).toBe("Alpha, Application, Systems");
    expect(screen.getByRole("group", { name: "Test drawing" })).toBeTruthy();
  });

  // covers: AC-062.12
  it("AC-062.12 names a hovered node with its title, type label and domain", async () => {
    await draw();
    fireEvent.mouseEnter(flowNode("b"));
    expect(screen.getByRole("tooltip").textContent).toBe("Beta · Application · Systems");
    fireEvent.mouseLeave(flowNode("b"));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  // covers: AC-062.13
  it("AC-062.13 a click highlights the node and its neighbors, dims the rest; background and Escape clear", async () => {
    await draw();

    fireEvent.click(flowNode("b"));

    expect(card("b").getAttribute("data-selected")).toBe("true");
    expect(["a", "c"].map((id) => card(id).getAttribute("data-highlighted"))).toEqual(["true", "true"]);
    expect(card("d").getAttribute("data-dimmed")).toBe("true");

    fireEvent.click(document.querySelector(".react-flow__pane")!);
    expect(card("b").getAttribute("data-selected")).toBeNull();
    expect(card("d").getAttribute("data-dimmed")).toBeNull();

    fireEvent.click(flowNode("b"));
    fireEvent.keyDown(flowNode("b"), { key: "Escape" });
    expect(card("b").getAttribute("data-selected")).toBeNull();
  });

  // covers: AC-062.14
  it("AC-062.14 Enter on a focused node selects it as a click does", async () => {
    const onSelect = vi.fn();
    await draw({ onSelect });
    flowNode("c").focus();
    expect(flowNode("c").tabIndex).toBe(0);
    fireEvent.keyDown(flowNode("c"), { key: "Enter" });
    expect(onSelect).toHaveBeenLastCalledWith("c");
    expect(card("c").getAttribute("data-selected")).toBe("true");
  });

  // covers: AC-062.15
  it("AC-062.15 lets no node move on a read-only canvas", async () => {
    await draw();
    for (const id of ["a", "b", "c", "d"]) expect(flowNode(id).classList.contains("draggable")).toBe(false);
    cleanup();
    await draw({ draggable: true });
    expect(flowNode("a").classList.contains("draggable")).toBe(true);
  });

  // covers: AC-062.17
  it("AC-062.17 still answers pointer and keyboard input while a layout runs", async () => {
    const pending: LayoutService = { layout: () => new Promise(() => undefined) };
    await draw({ layoutService: pending });
    expect(screen.getByRole("status").textContent).toContain("Laying out");
    fireEvent.click(flowNode("a"));
    expect(card("a").getAttribute("data-selected")).toBe("true");
    fireEvent.keyDown(flowNode("a"), { key: "Escape" });
    expect(card("a").getAttribute("data-selected")).toBeNull();
  });

  // covers: AC-062.19
  it("AC-062.19 shows the nodes in a grid and says that the layout failed", async () => {
    const failing: LayoutService = {
      layout: async (request) => ({ nodes: fixedLayout("grid", request.nodes), ran: "grid", failed: true }),
    };
    await draw({ layoutService: failing });
    expect(screen.getByRole("status").textContent).toBe(LAYOUT_FAILED);
    expect(document.querySelectorAll(".react-flow__node")).toHaveLength(4);
  });

  // covers: AC-062.8
  it("AC-062.8 writes an edge's change tone on its line as well as its color", () => {
    expect(lineText(edge("x", "a", "b", { change: "removed", note: "retires" }), true)).toBe("DEPENDS_ON · retires · removed");
    expect(lineText(edge("x", "a", "b", { change: "added" }), false)).toBe("added");
    expect(lineText(edge("x", "a", "b"), false)).toBeNull();
  });

  it("shows a legend of what it draws", async () => {
    await draw();
    expect(screen.getByRole("list", { name: "Shapes and lines" }).textContent).toContain("Dashed line: proposed or target edge");
  });

  it("follows a host's highlight over the selection", async () => {
    await draw({ highlight: { nodes: new Set(["d"]), edges: new Set() } });
    expect(card("a").getAttribute("data-dimmed")).toBe("true");
    expect(card("d").getAttribute("data-dimmed")).toBeNull();
  });
});

describe("GraphCanvas editing props (FEAT-067)", () => {
  const at = (id: string): string => flowNode(id).style.transform;

  it("draws a host position over the layout and leaves the other nodes where the layout put them", async () => {
    await draw();
    const laidOut = at("b");
    cleanup();
    await draw({ positions: new Map([["a", { x: 300, y: 140 }]]) });
    expect(at("a")).toBe("translate(300px, 140px)");
    expect(at("b")).toBe(laidOut);
  });

  it("asks for one partition per column and lays out without the edges", async () => {
    const layout = vi.fn(instant.layout);
    await draw({ layoutService: { layout }, columns: new Map([["a", 0], ["b", 1], ["c", 0], ["d", 1]]) });
    const request = layout.mock.calls[0]![0];
    expect(request.nodes.map((n) => n.partition)).toEqual([0, 1, 0, 1]);
    expect(request.edges).toEqual([]);
  });

  it("lays the drawing out once while only titles change", async () => {
    const layout = vi.fn(instant.layout);
    const service: LayoutService = { layout };
    const canvas = (nodes: NodeView[]) => <GraphCanvas nodes={nodes} edges={EDGES} label="Test drawing" layoutService={service} />;
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(canvas(NODES));
    });
    await act(async () => {
      view.rerender(canvas(NODES.map((n) => ({ ...n, title: `${n.title}!` }))));
    });
    expect(layout).toHaveBeenCalledTimes(1);
  });

  it("moves the selected node by an arrow key on a draggable canvas and reports the move", async () => {
    const onMove = vi.fn();
    await draw({ draggable: true, onMove, positions: new Map([["a", { x: 100, y: 50 }]]) });
    fireEvent.click(flowNode("a"));
    fireEvent.keyDown(flowNode("a"), { key: "ArrowRight" });
    fireEvent.keyDown(flowNode("a"), { key: "ArrowUp", shiftKey: true });
    expect(onMove).toHaveBeenNthCalledWith(1, "a", { x: 108, y: 50 });
    expect(onMove).toHaveBeenNthCalledWith(2, "a", { x: 100, y: 10 });
  });

  it("moves nothing by an arrow key on a read-only canvas", async () => {
    const onMove = vi.fn();
    await draw({ onMove });
    fireEvent.click(flowNode("a"));
    const before = at("a");
    fireEvent.keyDown(flowNode("a"), { key: "ArrowRight" });
    expect(onMove).not.toHaveBeenCalled();
    expect(at("a")).toBe(before);
  });

  it("offers connect handles only when the host takes connections", async () => {
    await draw();
    expect(document.querySelectorAll(".react-flow__handle.connectable")).toHaveLength(0);
    cleanup();
    await draw({ onConnect: vi.fn() });
    expect(document.querySelectorAll(".react-flow__handle.connectable").length).toBe(NODES.length * 2);
    expect(screen.getByRole("group", { name: "Test drawing" }).getAttribute("data-connectable")).toBe("true");
  });
});

describe("parentsFirst", () => {
  it("writes an edge's note on its line, with or without the relation name", () => {
    expect(edgeLabel(edge("x", "a", "b", { note: "0.45 → 0.58" }), true)).toBe("DEPENDS_ON · 0.45 → 0.58");
    expect(edgeLabel(edge("x", "a", "b", { note: "retires" }), false)).toBe("retires");
    expect(edgeLabel(edge("x", "a", "b"), true)).toBe("DEPENDS_ON");
    expect(edgeLabel(edge("x", "a", "b"), false)).toBeNull();
  });

  it("puts parents before children and drops a parent that is not drawn", () => {
    const parents = new Map([
      ["child", "group"],
      ["orphan", "missing"],
    ]);
    const ordered = parentsFirst([node("child", "C"), node("orphan", "O"), node("group", "G")], parents);
    expect(ordered.map((entry) => [entry.node.id, entry.parentId ?? null])).toEqual([
      ["orphan", null],
      ["group", null],
      ["child", "group"],
    ]);
  });
});
