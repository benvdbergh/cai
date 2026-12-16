import { describe, expect, it } from "vitest";
import { FIXTURE, LEDGER_ID } from "../fixture.ts";
import { degrees, type ExplorerGraph, type ExplorerNode } from "../graph.ts";
import { emphasis } from "../highlight/emphasis.ts";
import { initialExplorerState } from "../state.ts";
import {
  AUTO_LABEL_MAX,
  coloring,
  displayOf,
  domainPlanes,
  labeledNodes,
  LOW_CONFIDENCE,
  PLANE_GAP,
  tokenColor,
  tokenCss,
} from "./display.ts";
import { initialLayout } from "./state.ts";

function node(id: string, domain: string, extra: Partial<ExplorerNode> = {}): ExplorerNode {
  return { id, title: id, kind: "entity", layer: "core", type: "Application", domain, state: "baseline", ...extra };
}

function graphWithDomains(count: number): ExplorerGraph {
  const domains = Array.from({ length: count }, (_, i) => ({ id: `d${i}`, label: `Domain ${i}` }));
  return {
    domains,
    nodes: domains.flatMap((domain) => [node(`${domain.id}-a`, domain.id), node(`${domain.id}-b`, domain.id)]),
    edges: [],
    truncated: false,
  };
}

describe("Domain layers", () => {
  // covers: AC-054.1
  it("AC-054.1 puts each domain's nodes on one labeled plane", () => {
    const planes = domainPlanes(FIXTURE, FIXTURE);
    const byDomain = new Map(planes.map((plane) => [plane.domain, plane]));
    for (const item of FIXTURE.nodes) {
      const plane = byDomain.get(item.domain);
      expect(plane, item.id).toBeDefined();
      expect(plane?.label).toBe(FIXTURE.domains.find((domain) => domain.id === item.domain)?.label ?? item.domain);
    }
    expect(new Set(planes.map((plane) => plane.y)).size).toBe(planes.length);
  });

  // covers: AC-054.2
  it.each([1, 2, 7, 23])("AC-054.2 draws one plane per shown domain with %i domains, in the model's order", (count) => {
    const graph = graphWithDomains(count);
    const planes = domainPlanes(graph, graph);
    expect(planes.map((plane) => plane.domain)).toEqual(graph.domains.map((domain) => domain.id));
    expect(planes[0]?.y).toBeGreaterThanOrEqual(planes[planes.length - 1]?.y ?? 0);
    if (count > 1) expect((planes[0]?.y ?? 0) - (planes[1]?.y ?? 0)).toBe(PLANE_GAP);
  });

  // covers: AC-054.2
  it("AC-054.2 leaves out domains with no shown node and keeps unknown domains", () => {
    const graph = graphWithDomains(4);
    const visible = { ...graph, nodes: [...graph.nodes.filter((item) => item.domain !== "d1"), node("x", "other")] };
    expect(domainPlanes(graph, visible).map((plane) => plane.domain)).toEqual(["d0", "d2", "d3", "other"]);
  });

  it("has no planes outside the domain layers layout", () => {
    const state = initialExplorerState();
    expect(displayOf(FIXTURE, FIXTURE, state.layout, null, null).planes).toEqual([]);
    const layers = { ...initialLayout(), mode: "layers" as const };
    expect(displayOf(FIXTURE, FIXTURE, layers, null, null).planes.length).toBeGreaterThan(1);
  });
});

describe("Color by", () => {
  // covers: AC-054.5
  it.each(["domain", "state", "confidence"] as const)("AC-054.5 names every color shown, and only those (%s)", (colorBy) => {
    const { colors, legend } = coloring(FIXTURE, FIXTURE, colorBy);
    expect(colors.size).toBe(FIXTURE.nodes.length);
    const shown = new Set([...colors.values()].map((token) => tokenCss(token)));
    const named = legend.map((entry) => tokenCss(entry.color));
    expect(new Set(named)).toEqual(shown);
    expect(new Set(legend.map((entry) => entry.label)).size).toBe(legend.length);
  });

  // covers: AC-054.5
  it("AC-054.5 colors by state: baseline, target and working layer", () => {
    const graph: ExplorerGraph = {
      domains: [{ id: "d", label: "D" }],
      nodes: [node("a", "d"), node("b", "d", { state: "target" }), node("c", "d", { layer: "working", kind: "working" })],
      edges: [],
      truncated: false,
    };
    const { colors, legend } = coloring(graph, graph, "state");
    expect(legend.map((entry) => entry.label)).toEqual(["Baseline", "Target", "Working layer"]);
    expect(colors.get("a")).toEqual(legend[0]?.color);
    expect(colors.get("b")).toEqual(legend[1]?.color);
    expect(colors.get("c")).toBe("muted");
  });

  // covers: AC-054.5
  it("AC-054.5 colors by low confidence from the edges that are shown", () => {
    const graph: ExplorerGraph = {
      domains: [{ id: "d", label: "D" }],
      nodes: [node("a", "d"), node("b", "d"), node("c", "d")],
      edges: [
        {
          id: "e",
          from: "a",
          to: "b",
          relation: "USES",
          term: "serving",
          layer: "core",
          state: "baseline",
          confidence: 0.6,
          status: "proposed",
          validFrom: null,
          validTo: null,
        },
      ],
      truncated: false,
      lowConfidence: 0.7,
    };
    // FEAT-070: the default minimum is 0, so nothing is low until the workspace sets one.
    expect(LOW_CONFIDENCE).toBe(0);
    const shown = coloring(graph, graph, "confidence");
    expect(shown.colors.get("a")).toEqual(shown.colors.get("b"));
    expect(shown.colors.get("a")).not.toEqual(shown.colors.get("c"));
    expect(shown.legend).toHaveLength(2);
    const hidden = coloring(graph, { ...graph, edges: [] }, "confidence");
    expect(hidden.legend).toHaveLength(1);
  });

  it("repeats the theme's chart colors when domains outnumber them (D34)", () => {
    const graph = graphWithDomains(9);
    const { legend } = coloring(graph, graph, "domain");
    expect(legend).toHaveLength(9);
    const palette = ["#111111", "#222222", "#333333"];
    expect(tokenColor(legend[0]!.color, palette, "#999999")).toBe(tokenColor(legend[3]!.color, palette, "#999999"));
    expect(tokenCss(legend[0]!.color)).toBe(tokenCss(legend[6]!.color));
    expect(tokenColor("muted", palette, "#999999")).toBe("#999999");
  });
});

describe("Labels", () => {
  // covers: AC-054.6
  it("AC-054.6 automatic labels name only the most connected nodes when nothing is selected", () => {
    const labeled = labeledNodes(FIXTURE, "auto", null, null);
    expect(labeled.size).toBeGreaterThan(0);
    expect(labeled.size).toBeLessThanOrEqual(AUTO_LABEL_MAX);
    expect(labeled.size).toBeLessThan(FIXTURE.nodes.length);
    const degree = degrees(FIXTURE.edges);
    const lowestLabeled = Math.min(...[...labeled].map((id) => degree.get(id) ?? 0));
    const highestOther = Math.max(...FIXTURE.nodes.filter((item) => !labeled.has(item.id)).map((item) => degree.get(item.id) ?? 0));
    expect(lowestLabeled).toBeGreaterThanOrEqual(highestOther);
  });

  it("automatic labels follow the selection once there is one", () => {
    const state = { ...initialExplorerState(LEDGER_ID) };
    const focus = emphasis(FIXTURE, state);
    const labeled = labeledNodes(FIXTURE, "auto", focus, LEDGER_ID);
    expect(labeled.has(LEDGER_ID)).toBe(true);
    for (const id of labeled) expect(focus?.nodes.has(id)).toBe(true);
  });

  it("labels every node or none", () => {
    expect(labeledNodes(FIXTURE, "all", null, null).size).toBe(FIXTURE.nodes.length);
    expect(labeledNodes(FIXTURE, "off", null, LEDGER_ID).size).toBe(0);
  });
});
