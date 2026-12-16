import { describe, expect, it } from "vitest";
import type { LayoutRequest, LayoutService } from "../../graph/index.ts";
import { hierarchyLayout, hierarchyLayoutKind } from "./hierarchy-layout.ts";

const card = (id: string) => ({ id, width: 220, height: 78 });

/** Stands in for ELK.js: places the tree in a column, so the test sees where the grid goes. */
function column(): { service: LayoutService; requests: LayoutRequest[] } {
  const requests: LayoutRequest[] = [];
  return {
    requests,
    service: {
      async layout(request) {
        requests.push(request);
        return { nodes: request.nodes.map((node, i) => ({ id: node.id, position: { x: 0, y: i * 100 }, width: node.width, height: node.height })), ran: "worker", failed: false };
      },
    },
  };
}

describe("hierarchy layout (FEAT-066)", () => {
  it("AC-066.7 uses the ELK.js tree layout for a tree, and AC-066.8 the layered layout when an element has two parents", () => {
    expect(hierarchyLayoutKind([{ child: "b" }, { child: "c" }])).toBe("mrtree");
    expect(hierarchyLayoutKind([{ child: "c" }, { child: "c" }])).toBe("layered");
  });

  it("AC-066.9 puts the elements with no hierarchy edge in a grid below the tree, not in one wide row", async () => {
    const { service, requests } = column();
    const loose = Array.from({ length: 9 }, (_, i) => card(`L${i}`));
    const result = await hierarchyLayout(service).layout({
      kind: "mrtree",
      direction: "DOWN",
      nodes: [card("root"), ...loose, card("child")],
      edges: [{ id: "root>child", source: "root", target: "child" }],
    });
    expect(requests[0]?.nodes.map((node) => node.id)).toEqual(["root", "child"]);
    expect(result.nodes.map((node) => node.id)).toEqual(["root", ...loose.map((node) => node.id), "child"]);
    const treeBottom = 100 + 78;
    const grid = result.nodes.filter((node) => node.id.startsWith("L"));
    expect(grid.every((node) => node.position.y > treeBottom)).toBe(true);
    expect(new Set(grid.map((node) => node.position.y)).size).toBe(3);
  });

  it("lays out a domain with no hierarchy edge as a grid without ELK.js", async () => {
    const { service, requests } = column();
    const result = await hierarchyLayout(service).layout({ kind: "mrtree", nodes: [card("a"), card("b"), card("c"), card("d")], edges: [] });
    expect(requests).toHaveLength(0);
    expect(new Set(result.nodes.map((node) => node.position.y)).size).toBe(2);
  });
});
