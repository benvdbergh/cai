/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { forwardRef, useImperativeHandle, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasHandle, GraphCanvasProps } from "../canvas/GraphCanvas.tsx";
import { FIXTURE } from "../fixture.ts";

// jsdom has no WebGL: a stand-in canvas lists the nodes it is given.
const canvas = vi.hoisted(() => ({ props: null as GraphCanvasProps | null }));

vi.mock("../canvas/GraphCanvas.tsx", () => ({
  GraphCanvas: forwardRef<CanvasHandle, GraphCanvasProps>(function FakeCanvas(props, ref): ReactElement {
    canvas.props = props;
    useImperativeHandle(ref, () => ({ rotate() {}, zoom() {}, pan() {}, fit() {}, fitWhenSettled() {}, setAutoOrbit() {} }));
    return <div data-testid="fake-canvas" data-count={props.graph.nodes.length} />;
  }),
}));

const { View } = await import("../View.tsx");
const { FILTERED_EMPTY_TITLE, RESET_LABEL, SEARCH_LABEL, asOfErrorText } = await import("./FiltersPanel.tsx");

beforeEach(() => {
  canvas.props = null;
});

afterEach(() => {
  cleanup();
});

function drawn(): string[] {
  return canvas.props?.graph.nodes.map((node) => node.id) ?? [];
}

function counts(): string {
  return document.getElementById("graph-status")?.textContent ?? "";
}

function panel(): HTMLElement {
  return screen.getByRole("region", { name: "Filters" });
}

const TARGET = FIXTURE.nodes.find((node) => node.state === "target" && node.kind === "entity")!;
const NOTE = FIXTURE.nodes.find((node) => node.kind === "note")!;

describe("FEAT-052 filters panel", () => {
  // covers: AC-052.4
  it("AC-052.4 starts with target elements, notes and sources hidden", () => {
    render(<View />);
    expect(drawn()).not.toContain(TARGET.id);
    expect(drawn()).not.toContain(NOTE.id);
    expect(drawn().some((id) => FIXTURE.nodes.find((node) => node.id === id)?.kind === "source")).toBe(false);
    const show = within(panel()).getByRole("group", { name: "Show" });
    expect(within(show).getByRole("button", { name: "Target state" }).getAttribute("aria-pressed")).toBe("false");
    expect(within(show).getByRole("button", { name: "Working layer" }).getAttribute("aria-pressed")).toBe("true");
  });

  // covers: AC-052.1, AC-052.7
  it("AC-052.7 updates the shown and hidden counts when a domain is turned off", () => {
    render(<View />);
    const before = drawn().length;
    expect(counts()).toContain(`${before} nodes`);
    expect(counts()).toContain(`${FIXTURE.nodes.length - before} hidden`);

    const domain = FIXTURE.domains[0]!;
    fireEvent.click(within(panel()).getByRole("button", { name: new RegExp(domain.label) }));
    const after = drawn();
    expect(after.length).toBeLessThan(before);
    expect(
      after.some((id) => {
        const node = FIXTURE.nodes.find((n) => n.id === id);
        return node?.kind === "entity" && node.domain === domain.id;
      }),
    ).toBe(false);
    expect(counts()).toContain(`${after.length} nodes`);
    expect(counts()).toContain(`${FIXTURE.nodes.length - after.length} hidden`);
  });

  // covers: AC-052.5
  it("AC-052.5 selects a searched node by title, also when a filter hid it", () => {
    render(<View />);
    expect(drawn()).not.toContain(TARGET.id);
    const search = screen.getByRole("combobox", { name: SEARCH_LABEL });
    fireEvent.change(search, { target: { value: TARGET.title } });
    const option = screen.getByRole("option", { name: new RegExp(TARGET.title) });
    expect(option.textContent).toContain("hidden");
    fireEvent.click(option);
    expect(drawn()).toContain(TARGET.id);
    expect(canvas.props?.selectedId).toBe(TARGET.id);
    expect((search as HTMLInputElement).value).toBe("");
  });

  // covers: AC-052.5
  it("AC-052.5 selects a searched node by ID with the keyboard", () => {
    render(<View />);
    const search = screen.getByRole("combobox", { name: SEARCH_LABEL });
    fireEvent.change(search, { target: { value: NOTE.id.toLowerCase() } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(canvas.props?.selectedId).toBe(NOTE.id);
    expect(drawn()).toContain(NOTE.id);
  });

  // covers: AC-052.6
  it("AC-052.6 shows an empty state with a reset when the filters hide every node", () => {
    render(<View />);
    for (const domain of FIXTURE.domains) {
      fireEvent.click(within(panel()).getByRole("button", { name: new RegExp(domain.label) }));
    }
    fireEvent.click(within(panel()).getByRole("button", { name: "Working layer" }));
    expect(drawn()).toHaveLength(0);
    expect(screen.getByText(FILTERED_EMPTY_TITLE)).toBeTruthy();
    const resets = screen.getAllByRole("button", { name: RESET_LABEL });
    fireEvent.click(resets[0]!);
    expect(drawn().length).toBeGreaterThan(0);
    expect(screen.queryByText(FILTERED_EMPTY_TITLE)).toBeNull();
  });

  // covers: AC-052.2
  it("AC-052.2 raising the minimum confidence drops weaker edges", () => {
    render(<View />);
    const before = canvas.props?.graph.edges.length ?? 0;
    fireEvent.change(within(panel()).getByRole("slider"), { target: { value: "0.95" } });
    const edges = canvas.props?.graph.edges ?? [];
    expect(edges.length).toBeLessThan(before);
    expect(edges.every((edge) => edge.confidence !== null && edge.confidence >= 0.95)).toBe(true);
  });

  it("collapses and expands", () => {
    render(<View />);
    const toggle = within(panel()).getByRole("button", { name: /Filters/ });
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("combobox", { name: SEARCH_LABEL })).toBeNull();
  });
});

describe("FEAT-052 as-of on live data", () => {
  const LIVE = { ...FIXTURE, edges: FIXTURE.edges.slice(0, 40) };
  const THEN = { ...FIXTURE, edges: FIXTURE.edges.slice(0, 10) };

  function setDate(value: string): void {
    fireEvent.change(within(panel()).getByLabelText("As-of date"), { target: { value } });
  }

  // covers: AC-052.3
  it("AC-052.3 re-reads the live graph for a past date and keeps the selection", async () => {
    const readAsOf = vi.fn(async (_date: string) => THEN);
    render(<View graph={LIVE} readAsOf={readAsOf} />);
    const selectable = drawn()[0]!;
    fireEvent.click(screen.getByRole("combobox", { name: SEARCH_LABEL }));
    await act(async () => setDate("2025-03-01"));
    expect(readAsOf).toHaveBeenCalledWith("2025-03-01");
    const ids = new Set(THEN.edges.map((edge) => edge.id));
    expect(canvas.props?.graph.edges.every((edge) => ids.has(edge.id))).toBe(true);
    expect(drawn()).toContain(selectable);

    await act(async () => fireEvent.click(within(panel()).getByRole("button", { name: "Today" })));
    expect(readAsOf).toHaveBeenCalledTimes(1);
    expect(canvas.props?.graph.edges.length).toBeGreaterThan(10);
  });

  it("says when the as-of read fails and keeps the loaded graph", async () => {
    const readAsOf = vi.fn(async () => {
      throw new Error("caid said no.");
    });
    render(<View graph={LIVE} readAsOf={readAsOf} />);
    await act(async () => setDate("2025-03-01"));
    expect(screen.getByText(asOfErrorText("2025-03-01", "caid said no."))).toBeTruthy();
    expect(canvas.props?.graph.nodes.length).toBeGreaterThan(0);
  });

  it("filters the loaded edges without a re-read on sample data", async () => {
    const readAsOf = vi.fn(async () => THEN);
    render(<View readAsOf={readAsOf} />);
    await act(async () => setDate("2025-03-01"));
    expect(readAsOf).not.toHaveBeenCalled();
  });
});
