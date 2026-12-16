import { describe, expect, it } from "vitest";
import type { ExplorerEdge, ExplorerNode } from "../graph.ts";
import {
  cssColor,
  DIMMED_NODE_OPACITY,
  domainColor,
  edgeAppearance,
  nodeAppearance,
  nodeShape,
  nodeSize,
} from "./appearance.ts";

const entity: ExplorerNode = {
  id: "APP-00000000-0001",
  title: "A",
  kind: "entity",
  layer: "core",
  type: "Application",
  domain: "systems",
  state: "baseline",
};
const edge: ExplorerEdge = {
  id: "EDG-00000000-0001",
  from: "a",
  to: "b",
  relation: "DEPENDS_ON",
  term: "serving",
  layer: "core",
  state: "baseline",
  confidence: 0.9,
  status: "confirmed",
  validFrom: null,
  validTo: null,
};

describe("Node and edge appearance", () => {
  // covers: AC-045.17
  it("AC-045.17 tells kinds and target elements apart by shape and outline, not color", () => {
    const color = "#123456";
    const look = (node: ExplorerNode) => nodeAppearance(node, { degree: 2, color, emphasis: null });
    expect(look(entity).shape).toBe("sphere");
    expect(look({ ...entity, kind: "note" }).shape).toBe("box");
    expect(look({ ...entity, kind: "working", layer: "working" }).shape).toBe("box");
    expect(look({ ...entity, kind: "source" }).shape).toBe("octahedron");
    expect(look(entity).outline).toBe("none");
    expect(look({ ...entity, state: "target" }).outline).toBe("dashed");
    // Same color in every case: shape and outline carry the difference.
    expect(new Set([look(entity), look({ ...entity, state: "target" })].map((x) => x.color)).size).toBe(1);
    expect(nodeShape("entity")).not.toBe(nodeShape("source"));
  });

  // covers: AC-062.11
  it("AC-062.11 draws proposed and target edges dashed, and a weak current edge solid", () => {
    expect(edgeAppearance(edge, null).dashed).toBe(false);
    expect(edgeAppearance({ ...edge, confidence: 0.2 }, null).dashed).toBe(false);
    expect(edgeAppearance({ ...edge, status: "proposed" }, null).dashed).toBe(true);
    expect(edgeAppearance({ ...edge, state: "target" }, null).dashed).toBe(true);
  });

  // covers: AC-062.5, AC-062.6
  it("AC-062.5 AC-062.6 uses the shared shape per kind and a dashed ring for a target element", () => {
    expect(["entity", "note", "working", "source"].map((kind) => nodeShape(kind as ExplorerNode["kind"]))).toEqual(["sphere", "box", "box", "octahedron"]);
    expect(nodeAppearance({ ...entity, state: "target" }, { degree: 1, color: "#fff", emphasis: null }).outline).toBe("dashed");
  });

  it("shows the number of edges through size", () => {
    expect(nodeSize(9)).toBeGreaterThan(nodeSize(1));
  });

  // covers: AC-045.16
  it("AC-045.16 dims what is not emphasized", () => {
    const emphasis = { nodes: new Set(["other"]), edges: new Set<string>() };
    expect(nodeAppearance(entity, { degree: 1, color: "#fff", emphasis }).opacity).toBe(DIMMED_NODE_OPACITY);
    expect(edgeAppearance(edge, { nodes: new Set(), edges: new Set([edge.id]) }).highlighted).toBe(true);
  });

  it("repeats theme colors when domains outnumber them", () => {
    const palette = ["#a", "#b", "#c"];
    expect(domainColor(0, palette)).toBe("#a");
    expect(domainColor(4, palette)).toBe("#b");
  });

  it("reads theme colors for Three.js", () => {
    expect(cssColor(" #11223344 ")).toBe("#112233");
    expect(cssColor("#1234")).toBe("#123");
    expect(cssColor("rgb(1, 2, 3)")).toBe("rgb(1, 2, 3)");
    expect(cssColor("")).toBeNull();
  });
});
