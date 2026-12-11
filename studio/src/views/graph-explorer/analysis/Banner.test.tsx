/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { forwardRef, useImperativeHandle, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasHandle, GraphCanvasProps } from "../canvas/GraphCanvas.tsx";
import { FIXTURE, GATEWAY_ID, LEDGER_ID } from "../fixture.ts";
import { explorerReducer, initialExplorerState } from "../state.ts";
import { visibleGraph } from "../visible.ts";
import type { ExplorerGraph } from "../graph.ts";

const canvas = vi.hoisted(() => ({ props: null as GraphCanvasProps | null }));

vi.mock("../canvas/GraphCanvas.tsx", () => ({
  GraphCanvas: forwardRef<CanvasHandle, GraphCanvasProps>(function FakeCanvas(props, ref): ReactElement {
    canvas.props = props;
    useImperativeHandle(ref, () => ({ rotate() {}, zoom() {}, pan() {}, fit() {}, fitWhenSettled() {}, setAutoOrbit() {} }));
    return (
      <div data-testid="fake-canvas">
        {props.graph.nodes.map((node) => (
          <button key={node.id} type="button" data-node={node.id} onClick={() => props.onSelect(node.id)}>
            {node.title}
          </button>
        ))}
      </div>
    );
  }),
}));

const { View } = await import("../View.tsx");
const { AnalysisBanner, BANNER_LABEL, CLEAR_LABEL, FIND_LABEL, hiddenNote } = await import("./Banner.tsx");
const { IMPACT_ENTRY_LABEL, PATH_ENTRY_LABEL } = await import("./entries.ts");

afterEach(() => {
  cleanup();
  canvas.props = null;
});

const title = (id: string) => FIXTURE.nodes.find((node) => node.id === id)!.title;

function actions(): HTMLElement {
  return screen.getByRole("toolbar", { name: "Node actions" });
}

function banner(): HTMLElement {
  return screen.getByRole("region", { name: BANNER_LABEL });
}

function clickNode(id: string): void {
  const button = screen.getByTestId("fake-canvas").querySelector(`[data-node="${id}"]`);
  if (!(button instanceof HTMLElement)) throw new Error(`no node ${id}`);
  fireEvent.click(button);
}

describe("Path and impact in the Graph explorer (FEAT-056)", () => {
  it("AC-056.1: picks the second node in the graph, then highlights and lists the path", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.click(within(actions()).getByRole("button", { name: PATH_ENTRY_LABEL }));
    expect(within(actions()).getByRole("button", { name: PATH_ENTRY_LABEL }).getAttribute("aria-pressed")).toBe("true");
    expect(within(banner()).getByRole("status").textContent).toContain(title(GATEWAY_ID));

    clickNode(LEDGER_ID);
    expect(within(banner()).getByRole("status").textContent).toBe("Shortest path · 1 hop");
    expect(within(banner()).getByRole("list").textContent).toContain(`${title(GATEWAY_ID)} —DEPENDS_ON→ ${title(LEDGER_ID)}`);
    // The pick does not move the selection; the path stands out.
    expect(canvas.props?.selectedId).toBe(GATEWAY_ID);
    expect([...(canvas.props?.emphasis?.nodes ?? [])].sort()).toEqual([GATEWAY_ID, LEDGER_ID].sort());
  });

  it("AC-056.1: picks the second node by search", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.click(within(actions()).getByRole("button", { name: PATH_ENTRY_LABEL }));
    fireEvent.change(within(banner()).getByRole("searchbox", { name: FIND_LABEL }), { target: { value: "Ledger Serv" } });
    fireEvent.click(within(banner()).getByRole("button", { name: new RegExp(title(LEDGER_ID)) }));
    expect(within(banner()).getByRole("status").textContent).toBe("Shortest path · 1 hop");
  });

  it("AC-056.6: Clear returns to the selection highlight", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.click(within(actions()).getByRole("button", { name: PATH_ENTRY_LABEL }));
    clickNode(LEDGER_ID);
    fireEvent.click(within(banner()).getByRole("button", { name: CLEAR_LABEL }));
    expect(screen.queryByRole("region", { name: BANNER_LABEL })).toBeNull();
    // The selection highlight: the selected node and its direct neighbors in the visible graph
    // (first-load filters hide notes, sources and targets, AC-052.4).
    const shown = visibleGraph(FIXTURE, initialExplorerState()).edges;
    const neighbors = shown.filter((e) => e.from === GATEWAY_ID || e.to === GATEWAY_ID).length;
    expect(canvas.props?.emphasis?.edges.size).toBe(neighbors);
  });

  it("AC-056.4: shows impact from the impact source, highlighted and counted", async () => {
    const impact = vi.fn(async () => [
      { id: GATEWAY_ID, title: title(GATEWAY_ID), distance: 1, via: LEDGER_ID, relation: "DEPENDS_ON", edgeId: "" },
    ]);
    render(<View initialNodeId={LEDGER_ID} impact={impact} />);
    fireEvent.click(within(actions()).getByRole("button", { name: IMPACT_ENTRY_LABEL }));
    expect(impact).toHaveBeenCalledWith(LEDGER_ID);
    expect(await within(banner()).findByText(`Impact of ${title(LEDGER_ID)} · 1 affected`)).toBeTruthy();
    expect([...(canvas.props?.emphasis?.nodes ?? [])].sort()).toEqual([GATEWAY_ID, LEDGER_ID].sort());
  });

  it("AC-056.5: says that none are affected", async () => {
    render(<View initialNodeId={LEDGER_ID} impact={async () => []} />);
    fireEvent.click(within(actions()).getByRole("button", { name: IMPACT_ENTRY_LABEL }));
    expect(await within(banner()).findByText(/no node is affected/)).toBeTruthy();
  });

  it("Escape while picking stops picking and keeps the selection", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.click(within(actions()).getByRole("button", { name: PATH_ENTRY_LABEL }));
    fireEvent.keyDown(within(banner()).getByRole("searchbox"), { key: "Escape" });
    expect(screen.queryByRole("region", { name: BANNER_LABEL })).toBeNull();
    expect(canvas.props?.selectedId).toBe(GATEWAY_ID);
  });

  it("AC-056.7: says how many result nodes the view hides", () => {
    const graph: ExplorerGraph = FIXTURE;
    const visible: ExplorerGraph = { ...graph, nodes: graph.nodes.filter((node) => node.id !== GATEWAY_ID) };
    const state = explorerReducer(initialExplorerState(LEDGER_ID), {
      type: "highlight/set",
      highlight: {
        kind: "impact",
        label: "Impact of Ledger Service · 2 affected",
        anchor: LEDGER_ID,
        nodes: [LEDGER_ID, GATEWAY_ID, "APP-ffffffff-ffff"],
        edges: [],
      },
    });
    render(<AnalysisBanner graph={graph} visible={visible} state={state} dispatch={() => {}} />);
    expect(screen.getByText(hiddenNote(1, 1)!)).toBeTruthy();
    expect(hiddenNote(1, 1)).toBe("Of these nodes, 1 is hidden by the filters or the local view, and 1 is not in the loaded graph.");
    expect(hiddenNote(0, 0)).toBeNull();
  });
});
