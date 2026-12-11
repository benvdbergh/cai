import { describe, expect, it } from "vitest";
import { FIXTURE, GATEWAY_ID, LEDGER_ID } from "./fixture.ts";
import { degrees, directNeighbors, isCoreId, nodeIndex } from "./graph.ts";

describe("Graph explorer data contract", () => {
  // covers: AC-045.7
  it("AC-045.7 shows core IDs as a prefix, eight hex digits and four hex digits", () => {
    expect(isCoreId("XYZ-a1b2c3d4-e5f6")).toBe(true);
    expect(isCoreId("AP-0021")).toBe(false);
    expect(isCoreId("XYZ-a1b2c3d4")).toBe(false);
    expect(isCoreId("XYZ-A1B2C3D4-E5F6")).toBe(false);
    for (const node of FIXTURE.nodes) expect(isCoreId(node.id), node.id).toBe(true);
  });

  it("finds a node's direct neighbors and the edges between them", () => {
    const around = directNeighbors(FIXTURE.edges, LEDGER_ID);
    expect(around.nodes.has(LEDGER_ID)).toBe(true);
    expect(around.nodes.has(GATEWAY_ID)).toBe(true);
    for (const id of around.edges) {
      const edge = FIXTURE.edges.find((item) => item.id === id);
      expect(edge && (edge.from === LEDGER_ID || edge.to === LEDGER_ID)).toBe(true);
    }
  });

  it("counts edges per node", () => {
    const count = degrees(FIXTURE.edges);
    expect(count.get(LEDGER_ID)).toBe(FIXTURE.edges.filter((e) => e.from === LEDGER_ID || e.to === LEDGER_ID).length);
    expect(nodeIndex(FIXTURE).get(LEDGER_ID)?.title).toBe("Ledger Service");
  });
});
