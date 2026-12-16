// FEAT-059 and FEAT-064 review item panel: the change set for each kind, and the change graph in the view.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFlowGlobals } from "../../graph/change/test-env.ts";
import { NO_ID_YET, OPEN_IN_EXPLORER_LABEL, PANEL_LABEL, PROPOSED_PANEL_LABEL, readModelLabels, type ChangeSet } from "../../graph/index.ts";
import { FIXTURE_ITEMS, type ReviewItem } from "./fixture.ts";
import { ago, panelFor, type PanelContext } from "./panel.ts";
import { BACK_TO_ITEM, View, type ReviewCaller } from "./View.tsx";
import { HIDE_CONTEXT, SHOW_CONTEXT } from "./ChangePanel.tsx";

useFlowGlobals();
afterEach(cleanup);

const ctx: PanelContext = { trusted: 0.7, floor: 0.4, typeDomains: { ProcessStep: "processes" }, chosenDomain: "", now: new Date("2026-12-14T12:00:00Z") };
const byId = (id: string): ReviewItem => FIXTURE_ITEMS.find((item) => item.id === id)!;

/** What the change graph draws, in words: each node and each edge with its tone. */
function drawn(change: ChangeSet) {
  const title = (id: string) => change.nodes.find((node) => node.id === id)?.title ?? id;
  return {
    nodes: change.nodes.map((node) => `${node.title} · ${node.typeLabel} · ${node.domainTitle} · ${node.change}`),
    edges: change.edges.map((edge) => `${title(edge.from)} ${edge.relation} ${title(edge.to)} · ${edge.change}${edge.note ? ` · ${edge.note}` : ""}`),
  };
}

describe("review item panel (FEAT-059)", () => {
  it("draws a new edge as two named nodes joined by an added edge", () => {
    // covers: AC-059.6
    const panel = panelFor(byId("edge:EDG-a1b2c3d4-e5f6"), ctx);
    expect(panel.kindLabel).toBe("New edge");
    expect(panel.title).toBe("Add Payments Gateway DEPENDS_ON Ledger Service");
    expect(drawn(panel.change)).toEqual({
      nodes: ["Payments Gateway · Application · systems · unchanged", "Ledger Service · Platform · systems · unchanged"],
      edges: ["Payments Gateway DEPENDS_ON Ledger Service · added"],
    });
    expect(panel.change.edges[0]).toMatchObject({ status: "proposed", confidence: 0.58 });
    expect(panel.meta).toBe("Proposed by agent: vault scan · 2 days ago");
    expect(panel.confidence).toMatchObject({ value: 0.58, after: 0.58, band: "below minimum" });
    expect(panel.onReject).toEqual(["Kept as rejected; it won't be suggested again"]);
  });

  it("shows a raised edge as the existing edge with its confidence change", () => {
    // covers: AC-059.7
    const panel = panelFor(byId("edge:EDG-9b5380e1-a4c2"), ctx);
    expect(panel.kindLabel).toBe("Edge confidence");
    expect(drawn(panel.change).edges).toEqual(["Ledger Service OWNED_BY Core Payments · changed · 0.45 → 0.58"]);
    expect(panel.confidence).toMatchObject({ previous: 0.45, value: 0.58 });
    expect(panel.chips).toContain("systems → organization");
  });

  it("draws a successor as the retired edge and the new edge from the same node", () => {
    // covers: AC-059.8
    const panel = panelFor(byId("edge:EDG-c3d4e5f6-a7b8"), ctx);
    expect(panel.kindLabel).toBe("Supersede");
    expect(panel.title).toBe("Move Billing engine from VM Cluster A to Kubernetes Prod-EU");
    expect(drawn(panel.change).edges).toEqual(["Billing engine HOSTED_ON VM Cluster A · removed · retires", "Billing engine HOSTED_ON Kubernetes Prod-EU · added"]);
    expect(panel.change.nodes[0]!.title).toBe("Billing engine");
  });

  it("draws a promotion as the working item and a new core node", () => {
    // covers: AC-059.9
    const panel = panelFor(byId("promotion:MEM-b8c9d0e1-f2a3"), ctx);
    expect(panel.kindLabel).toBe("New node");
    expect(drawn(panel.change)).toEqual({
      nodes: ["Settlement runs nightly · Working item · No domain · removed", "Settlement runs nightly · ProcessStep · processes · added"],
      edges: ["Settlement runs nightly promote Settlement runs nightly · added"],
    });
    expect(panel.change.nodes[0]).toMatchObject({ kind: "working", status: "archived" });
    expect(panel.evidenceText).toBe("1 source · needs 2");
    expect(panel.evidenceMet).toBe(false);
  });

  it("draws a merge into the core node and lists the edges that move", () => {
    // covers: AC-059.10
    const panel = panelFor(byId("merge:MEM-c9d0e1f2-a3b4"), ctx);
    expect(drawn(panel.change).edges[0]).toBe("Client portal merge into Customer Portal · changed");
    expect(panel.change.nodes.slice(0, 2).map((node) => node.change)).toEqual(["removed", "changed"]);
    expect(panel.follows).toEqual([{ from: "Client portal", to: "Customer Portal", relation: "uses", other: "Ledger Service" }]);
    expect(panel.confidence?.label).toBe("Similarity");
  });

  it("draws a realization as the same node from target to baseline", () => {
    // covers: AC-059.11
    const panel = panelFor(byId("realization:APP-f2a3b4c5-d6e7"), ctx);
    expect(panel.title).toBe("Mark Fraud scoring as live");
    expect(panel.change.nodes.map((node) => [node.title, node.state, node.ref])).toEqual([
      ["Fraud scoring", "target", "APP-f2a3b4c5-d6e7"],
      ["Fraud scoring", "baseline", "APP-f2a3b4c5-d6e7"],
    ]);
  });

  it("draws a model proposal's new type and relation", () => {
    // covers: AC-059.15
    const panel = panelFor(byId("model:MEM-e1f2a3b4-c5d6"), ctx);
    expect(panel.title).toBe("Add type Partner to markets");
    expect(drawn(panel.change)).toEqual({
      nodes: ["Customer · Type · No domain · unchanged", "Partner · Type · markets · added"],
      edges: ["Customer WORKS_WITH Partner · added · association"],
    });
  });

  it("falls back to node IDs when the item does not name its nodes", () => {
    // covers: AC-059.16
    const bare: ReviewItem = { id: "edge:EDG-1", kind: "edge", target_id: "EDG-1", confidence: 0.5, evidence: [], cross_domain: false, title: null, path: null, proposal: { type: "USES", from: "APP-1", to: "APP-2" } };
    const panel = panelFor(bare, ctx);
    expect(panel.title).toBe("Add APP-1 USES APP-2");
    expect(panel.change.nodes.map((node) => [node.title, node.named, node.ref])).toEqual([
      ["APP-1", false, "APP-1"],
      ["APP-2", false, "APP-2"],
    ]);
    expect(panel.meta).toBeNull();
  });

  it("formats how long ago an item was recorded", () => {
    expect(ago("2026-12-14T11:00:00Z", ctx.now)).toBe("1 hour ago");
    expect(ago(null, ctx.now)).toBeNull();
  });

  it("lets the user pick a candidate domain in the graph and sends it", async () => {
    // covers: AC-059.12, AC-059.13
    const decide = vi.fn(async () => ({ applied: true }));
    const caller: ReviewCaller = { list: async () => [byId("ambiguous:NOTE-a7b8c9d0-e1f2")], decide, domains: async () => ["processes", "portfolio"] };
    render(<View caller={caller} />);
    const portfolio = await screen.findByRole("button", { name: /^candidate to portfolio/ });
    fireEvent.click(portfolio);
    expect(await screen.findByRole("button", { name: /^assign to portfolio, Domain, portfolio, added/ })).toBeTruthy();
    expect(screen.getByText("Domain portfolio written on the note")).toBeTruthy();
    expect(screen.getByRole("meter", { name: /Confidence 0.62 · needs review/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: (v) => v === "Assign domain" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("ambiguous:NOTE-a7b8c9d0-e1f2", { decision: "reassign", domain: "portfolio" }));
  });
});

describe("review change graph (FEAT-064)", () => {
  const modelBody = {
    types: [{ name: "Application", label: "Application", domain: "systems" }],
    domains: [
      { id: "systems", title: "Systems and platforms" },
      { id: "portfolio", title: "Product portfolio" },
    ],
  };
  const labels = readModelLabels(modelBody);

  function flowNode(title: string): HTMLElement {
    const node = [...document.querySelectorAll<HTMLElement>(".react-flow__node")].find((el) => el.getAttribute("aria-label")?.startsWith(title));
    if (!node) throw new Error(`no node ${title}`);
    return node;
  }

  async function show(items: ReviewItem[], extra: Partial<ReviewCaller> = {}, call?: Parameters<typeof View>[0]["call"]) {
    const caller: ReviewCaller = { list: async () => items, decide: async () => ({ applied: true }), domains: async () => ["systems", "portfolio"], labels: async () => labels, ...extra };
    await act(async () => {
      render(<View caller={caller} call={call} />);
    });
    await screen.findByRole("group", { name: "Change graph" });
  }

  it("AC-064.1 draws every queue kind on the 2D canvas with the shared node and edge cards", async () => {
    // covers: AC-064.1
    await show(FIXTURE_ITEMS);
    const rows = [...document.querySelectorAll<HTMLElement>(".review-row")];
    expect(rows).toHaveLength(FIXTURE_ITEMS.length);
    let edgeCards = 0;
    for (const row of rows) {
      fireEvent.click(row);
      const figure = await screen.findByRole("figure");
      expect(figure.querySelectorAll(".react-flow__node .cai-node-card").length).toBeGreaterThan(0);
      edgeCards += figure.querySelectorAll(".cai-edge-card").length;
      expect(figure.getAttribute("aria-label")).toMatch(/^Change: /);
      expect(screen.getByRole("list", { name: "Shapes and lines" })).toBeTruthy();
    }
    expect(edgeCards).toBe(FIXTURE_ITEMS.reduce((sum, item) => sum + panelFor(item, ctx).change.edges.length, 0));
    expect(document.querySelector(".rq-pair, .rq-fan, .rq-nodes")).toBeNull();
  });

  it("AC-064.3 draws each edge that a merge moves to the core node, and still lists it", () => {
    // covers: AC-064.3
    const item = byId("merge:MEM-c9d0e1f2-a3b4");
    const two: ReviewItem = { ...item, follows: [...item.follows!, { id: "EDG-in", relation: "SERVES", direction: "in", other: "SRV-b2c3d4e5-f6a7" }] };
    const panel = panelFor(two, ctx);
    expect(drawn(panel.change).edges).toEqual([
      "Client portal merge into Customer Portal · changed",
      "Customer Portal uses Ledger Service · added · moves from Client portal",
      "Ledger Service SERVES Customer Portal · added · moves from Client portal",
    ]);
    expect(panel.follows).toHaveLength(2);
  });

  it("AC-064.4 draws both relations and every new type of a model proposal", () => {
    // covers: AC-064.4
    const item: ReviewItem = {
      ...byId("model:MEM-e1f2a3b4-c5d6"),
      proposal: {
        id: "proposal-2",
        types: [
          { action: "add", name: "Partner", domain: "markets" },
          { action: "add", name: "Reseller", domain: "markets" },
        ],
        relations: [
          { action: "add", type: "WORKS_WITH", from: ["Customer"], to: ["Partner"] },
          { action: "add", type: "RESELLS_FOR", from: ["Reseller"], to: ["Partner"] },
        ],
      },
    };
    const { nodes, edges } = drawn(panelFor(item, ctx).change);
    expect(edges).toEqual(["Customer WORKS_WITH Partner · added", "Reseller RESELLS_FOR Partner · added"]);
    expect(nodes.filter((node) => node.endsWith("· added"))).toEqual(["Reseller · Type · markets · added", "Partner · Type · markets · added"]);
  });

  it("AC-064.9 shows the domain title from GET /model on a node card", async () => {
    // covers: AC-064.9
    const panel = panelFor(byId("edge:EDG-a1b2c3d4-e5f6"), { ...ctx, labels });
    expect(panel.change.nodes[0]!.domainTitle).toBe("Systems and platforms");
    await show([byId("edge:EDG-a1b2c3d4-e5f6")]);
    expect(within(flowNode("Payments Gateway")).getByText("Application · Systems and platforms")).toBeTruthy();
  });

  it("AC-064.10 marks a domain chosen when the user picks it in the drawing by pointer or keyboard", async () => {
    // covers: AC-064.10, AC-059.12
    await show([byId("ambiguous:NOTE-a7b8c9d0-e1f2")]);
    expect(flowNode("Product portfolio").getAttribute("aria-label")).toBe("Product portfolio, Domain, Product portfolio, unchanged");
    fireEvent.click(flowNode("Product portfolio"));
    expect(flowNode("Product portfolio").getAttribute("aria-label")).toBe("Product portfolio, Domain, Product portfolio, unchanged, chosen");
    expect(within(flowNode("Product portfolio")).getByText("chosen")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^assign to Product portfolio/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Domain portfolio written on the note")).toBeTruthy();

    flowNode("processes").focus();
    fireEvent.keyDown(flowNode("processes"), { key: "Enter" });
    expect(flowNode("processes").getAttribute("aria-label")).toContain("chosen");
    expect(flowNode("Product portfolio").getAttribute("aria-label")).not.toContain("chosen");
    expect(screen.getByRole("button", { name: /^candidate to Product portfolio/ }).getAttribute("aria-pressed")).toBe("false");
    expect((screen.getByRole("combobox", { name: "Domain" }) as HTMLSelectElement).value).toBe("processes");
  });

  it("AC-064.7 opens the shared detail panel for a node with an ID, and Back returns to the item", async () => {
    // covers: AC-064.7
    const call = vi.fn(async (_method: string, path: string) =>
      path === "/model" ? modelBody : { node: { id: "SRV-b2c3d4e5-f6a7", title: "Ledger Service", type: "Platform", domain: "systems" }, edges: [], notes: [], sources: [] },
    );
    await show([byId("edge:EDG-a1b2c3d4-e5f6")], {}, call);
    fireEvent.click(flowNode("Ledger Service"));
    expect(await screen.findByRole("heading", { name: "Ledger Service" })).toBeTruthy();
    const panel = screen.getByRole("complementary", { name: PANEL_LABEL });
    expect(call.mock.calls.map(([, path]) => path)).toContain("/node/SRV-b2c3d4e5-f6a7?include_working=true&include_target=true");
    expect(within(panel).getByRole("button", { name: OPEN_IN_EXPLORER_LABEL })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept edge" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${BACK_TO_ITEM}`) }));
    expect(screen.getByRole("button", { name: "Accept edge" })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: PANEL_LABEL })).toBeNull();
  });

  it("AC-064.8 shows the proposed values of a node with no ID yet, with no Open in Graph explorer", async () => {
    // covers: AC-064.8
    await show([byId("promotion:MEM-b8c9d0e1-f2a3")]);
    const card = [...document.querySelectorAll<HTMLElement>(".react-flow__node")].find((el) => el.getAttribute("aria-label")?.includes("added"))!;
    fireEvent.click(card);
    const panel = screen.getByRole("complementary", { name: PROPOSED_PANEL_LABEL });
    expect(within(panel).getByText(NO_ID_YET)).toBeTruthy();
    expect(within(panel).getByText("assigned on accept")).toBeTruthy();
    expect(within(panel).getByText("ProcessStep")).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: OPEN_IN_EXPLORER_LABEL })).toBeNull();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Promote to core" })).toBeTruthy();
  });
});

describe("current context of a review item (FEAT-065)", () => {
  const modelBody = { types: [{ name: "Application", label: "Application", domain: "systems" }], domains: [{ id: "systems", title: "Systems and platforms" }] };
  const head = (id: string, title: string) => ({ id, kind: "entity", layer: "core", type: "Application", domain: "systems", state: "baseline", title });
  const reads: Record<string, unknown> = {
    "XYZ-a1b2c3d4-e5f6": {
      node: head("XYZ-a1b2c3d4-e5f6", "Payments Gateway"),
      edges: [{ id: "EDG-current", type: "USES", direction: "out", layer: "core", state: "baseline", status: "active", confidence: 0.9, node: head("DB-1", "Payments database") }],
      notes: [],
      sources: [],
    },
    "SRV-b2c3d4e5-f6a7": { node: head("SRV-b2c3d4e5-f6a7", "Ledger Service"), edges: [], notes: [], sources: [] },
    "APP-1": {
      node: head("APP-1", "Invoicing"),
      edges: [{ id: "EDG-own", type: "USES", direction: "in", layer: "core", state: "baseline", status: "active", confidence: 0.9, node: head("APP-2", "Shop") }],
      notes: [],
      sources: [],
    },
  };
  const call = vi.fn(async (_method: string, path: string) => (path === "/model" ? modelBody : reads[decodeURIComponent(path.replace(/^\/node\//, "").split("?")[0]!)]));
  const nodePaths = () => call.mock.calls.map(([, path]) => path).filter((path) => path.startsWith("/node/"));

  async function show(item: ReviewItem) {
    const caller: ReviewCaller = { list: async () => [item], decide: async () => ({ applied: true }), domains: async () => ["systems"], labels: async () => readModelLabels(modelBody) };
    await act(async () => {
      render(<View caller={caller} call={call} />);
    });
    await screen.findByRole("group", { name: "Change graph" });
  }

  const contextIds = (region: HTMLElement) => [...region.querySelectorAll(".react-flow__node")].map((el) => el.getAttribute("data-id"));

  // covers: AC-065.8
  it("AC-065.8 shows the current direct edges of the item's nodes under the change graph, folded until opened", async () => {
    call.mockClear();
    await show(byId("edge:EDG-a1b2c3d4-e5f6"));
    const toggle = screen.getByRole("button", { name: SHOW_CONTEXT });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("region", { name: /^Neighborhood of / })).toBeNull();
    expect(nodePaths()).toEqual([]);

    await act(async () => {
      fireEvent.click(toggle);
    });
    const region = await screen.findByRole("region", { name: "Neighborhood of Payments Gateway and Ledger Service: 1 neighbor through 2 relations." });
    expect(contextIds(region)).toEqual(["XYZ-a1b2c3d4-e5f6", "SRV-b2c3d4e5-f6a7", "DB-1"]);
    expect(nodePaths()).toEqual(["/node/XYZ-a1b2c3d4-e5f6?include_working=true&include_target=true", "/node/SRV-b2c3d4e5-f6a7?include_working=true&include_target=true"]);
    expect(screen.getByRole("group", { name: "Change graph" })).toBeTruthy();
    expect(screen.getByRole("button", { name: HIDE_CONTEXT }).getAttribute("aria-expanded")).toBe("true");
  });

  // covers: AC-065.8
  it("AC-065.8 keeps the proposed change in its change tone in the current context", async () => {
    const rename: ReviewItem = {
      id: "node:APP-1",
      kind: "node",
      target_id: "APP-1",
      confidence: 0.7,
      evidence: [],
      cross_domain: false,
      title: "Billing",
      path: null,
      proposal: { title: "Billing", type: "Application" },
      original: { id: "APP-1", title: "Invoicing", type: "Application", domain: "systems" },
    };
    await show(rename);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SHOW_CONTEXT }));
    });
    const region = await screen.findByRole("region", { name: "Neighborhood of Invoicing: 1 neighbor through 1 relation." });
    const card = (id: string) => region.querySelector(`.react-flow__node[data-id="${id}"] .cai-node-card`)!;
    expect(card("APP-1").getAttribute("data-change")).toBe("changed");
    expect(card("APP-2").getAttribute("data-change")).toBeNull();
  });
});
