/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { forwardRef, useImperativeHandle, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasHandle, GraphCanvasProps } from "../canvas/GraphCanvas.tsx";
import { FIXTURE, LEDGER_ID } from "../fixture.ts";
import { tokenCss } from "./display.ts";

// jsdom has no WebGL: a stand-in canvas lists nodes as buttons and keeps the props it was given.
const canvas = vi.hoisted(() => ({ props: null as GraphCanvasProps | null, calls: [] as string[] }));

vi.mock("../canvas/GraphCanvas.tsx", () => ({
  GraphCanvas: forwardRef<CanvasHandle, GraphCanvasProps>(function FakeCanvas(props, ref): ReactElement {
    canvas.props = props;
    useImperativeHandle(ref, () => ({
      rotate: (d) => canvas.calls.push(`rotate ${d}`),
      zoom: (d) => canvas.calls.push(`zoom ${d}`),
      pan: (r, u) => canvas.calls.push(`pan ${r} ${u}`),
      fit: () => canvas.calls.push("fit"),
      fitWhenSettled: () => canvas.calls.push("fit when settled"),
      setAutoOrbit: (on) => canvas.calls.push(`orbit ${on}`),
    }));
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

beforeEach(() => {
  canvas.props = null;
  canvas.calls = [];
});

afterEach(() => {
  cleanup();
});

function layoutButton(name: string): HTMLElement {
  return within(screen.getByRole("group", { name: "Layout" })).getByRole("button", { name });
}

function select(id: string): void {
  const found = screen.getByTestId("fake-canvas").querySelector(`[data-node="${id}"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`no node ${id}`);
  fireEvent.click(found);
}

describe("Graph explorer layouts and display", () => {
  it("offers 3D force, domain layers and 2D, starting in 3D force", () => {
    render(<View />);
    expect(layoutButton("3D force").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(layoutButton("Domain layers"));
    expect(layoutButton("Domain layers").getAttribute("aria-pressed")).toBe("true");
    expect(canvas.props?.display.mode).toBe("layers");
    expect(canvas.props?.display.planes.length).toBe(new Set(FIXTURE.nodes.map((node) => node.domain)).size);
  });

  // covers: AC-054.3
  it("AC-054.3 2D turns off rotation and orbit", () => {
    render(<View />);
    fireEvent.click(screen.getByRole("button", { name: "Orbit" }));
    fireEvent.click(layoutButton("2D"));
    expect(canvas.props?.display.mode).toBe("flat");
    expect((screen.getByRole("button", { name: "Rotate left" }) as HTMLButtonElement).disabled).toBe(true);
    const orbit = screen.getByRole("button", { name: "Orbit" }) as HTMLButtonElement;
    expect(orbit.disabled).toBe(true);
    expect(orbit.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Pan left" }));
    expect(canvas.calls).toContain("pan -1 0");
  });

  // covers: AC-054.4
  it("AC-054.4 keeps the selection when the layout changes", () => {
    render(<View />);
    select(LEDGER_ID);
    const shown = canvas.props?.graph.nodes.length;
    for (const name of ["Domain layers", "2D", "3D force"]) {
      fireEvent.click(layoutButton(name));
      expect(canvas.props?.selectedId).toBe(LEDGER_ID);
      expect(canvas.props?.graph.nodes.length).toBe(shown);
      expect(screen.getByRole("status").textContent).toContain(LEDGER_ID);
    }
  });

  // covers: AC-054.5
  it("AC-054.5 the legend names the colors the canvas draws, for each color choice", () => {
    render(<View />);
    for (const name of ["State", "Low confidence", "Domain"]) {
      fireEvent.click(within(screen.getByRole("group", { name: "Color by" })).getByRole("button", { name }));
      const drawn = new Set([...(canvas.props?.display.colors.values() ?? [])].map((token) => tokenCss(token)));
      const list = screen.getByRole("list", { name: `Colors: ${name}` });
      const swatches = [...list.querySelectorAll<HTMLElement>(".graph-legend-swatch")].map((swatch) =>
        swatch.style.getPropertyValue("background"),
      );
      // Domains can share a color once they outnumber the theme's chart colors (D34), so compare sets.
      expect(new Set(swatches)).toEqual(drawn);
      expect(canvas.props?.display.legend.map((entry) => entry.label)).toEqual(
        within(list).getAllByRole("listitem").map((item) => item.textContent),
      );
    }
  });

  // covers: AC-054.6
  it("AC-054.6 labels the most connected nodes until something is selected, then follows the selection", () => {
    render(<View />);
    const before = canvas.props?.display.labels ?? new Set();
    expect(before.size).toBeGreaterThan(0);
    expect(before.size).toBeLessThan(FIXTURE.nodes.length);
    select(LEDGER_ID);
    expect(canvas.props?.display.labels.has(LEDGER_ID)).toBe(true);
    fireEvent.click(within(screen.getByRole("group", { name: "Labels" })).getByRole("button", { name: "Off" }));
    expect(canvas.props?.display.labels.size).toBe(0);
    fireEvent.click(within(screen.getByRole("group", { name: "Labels" })).getByRole("button", { name: "All" }));
    expect(canvas.props?.display.labels.size).toBe(canvas.props?.graph.nodes.length);
  });

  it("changes the spread from the display settings", () => {
    render(<View />);
    fireEvent.change(screen.getByLabelText(/Spread/), { target: { value: "1.5" } });
    expect(canvas.props?.display.spread).toBe(1.5);
  });
});
