import { describe, expect, it } from "vitest";
import type { EntityNode } from "./model.ts";
import { BOX_H, BOX_W, fitTransform, GAP_Y, layoutOrgChart, MAX_SCALE, MIN_SCALE } from "./org-layout.ts";

function unit(id: string, parentId = "", state: "baseline" | "target" = "baseline"): EntityNode {
  return {
    id,
    domain: "organization",
    title: id,
    type: "OrgUnit",
    label: "Organizational unit",
    parentId,
    state,
    folder: "",
    expectedFolder: "",
    body: [],
    retired: false,
  };
}

describe("org-layout", () => {
  it("centers a parent over its children and emits orthogonal connectors", () => {
    const nodes = [
      unit("OU-00000001-0000"),
      unit("OU-00000002-0000", "OU-00000001-0000"),
      unit("OU-00000003-0000", "OU-00000001-0000"),
    ];
    const layout = layoutOrgChart(nodes, new Set());
    expect(layout.boxes).toHaveLength(3);
    const root = layout.boxes.find((b) => b.node.id === "OU-00000001-0000")!;
    const left = layout.boxes.find((b) => b.node.id === "OU-00000002-0000")!;
    const right = layout.boxes.find((b) => b.node.id === "OU-00000003-0000")!;

    expect(root.x).toBe((left.x + right.x) / 2);
    expect(left.y).toBe(root.y + BOX_H + GAP_Y);
    expect(right.y).toBe(left.y);
    expect(root.childCount).toBe(2);
    expect(layout.connectors).toHaveLength(2);
    expect(layout.connectors[0]?.d).toContain(`M ${root.x + BOX_W / 2} ${root.y + BOX_H}`);
  });

  it("hides descendants and their connectors when a branch is folded", () => {
    const nodes = [
      unit("OU-00000001-0000"),
      unit("OU-00000002-0000", "OU-00000001-0000"),
      unit("OU-00000003-0000", "OU-00000002-0000"),
    ];
    const layout = layoutOrgChart(nodes, new Set(["OU-00000001-0000"]));
    expect(layout.boxes.map((b) => b.node.id)).toEqual(["OU-00000001-0000"]);
    expect(layout.boxes[0]?.folded).toBe(true);
    expect(layout.boxes[0]?.childCount).toBe(1);
    expect(layout.connectors).toHaveLength(0);
  });

  it("marks connectors to target nodes as target", () => {
    const nodes = [
      unit("OU-00000001-0000"),
      unit("OU-00000002-0000", "OU-00000001-0000", "target"),
    ];
    const layout = layoutOrgChart(nodes, new Set());
    expect(layout.connectors[0]?.target).toBe(true);
  });

  it("arranges a flat forest of many rootless units in a multi-row grid", () => {
    const nodes = Array.from({ length: 9 }, (_, i) => unit(`OU-0000000${i + 1}-0000`));
    const layout = layoutOrgChart(nodes, new Set());
    expect(layout.boxes).toHaveLength(9);
    expect(layout.connectors).toHaveLength(0);
    const ys = new Set(layout.boxes.map((b) => b.y));
    expect(ys.size).toBeGreaterThan(1);
  });

  it("handles cyclic parent links without recursing infinitely", () => {
    const nodes = [
      unit("OU-00000001-0000", "OU-00000002-0000"),
      unit("OU-00000002-0000", "OU-00000001-0000"),
    ];
    const layout = layoutOrgChart(nodes, new Set());
    expect(layout.boxes).toHaveLength(2);
  });

  it("fits a wide chart within viewport bounds and clamps scale", () => {
    const fit = fitTransform(2000, 400, 800, 600);
    expect(fit.scale).toBeGreaterThanOrEqual(MIN_SCALE);
    expect(fit.scale).toBeLessThanOrEqual(1);
    expect(fit.x).toBeGreaterThanOrEqual(0);
    expect(fitTransform(100, 100, 800, 600).scale).toBeLessThanOrEqual(MAX_SCALE);
  });
});
