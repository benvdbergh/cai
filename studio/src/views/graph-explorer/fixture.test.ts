import { describe, expect, it } from "vitest";
import { FIXTURE } from "./fixture.ts";

describe("Graph explorer sample graph", () => {
  it("is big enough to look like a graph, over several domains", () => {
    expect(FIXTURE.nodes.length).toBeGreaterThanOrEqual(90);
    expect(FIXTURE.domains.length).toBeGreaterThanOrEqual(5);
    for (const domain of FIXTURE.domains) {
      expect(FIXTURE.nodes.some((node) => node.domain === domain.id), domain.id).toBe(true);
    }
  });

  it("has every kind and state so shapes and outlines show", () => {
    const kinds = new Set(FIXTURE.nodes.map((node) => node.kind));
    expect([...kinds].sort()).toEqual(["entity", "note", "source", "working"]);
    expect(FIXTURE.nodes.some((node) => node.state === "target")).toBe(true);
    expect(FIXTURE.edges.some((edge) => edge.status === "proposed")).toBe(true);
  });

  it("has unique IDs and no dangling edges", () => {
    const ids = new Set(FIXTURE.nodes.map((node) => node.id));
    expect(ids.size).toBe(FIXTURE.nodes.length);
    expect(new Set(FIXTURE.edges.map((edge) => edge.id)).size).toBe(FIXTURE.edges.length);
    for (const edge of FIXTURE.edges) {
      expect(ids.has(edge.from) && ids.has(edge.to), edge.id).toBe(true);
    }
    expect(FIXTURE.truncated).toBe(false);
  });
});
