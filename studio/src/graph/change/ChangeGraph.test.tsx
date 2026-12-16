import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLayoutService, type ElkRuntime } from "../layout/service.ts";
import type { ChangeTone, NodeView } from "../model.ts";
import { edgeLabel } from "../flow/GraphCanvas.tsx";
import { CHANGE_EDGES_LABEL, CHOSEN_BADGE, ChangeGraph } from "./ChangeGraph.tsx";
import { changeLayout, describeChange, type ChangeEdge, type ChangeNode, type ChangeSet } from "./model.ts";
import { useFlowGlobals } from "./test-env.ts";

useFlowGlobals();
afterEach(cleanup);

const node = (id: string, title: string, change: ChangeTone, extra: Partial<ChangeNode> = {}): ChangeNode => ({
  id,
  title,
  named: true,
  typeLabel: "Application",
  domain: "systems",
  domainTitle: "Systems",
  kind: "entity",
  layer: "core",
  state: "baseline",
  status: null,
  confidence: null,
  change,
  ref: id,
  ...extra,
});
const edge = (id: string, from: string, to: string, change: ChangeTone, extra: Partial<ChangeEdge> = {}): ChangeEdge => ({
  id,
  relation: "DEPENDS_ON",
  term: null,
  from,
  to,
  layer: "core",
  state: "baseline",
  status: null,
  confidence: null,
  change,
  ...extra,
});

const PAIR: ChangeSet = { nodes: [node("a", "Gateway", "unchanged"), node("b", "Ledger", "unchanged")], edges: [edge("e", "a", "b", "added", { status: "proposed" })] };
const FAN: ChangeSet = {
  nodes: [node("a", "Billing", "unchanged"), node("old", "VM Cluster", "unchanged"), node("new", "Kubernetes", "unchanged")],
  edges: [edge("r", "a", "old", "removed", { note: "retires" }), edge("n", "a", "new", "added")],
};
const ROW: ChangeSet = {
  nodes: [node("w", "Client portal", "removed", { kind: "working", layer: "working" }), node("c", "Customer Portal", "changed"), node("l", "Ledger", "unchanged")],
  edges: [edge("m", "w", "c", "changed"), edge("u", "c", "l", "added")],
};

/** A runtime that fails the test if the service ever reaches ELK.js. */
function noElk() {
  const runtime = vi.fn(async (): Promise<ElkRuntime> => {
    throw new Error("ELK.js loaded");
  });
  return { runtime, service: createLayoutService(runtime) };
}

async function draw(change: ChangeSet, props: Partial<Parameters<typeof ChangeGraph>[0]> = {}) {
  await act(async () => {
    render(<ChangeGraph change={change} layoutService={noElk().service} {...props} />);
  });
}

function flowNode(id: string): HTMLElement {
  return document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
}

describe("change set layout", () => {
  it("draws a pair, a row and a fan with fixed layouts and a larger set layered", () => {
    expect(changeLayout(PAIR)).toBe("pair");
    expect(changeLayout(ROW)).toBe("row");
    expect(changeLayout(FAN)).toBe("fan");
    expect(changeLayout({ nodes: [node("a", "A", "added")], edges: [] })).toBe("row");
    const layered: ChangeSet = { nodes: [...ROW.nodes, node("x", "X", "added")], edges: [...ROW.edges, edge("lx", "l", "x", "added"), edge("wx", "w", "x", "removed")] };
    expect(changeLayout(layered)).toBe("layered");
  });
});

describe("ChangeGraph (FEAT-064)", () => {
  it("AC-064.5 gives each item its tone and text badge, and the legend names only the tones in use", async () => {
    // covers: AC-064.5
    await draw(FAN);
    expect(["a", "old", "new"].map((id) => flowNode(id).querySelector(".cai-node-card")!.getAttribute("data-change"))).toEqual(["unchanged", "unchanged", "unchanged"]);
    expect(within(flowNode("a")).getByText("unchanged").getAttribute("data-tone")).toBe("unchanged");
    const rows = within(screen.getByRole("list", { name: CHANGE_EDGES_LABEL }));
    expect(rows.getByRole("group", { name: /^DEPENDS_ON to VM Cluster, Application, Systems, removed/ })).toBeTruthy();
    expect(rows.getByText("retires")).toBeTruthy();
    const legend = screen.getByRole("list", { name: "Shapes and lines" });
    expect([...legend.querySelectorAll("li")].map((li) => li.getAttribute("data-legend")).filter((key) => key?.startsWith("tone:"))).toEqual(["tone:added", "tone:removed", "tone:unchanged"]);
    expect(legend.textContent).not.toContain("Changed");
  });

  it("AC-064.6 reads one sentence that describes the change", async () => {
    // covers: AC-064.6
    await draw(ROW);
    const sentence = "Client portal DEPENDS_ON Customer Portal (changed); Customer Portal DEPENDS_ON Ledger (added); Client portal (removed); Customer Portal (changed).";
    expect(describeChange(ROW)).toBe(sentence);
    expect(screen.getByRole("figure", { name: `Change: ${sentence}` })).toBeTruthy();
  });

  it("AC-064.11 draws a pair, a fan or a row without loading ELK.js", async () => {
    // covers: AC-064.11
    for (const change of [PAIR, FAN, ROW]) {
      const { runtime, service } = noElk();
      await draw(change, { layoutService: service });
      expect(screen.queryByRole("status")).toBeNull();
      expect(runtime).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("AC-064.12 lets no node move when the user drags it", async () => {
    // covers: AC-064.12
    await draw(PAIR);
    for (const id of ["a", "b"]) expect(flowNode(id).classList.contains("draggable")).toBe(false);
  });

  it("opens a node with an ID or proposed values, and makes a choice for a pick", async () => {
    const onOpen = vi.fn();
    const onPick = vi.fn();
    const change: ChangeSet = {
      nodes: [node("note", "Note", "unchanged"), node("domain:p", "Portfolio", "unchanged", { ref: null, pick: "p" }), node("plain", "Plain", "unchanged", { ref: null })],
      edges: [edge("np", "note", "domain:p", "unchanged", { relation: "candidate" }), edge("nx", "note", "plain", "unchanged")],
    };
    await draw(change, { onOpen, onPick });
    fireEvent.click(flowNode("note"));
    fireEvent.click(flowNode("domain:p"));
    fireEvent.click(flowNode("plain"));
    expect(onOpen.mock.calls.map((args) => (args[0] as NodeView).id)).toEqual(["note"]);
    expect(onPick).toHaveBeenCalledWith("p");
    fireEvent.click(screen.getByRole("button", { name: /^candidate to Portfolio/ }));
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it("AC-064.10 marks the picked domain chosen on its card, in the sentence and on its pick button", async () => {
    // covers: AC-064.10, AC-059.12
    const change: ChangeSet = {
      nodes: [
        node("note", "Note", "changed"),
        node("domain:p", "Portfolio", "unchanged", { ref: null, pick: "p", chosen: true }),
        node("domain:q", "Processes", "unchanged", { ref: null, pick: "q" }),
      ],
      edges: [edge("np", "note", "domain:p", "added", { relation: "assign" }), edge("nq", "note", "domain:q", "unchanged", { relation: "candidate" })],
    };
    await draw(change);
    expect(flowNode("domain:p").getAttribute("aria-label")).toBe("Portfolio, Application, Systems, unchanged, chosen");
    expect(within(flowNode("domain:p")).getByText(CHOSEN_BADGE)).toBeTruthy();
    expect(within(flowNode("domain:q")).queryByText(CHOSEN_BADGE)).toBeNull();
    expect(describeChange(change)).toContain("Portfolio (chosen)");
    expect(screen.getByRole("button", { name: /^assign to Portfolio/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /^candidate to Processes/ }).getAttribute("aria-pressed")).toBe("false");
  });

  it("puts each edge's note on its line and keeps it in the edge list", async () => {
    expect(edgeLabel(FAN.edges[0]!, true)).toBe("DEPENDS_ON · retires");
    await draw(FAN);
    expect(within(screen.getByRole("list", { name: CHANGE_EDGES_LABEL })).getByText("retires")).toBeTruthy();
  });
});
