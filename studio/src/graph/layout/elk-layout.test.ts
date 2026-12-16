import ELK from "elkjs/lib/elk.bundled.js";
import { describe, expect, it } from "vitest";
import { elkLayout, type FlatNode } from "./elk-layout.ts";

// The bundled main-thread ELK.js is test-only: the webview loads the worker build (layout-worker.ts).
const OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.hierarchyHandling": "INCLUDE_CHILDREN",
};

describe("elkLayout", () => {
  it("places children inside their parent, relative to it, and keeps input order", async () => {
    const nodes: FlatNode[] = [
      { id: "group", width: 10, height: 10 },
      { id: "a", parentId: "group", width: 80, height: 40 },
      { id: "b", parentId: "group", width: 80, height: 40 },
      { id: "outside", width: 80, height: 40 },
    ];
    const edges = [
      { id: "a-b", source: "a", target: "b" },
      { id: "b-outside", source: "b", target: "outside" },
    ];

    const placed = await elkLayout(new ELK(), nodes, edges, OPTIONS);

    expect(placed.map((node) => node.id)).toEqual(["group", "a", "b", "outside"]);
    const [group, a, b, outside] = placed;
    for (const child of [a!, b!]) {
      expect(child.position.x).toBeGreaterThanOrEqual(0);
      expect(child.position.y).toBeGreaterThanOrEqual(0);
      expect(child.position.x + child.width).toBeLessThanOrEqual(group!.width);
      expect(child.position.y + child.height).toBeLessThanOrEqual(group!.height);
    }
    expect(a!.position.x).toBeLessThan(b!.position.x);
    expect(outside!.position.x).toBeGreaterThanOrEqual(group!.position.x + group!.width);
  });

  it("puts each partition in its own column, in partition order", async () => {
    const nodes: FlatNode[] = [
      { id: "late", width: 80, height: 40, partition: 1 },
      { id: "a", width: 80, height: 40, partition: 0 },
      { id: "b", width: 80, height: 40, partition: 0 },
    ];

    const [late, a, b] = await elkLayout(new ELK(), nodes, [], { ...OPTIONS, "elk.algorithm": "layered" });

    expect(a!.position.x).toBe(b!.position.x);
    expect(a!.position.y).not.toBe(b!.position.y);
    expect(late!.position.x).toBeGreaterThan(a!.position.x);
  });

  it("rejects a node whose parent is missing", async () => {
    await expect(elkLayout(new ELK(), [{ id: "a", parentId: "nope", width: 1, height: 1 }], [], OPTIONS)).rejects.toThrow(
      "missing parent nope",
    );
  });
});
