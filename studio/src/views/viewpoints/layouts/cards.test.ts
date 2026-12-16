import ELK from "elkjs/lib/elk.bundled.js";
import { describe, expect, it } from "vitest";
import { CARD_SIZE, createLayoutService, lineText } from "../../../graph/index.ts";
import { fixtureBundle } from "../fixture.ts";
import { emptyDiagram, scopeRows } from "../model.ts";
import type { DiagramEdit, Viewpoint, ViewpointBundle } from "../types.ts";
import { diagramCards, graphCards, localDetail, treeCards } from "./cards.ts";

// The bundled main-thread ELK.js stands in for the webview's worker build.
const elk = createLayoutService(async () => ({ worker: async () => new ELK(), main: async () => new ELK() }));

const bundle: ViewpointBundle = structuredClone(fixtureBundle);
const byId = (id: string): Viewpoint => bundle.viewpoints.find((vp) => vp.id === id)!;
const payments = byId("payments-dependency-graph");

async function placed(nodes: { id: string }[], edges: { id: string; from: string; to: string }[], kind: "mrtree" | "layered", columns?: Map<string, number>) {
  const result = await elk.layout({
    kind,
    direction: kind === "mrtree" ? "DOWN" : "RIGHT",
    nodes: nodes.map((node) => ({ id: node.id, ...CARD_SIZE.full, ...(columns ? { partition: columns.get(node.id)! } : {}) })),
    edges: columns ? [] : edges.map((edge) => ({ id: edge.id, source: edge.from, target: edge.to })),
  });
  return new Map(result.nodes.map((node) => [node.id, node.position]));
}

describe("viewpoint cards", () => {
  it("AC-067.1 lays the tree out with each parent above its children", async () => {
    const vp: Viewpoint = { ...byId("portfolio-dashboard"), state: "both" };
    const cards = treeCards(vp, bundle);
    expect(cards.edges.map((edge) => `${edge.from}>${edge.to}`)).toContain("PR-0002>CA-0014");

    const at = await placed(cards.nodes, cards.edges, "mrtree");

    for (const edge of cards.edges) expect(at.get(edge.from)!.y).toBeLessThan(at.get(edge.to)!.y);
  });

  it("AC-067.2 keeps every element of a large scope in the graph", () => {
    const many: ViewpointBundle = {
      ...bundle,
      nodes: [
        ...bundle.nodes,
        ...Array.from({ length: 30 }, (_, i) => ({
          id: `AP-${1000 + i}`,
          name: `App ${i}`,
          type: "Application",
          domain: "systems",
          parent: "",
          state: "baseline" as const,
          layer: "core" as const,
          status: "active",
        })),
      ],
    };
    const vp: Viewpoint = { ...payments, layout: "graph" };

    const cards = graphCards(vp, many);

    expect(cards.nodes.length).toBe(scopeRows(vp, many).length);
    expect(cards.nodes.length).toBeGreaterThan(30);
  });

  it("AC-067.3 puts each domain's elements in one column, in the model's domain order", async () => {
    const vp: Viewpoint = { ...payments, domains: ["portfolio", "systems"], types: ["Capability", "Application"], where: "" };
    const cards = diagramCards(vp, bundle, emptyDiagram(), scopeRows(vp, bundle));

    const at = await placed(cards.nodes, cards.edges, "layered", cards.columns);

    const xs = (domain: string) => new Set(cards.nodes.filter((node) => node.domain === domain).map((node) => at.get(node.id)!.x));
    expect(xs("portfolio").size).toBe(1);
    expect(xs("systems").size).toBe(1);
    expect([...xs("portfolio")][0]!).toBeLessThan([...xs("systems")][0]!);
  });

  it("AC-067.7 gives a staged add, rename, retire and relation their change tone until applied", () => {
    const staged: DiagramEdit = {
      ...emptyDiagram(),
      added: [{ id: "NEW-01", name: "New Platform", type: "Platform", domain: "systems", state: "baseline", applied: false }],
      addedEdges: [{ from: "AP-0021", to: "AP-0044", relation: "DEPENDS_ON", term: "serving", applied: false }],
      renames: [{ id: "AP-0044", from: "Fraud Scoring", to: "Fraud Engine", applied: false }],
      retired: [{ id: "AP-0096", name: "FX Module", applied: false }],
    };
    const rows = scopeRows(payments, bundle);
    const tone = (cards: ReturnType<typeof diagramCards>, id: string) => cards.nodes.find((node) => node.id === id)?.change;

    const before = diagramCards(payments, bundle, staged, rows);
    expect([tone(before, "NEW-01"), tone(before, "AP-0044"), tone(before, "AP-0096")]).toEqual(["added", "changed", "removed"]);
    const stagedEdge = before.edges.find((edge) => edge.id.startsWith("new:"));
    expect(stagedEdge).toMatchObject({ change: "added" });
    expect(lineText(stagedEdge!, true)).toBe("DEPENDS_ON · added");

    const applied: DiagramEdit = {
      ...staged,
      added: staged.added.map((node) => ({ ...node, applied: true })),
      addedEdges: staged.addedEdges.map((edge) => ({ ...edge, applied: true })),
      renames: staged.renames.map((item) => ({ ...item, applied: true })),
      retired: staged.retired.map((item) => ({ ...item, applied: true })),
    };
    const after = diagramCards(payments, bundle, applied, rows);
    expect([tone(after, "NEW-01"), tone(after, "AP-0044")]).toEqual([undefined, undefined]);
    expect(after.nodes.find((node) => node.id === "AP-0044")?.title).toBe("Fraud Engine");
    expect(after.nodes.some((node) => node.id === "AP-0096")).toBe(false);
    expect(after.edges.find((edge) => edge.id.startsWith("new:"))).not.toHaveProperty("change");
    expect(after.edges.find((edge) => edge.id.startsWith("new:"))).not.toHaveProperty("note");
  });

  it("AC-067.10 shows the type label, the name and the domain as text", () => {
    const cards = diagramCards(payments, bundle, emptyDiagram(), scopeRows(payments, bundle));

    expect(cards.nodes.find((node) => node.id === "AP-0017")).toMatchObject({
      title: "Payments Gateway",
      typeLabel: "Application",
      domainTitle: "Systems and applications",
    });
  });

  it("AC-067.12 reads a staged element's staged values and its drawn edges for the detail panel", () => {
    const staged: DiagramEdit = {
      ...emptyDiagram(),
      added: [{ id: "NEW-01", name: "New Platform", type: "Platform", domain: "systems", state: "target", applied: false }],
      addedEdges: [{ from: "AP-0017", to: "NEW-01", relation: "RUNS_ON", term: "", applied: false }],
    };
    const cards = diagramCards(payments, bundle, staged, scopeRows(payments, bundle));

    const detail = localDetail("NEW-01", cards);

    expect(detail?.node).toMatchObject({ title: "New Platform", typeLabel: "Platform", state: "target", change: "added" });
    expect(detail?.edges.map((edge) => [edge.direction, edge.other.title])).toEqual([["in", "Payments Gateway"]]);
    expect(localDetail("AP-4040", cards)).toBeNull();
  });
});
