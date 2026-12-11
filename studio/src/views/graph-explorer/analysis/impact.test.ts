import { describe, expect, it, vi } from "vitest";
import type { ExplorerGraph, ExplorerNode } from "../graph.ts";
import { FIXTURE, GATEWAY_ID } from "../fixture.ts";
import { explorerReducer, initialExplorerState, type ExplorerAction, type ExplorerState } from "../state.ts";
import { caidImpact, impactHighlight, NONE_AFFECTED, readImpactHits, requestImpact, sampleImpact, type ImpactSource } from "./impact.ts";

const BODY = {
  rows: [
    { term: "serving", travel: "source-to-target", id: "APP-00000000-0002", title: "Web Banking", distance: 2, via: "APP-00000000-0001", relation: "SERVES", edge_id: "E2" },
    { term: "serving", travel: "source-to-target", id: "APP-00000000-0001", title: "Payments Gateway", distance: 1, via: "APP-00000000-0000", relation: "SERVES", edge_id: "E1" },
    { title: "no id" },
  ],
};

const LEDGER: ExplorerNode = {
  id: "APP-00000000-0000",
  title: "Ledger Service",
  kind: "entity",
  layer: "core",
  type: "Application",
  domain: "systems",
  state: "baseline",
};

const SMALL: ExplorerGraph = { domains: [], nodes: [LEDGER], edges: [], truncated: false };

async function run(source: ImpactSource, node = LEDGER, graph = SMALL): Promise<ExplorerState> {
  let state = initialExplorerState(node.id);
  const dispatch = (action: ExplorerAction) => {
    state = explorerReducer(state, action);
  };
  await requestImpact({ graph, visible: graph, state, dispatch, impact: source }, node);
  return state;
}

describe("Impact (FEAT-056)", () => {
  it("asks caid's impact query for dependents, target elements included", async () => {
    const call = vi.fn(async () => BODY);
    const hits = await caidImpact(call)(LEDGER.id);
    expect(call).toHaveBeenCalledWith("POST", "/graph/query", {
      name: "impact",
      params: { node_id: LEDGER.id, direction: "dependents", include_target: true },
    });
    expect(hits.map((hit) => hit.id)).toEqual(["APP-00000000-0002", "APP-00000000-0001"]);
    expect(readImpactHits({})).toEqual([]);
  });

  it("AC-056.4: highlights and counts the nodes caid returns", async () => {
    const state = await run(async () => readImpactHits(BODY));
    expect(state.highlight?.kind).toBe("impact");
    expect(state.highlight?.anchor).toBe(LEDGER.id);
    expect(state.highlight?.nodes).toEqual([LEDGER.id, "APP-00000000-0001", "APP-00000000-0002"]);
    expect(state.highlight?.edges).toEqual(["E1", "E2"]);
    expect(state.highlight?.label).toBe("Impact of Ledger Service · 2 affected");
    expect(state.highlight?.rows?.[1]?.text).toBe("2 · APP-00000000-0002 Web Banking · SERVES Payments Gateway");
    expect(state.analysis.pending).toBeNull();
  });

  it("AC-056.5: says that none are affected when nothing depends on the node", async () => {
    const state = await run(async () => []);
    expect(state.highlight).toBeNull();
    expect(state.analysis.message?.text).toBe(NONE_AFFECTED("Ledger Service"));
  });

  it("says why when caid's query fails, and highlights nothing", async () => {
    const state = await run(async () => {
      throw new Error("caid is down");
    });
    expect(state.highlight).toBeNull();
    expect(state.analysis.message?.text).toBe("The impact query failed. caid is down");
  });

  it("walks the sample graph by caid's default rules", async () => {
    const gateway = FIXTURE.nodes.find((node) => node.id === GATEWAY_ID)!;
    const hits = await sampleImpact(FIXTURE)(GATEWAY_ID);
    expect(hits.length).toBeGreaterThan(0);
    expect(new Set(hits.map((hit) => hit.id)).size).toBe(hits.length);
    expect(hits.every((hit) => hit.distance >= 1 && hit.distance <= 3)).toBe(true);
    const highlight = impactHighlight(FIXTURE, gateway, hits);
    const edges = new Set(FIXTURE.edges.map((edge) => edge.id));
    expect(highlight.edges.every((id) => edges.has(id))).toBe(true);
  });
});
