/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { forwardRef, useImperativeHandle, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installCaidBridge, resetCaidBridge } from "../../../caid/browser.ts";
import type { CanvasHandle, GraphCanvasProps } from "../canvas/GraphCanvas.tsx";
import { FIXTURE, GATEWAY_ID, LEDGER_DB_ID, LEDGER_ID } from "../fixture.ts";
import { initialExplorerState } from "../state.ts";
import { visibleGraph } from "../visible.ts";

// jsdom has no WebGL: a stand-in canvas records what the view hands it.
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
const panelModule = await import("./DetailPanel.tsx");
const { DetailPanel, BACK_LABEL, CLOSE_LABEL, COPY_ID_LABEL, NO_NOTE, NO_SOURCE, NOTE_ONLY_IN_VS_CODE, OPEN_NOTE_LABEL, PANEL_LABEL } =
  panelModule;

beforeEach(() => {
  canvas.props = null;
});

afterEach(() => {
  cleanup();
  resetCaidBridge();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function panel(): HTMLElement {
  return screen.getByRole("complementary", { name: PANEL_LABEL });
}

function edgeTo(title: string): HTMLElement {
  const found = within(panel())
    .getAllByRole("button")
    .find((button) => button.classList.contains("cai-edge-card") && button.textContent?.includes(title));
  if (!found) throw new Error(`no edge to ${title}`);
  return found;
}

function report(): string {
  return screen.getByTestId("panel-report").textContent ?? "";
}

describe("Node detail panel", () => {
  it("stays closed while nothing is selected", () => {
    render(<View />);
    expect(screen.queryByRole("complementary", { name: PANEL_LABEL })).toBeNull();
  });

  // covers: AC-053.1, AC-063.20
  it("AC-053.1 AC-063.20 lists the selected node's properties, edges, notes and sources in the shared panel", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    const aside = panel();
    expect(within(aside).getByRole("heading", { level: 2 }).textContent).toBe("Payments Gateway");
    expect(aside.querySelector(".cai-detail-head .cai-id")).toBeNull();
    expect(aside.textContent).toContain("Application · ");
    expect(within(aside).getByText("Confidence").nextElementSibling?.textContent).toMatch(/^\d\.\d\d$|^unknown$/);
    expect(within(aside).getByText("Outgoing · DEPENDS_ON")).toBeTruthy();
    expect(within(aside).getByText("Incoming · DEPENDS_ON")).toBeTruthy();
    expect(edgeTo("Ledger Service").textContent).toContain("0.91");
    expect(aside.textContent).toContain("vault/systems/payments-gateway.md");
    expect(aside.textContent).toContain("confluence/PAY/architecture-v4");
  });

  // covers: AC-053.2
  it("AC-053.2 activating an edge selects the linked node and moves focus to it", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.click(edgeTo("Ledger Service"));
    expect(canvas.props?.selectedId).toBe(LEDGER_ID);
    const heading = within(panel()).getByRole("heading", { level: 2 });
    expect(heading.textContent).toBe("Ledger Service");
    expect(document.activeElement).toBe(heading);
  });

  // covers: AC-053.3
  it("AC-053.3 hovering or focusing an edge makes the linked node stand out", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    const neighbors = canvas.props?.emphasis?.nodes.size ?? 0;
    expect(neighbors).toBeGreaterThan(2);
    fireEvent.mouseEnter(edgeTo("Ledger Service"));
    expect([...(canvas.props?.emphasis?.nodes ?? [])].sort()).toEqual([GATEWAY_ID, LEDGER_ID].sort());
    expect(canvas.props?.emphasis?.edges.size).toBe(1);
    fireEvent.mouseLeave(edgeTo("Ledger Service"));
    expect(canvas.props?.emphasis?.nodes.size).toBe(neighbors);
    fireEvent.focus(edgeTo("Ledger Service"));
    expect(canvas.props?.emphasis?.nodes.has(LEDGER_ID)).toBe(true);
    fireEvent.blur(edgeTo("Ledger Service"));
    expect(canvas.props?.emphasis?.nodes.size).toBe(neighbors);
  });

  it("puts back a highlight another feature set when the pointer leaves the edge", () => {
    const dispatch = vi.fn();
    const path = { kind: "path", label: "Shortest path", nodes: [GATEWAY_ID], edges: [] };
    const state = { ...initialExplorerState(GATEWAY_ID), highlight: path };
    render(<DetailPanel graph={FIXTURE} visible={visibleGraph(FIXTURE, state)} state={state} dispatch={dispatch} />);
    fireEvent.mouseEnter(edgeTo("Ledger Service"));
    expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ type: "highlight/set" }));
    fireEvent.mouseLeave(edgeTo("Ledger Service"));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "highlight/set", highlight: path });
  });

  // covers: AC-053.4
  it("AC-053.4 goes back to the previous node after a move", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    expect(within(panel()).queryByRole("button", { name: BACK_LABEL })).toBeNull();
    fireEvent.click(edgeTo("Ledger Service"));
    fireEvent.click(edgeTo("Ledger DB"));
    expect(canvas.props?.selectedId).toBe(LEDGER_DB_ID);
    fireEvent.click(within(panel()).getByRole("button", { name: BACK_LABEL }));
    expect(canvas.props?.selectedId).toBe(LEDGER_ID);
    fireEvent.keyDown(panel(), { key: "ArrowLeft", altKey: true });
    expect(canvas.props?.selectedId).toBe(GATEWAY_ID);
    expect(within(panel()).queryByRole("button", { name: BACK_LABEL })).toBeNull();
  });

  it("also goes back after a selection made in the canvas", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    const ledgerDb = screen.getByTestId("fake-canvas").querySelector(`[data-node="${LEDGER_DB_ID}"]`) as HTMLElement;
    fireEvent.click(ledgerDb);
    fireEvent.click(within(panel()).getByRole("button", { name: BACK_LABEL }));
    expect(canvas.props?.selectedId).toBe(GATEWAY_ID);
  });

  // covers: AC-053.5
  it("AC-053.5 copies the ID and reports it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(<View initialNodeId={GATEWAY_ID} />);
    await act(async () => {
      fireEvent.click(within(panel()).getByRole("button", { name: COPY_ID_LABEL }));
    });
    expect(writeText).toHaveBeenCalledWith(GATEWAY_ID);
    expect(report()).toBe(`Copied ${GATEWAY_ID}.`);
  });

  it("AC-053.5 still reports the ID when the clipboard refuses", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error("no")) } });
    render(<View initialNodeId={GATEWAY_ID} />);
    await act(async () => {
      fireEvent.click(within(panel()).getByRole("button", { name: COPY_ID_LABEL }));
    });
    expect(report()).toContain(GATEWAY_ID);
  });

  // covers: AC-053.6
  it("AC-053.6 opens the node's note in the editor", () => {
    const postMessage = vi.fn();
    installCaidBridge({ postMessage });
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.click(within(panel()).getByRole("button", { name: OPEN_NOTE_LABEL }));
    expect(postMessage).toHaveBeenCalledWith({ type: "cai-open-note", path: "vault/systems/payments-gateway.md" });
  });

  it("AC-053.6 says where the note opens when no editor is bound", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.click(within(panel()).getByRole("button", { name: OPEN_NOTE_LABEL }));
    expect(report()).toBe(NOTE_ONLY_IN_VS_CODE);
  });

  // covers: AC-053.7
  it("AC-053.7 says when a node has no note and no source", () => {
    render(<View initialNodeId={LEDGER_DB_ID} />);
    expect(within(panel()).getByText(NO_NOTE)).toBeTruthy();
    expect(within(panel()).getByText(NO_SOURCE)).toBeTruthy();
    expect((within(panel()).getByRole("button", { name: OPEN_NOTE_LABEL }) as HTMLButtonElement).disabled).toBe(true);
  });

  // covers: AC-053.8
  it("AC-053.8 closing clears the selection and the panel leaves", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.click(within(panel()).getByRole("button", { name: CLOSE_LABEL }));
    expect(canvas.props?.selectedId).toBeNull();
    expect(canvas.props?.emphasis).toBeNull();
    expect(screen.queryByRole("complementary", { name: PANEL_LABEL })).toBeNull();
  });

  it("closes with Escape from inside the panel", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    fireEvent.keyDown(edgeTo("Ledger Service"), { key: "Escape" });
    expect(canvas.props?.selectedId).toBeNull();
  });

  // covers: AC-063.8
  it("AC-063.8 offers Local view, Path and Impact inside the explorer, and not Open in Graph explorer", () => {
    render(<View initialNodeId={GATEWAY_ID} />);
    const toolbar = within(panel()).getByRole("toolbar", { name: "Node actions" });
    const names = within(toolbar).getAllByRole("button").map((button) => button.textContent);
    expect(names).toEqual(expect.arrayContaining(["Local view", "Path to…", "Impact"]));
    expect(names).not.toContain("Open in Graph explorer");
  });

  it("reads the summary and edge evidence from caid on live data", async () => {
    const read = vi.fn(async (_method: string, path: string) =>
      path === "/model"
        ? { types: [], domains: [], relations: [], vocabulary: [] }
        : { node: { id: GATEWAY_ID, title: "Payments Gateway", type: "App", summary: "Routes card payments.", evidence: ["a", "b"] }, edges: [], notes: [], sources: [] },
    );
    const state = initialExplorerState(GATEWAY_ID);
    render(<DetailPanel graph={FIXTURE} visible={visibleGraph(FIXTURE, state)} state={state} dispatch={vi.fn()} read={read} />);
    expect(await within(panel()).findByText("Routes card payments.")).toBeTruthy();
    expect(read).toHaveBeenCalledWith("GET", `/node/${GATEWAY_ID}?include_working=true&include_target=true`);
  });

  it("shows entry points other features register, and only those", () => {
    const run = vi.fn();
    const state = initialExplorerState(GATEWAY_ID);
    const props = { graph: FIXTURE, visible: visibleGraph(FIXTURE, state), state, dispatch: vi.fn() };
    render(
      <DetailPanel
        {...props}
        entries={[
          { id: "local", label: "Local view", run, pressed: () => true },
          { id: "hidden", label: "Hidden", run, available: () => false },
        ]}
      />,
    );
    const local = within(panel()).getByRole("button", { name: "Local view" });
    expect(local.getAttribute("aria-pressed")).toBe("true");
    expect(within(panel()).queryByRole("button", { name: "Hidden" })).toBeNull();
    fireEvent.click(local);
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ graph: FIXTURE }), expect.objectContaining({ id: GATEWAY_ID }));
  });
});
