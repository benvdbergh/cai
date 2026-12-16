import ELK from "elkjs/lib/elk.bundled.js";
import { describe, expect, it, vi } from "vitest";
import type { FlatNode } from "./elk-layout.ts";
import type { ElkEngine } from "./layout-worker.ts";
import { createLayoutService, type ElkRuntime } from "./service.ts";

// The bundled main-thread ELK.js stands in for the worker in tests only; the webview has no main-thread ELK.js.

const NODES: FlatNode[] = [
  { id: "a", width: 100, height: 40 },
  { id: "b", width: 100, height: 40 },
  { id: "c", width: 100, height: 40 },
];
const EDGES = [
  { id: "a-b", source: "a", target: "b" },
  { id: "a-c", source: "a", target: "c" },
];

const working = (): ElkEngine => new ELK();
const broken = (): ElkEngine => ({ layout: () => Promise.reject(new Error("The layout worker stopped.")) });

function runtime(worker: () => Promise<ElkEngine>) {
  const r: ElkRuntime = { worker: vi.fn(worker) };
  return { runtime: r, load: vi.fn(async () => r) };
}

describe("layout service", () => {
  // covers: AC-062.16
  it("AC-062.16 lays out a pair, a fan, a row and a grid without loading ELK.js", async () => {
    const { load } = runtime(async () => working());
    const service = createLayoutService(load);

    for (const kind of ["pair", "fan", "row", "grid"] as const) {
      const result = await service.layout({ kind, nodes: NODES, edges: EDGES });
      expect([result.ran, result.failed, result.nodes.map((n) => n.id)]).toEqual(["fixed", false, ["a", "b", "c"]]);
    }
    expect(load).not.toHaveBeenCalled();
  });

  it("places a fan's hub to the left of its spokes, centered on them", async () => {
    const service = createLayoutService(async () => ({ worker: async () => working() }));
    const { nodes } = await service.layout({ kind: "fan", nodes: NODES, edges: EDGES });
    const [hub, b, c] = nodes;
    expect(hub!.position.x).toBeLessThan(b!.position.x);
    expect(b!.position.x).toBe(c!.position.x);
    expect(hub!.position.y).toBeGreaterThan(b!.position.y);
    expect(hub!.position.y).toBeLessThan(c!.position.y);
  });

  // covers: AC-062.17
  it("AC-062.17 runs an ELK.js layout in the worker, loading ELK.js once", async () => {
    const { runtime: r, load } = runtime(async () => working());
    const service = createLayoutService(load);

    const first = await service.layout({ kind: "layered", nodes: NODES, edges: EDGES });
    await service.layout({ kind: "mrtree", nodes: NODES, edges: EDGES, direction: "DOWN" });

    expect([first.ran, first.failed]).toEqual(["worker", false]);
    expect(first.nodes[0]!.position.x).toBeLessThan(first.nodes[1]!.position.x);
    expect(load).toHaveBeenCalledTimes(1);
    expect(r.worker).toHaveBeenCalledTimes(1);
  });

  // covers: AC-062.18
  it("AC-062.18 shows a grid and says so when the worker cannot start, with no main-thread layout", async () => {
    const { load } = runtime(() => Promise.reject(new Error("Refused to create a worker")));
    const result = await createLayoutService(load).layout({ kind: "box", nodes: NODES, edges: EDGES });
    expect([result.ran, result.failed]).toEqual(["grid", true]);
    expect(result.nodes.map((n) => n.id)).toEqual(["a", "b", "c"]);
  });

  // covers: AC-062.18
  it("AC-062.18 starts a new worker for the next layout after a worker fails", async () => {
    const { runtime: r, load } = runtime(vi.fn<() => Promise<ElkEngine>>().mockRejectedValueOnce(new Error("Refused to create a worker")).mockResolvedValue(working()));
    const service = createLayoutService(load);

    const first = await service.layout({ kind: "layered", nodes: NODES, edges: EDGES });
    const second = await service.layout({ kind: "layered", nodes: NODES, edges: EDGES });

    expect([first.ran, second.ran]).toEqual(["grid", "worker"]);
    expect(r.worker).toHaveBeenCalledTimes(2);
  });

  // covers: AC-062.19
  it("AC-062.19 shows a grid and says so when the worker stops during a layout", async () => {
    const { load } = runtime(async () => broken());
    const result = await createLayoutService(load).layout({ kind: "layered", nodes: NODES, edges: EDGES });
    expect([result.ran, result.failed]).toEqual(["grid", true]);
    expect(new Set(result.nodes.map((n) => `${n.position.x},${n.position.y}`)).size).toBe(3);
  });
});
