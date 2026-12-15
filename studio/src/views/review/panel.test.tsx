// FEAT-059 review item panel: the change graph for each kind.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FIXTURE_ITEMS, type ReviewItem } from "./fixture.ts";
import { ago, panelFor, type PanelContext } from "./panel.ts";
import { View, type ReviewCaller } from "./View.tsx";

afterEach(cleanup);

const ctx: PanelContext = { trusted: 0.7, floor: 0.4, typeDomains: { ProcessStep: "processes" }, chosenDomain: "", now: new Date("2026-12-14T12:00:00Z") };
const byId = (id: string): ReviewItem => FIXTURE_ITEMS.find((item) => item.id === id)!;

describe("review item panel (FEAT-059)", () => {
  it("draws a new edge as two named nodes joined by an added edge", () => {
    // covers: AC-059.6
    const panel = panelFor(byId("edge:EDG-a1b2c3d4-e5f6"), ctx);
    expect(panel.kindLabel).toBe("New edge");
    expect(panel.title).toBe("Add Payments Gateway DEPENDS_ON Ledger Service");
    expect(panel.graph).toMatchObject({ layout: "pair", a: { title: "Payments Gateway", meta: "Application · systems", tone: "ctx" }, edge: { label: "DEPENDS_ON", tone: "add" }, b: { title: "Ledger Service" } });
    expect(panel.meta).toBe("Proposed by agent: vault scan · 2 days ago");
    expect(panel.confidence).toMatchObject({ value: 0.58, after: 0.58, band: "needs review" });
    expect(panel.onReject).toEqual(["Kept as rejected; it won't be suggested again"]);
  });

  it("shows a raised edge as the existing edge with its confidence change", () => {
    // covers: AC-059.7
    const panel = panelFor(byId("edge:EDG-9b5380e1-a4c2"), ctx);
    expect(panel.kindLabel).toBe("Edge confidence");
    expect(panel.graph).toMatchObject({ layout: "pair", edge: { label: "OWNED_BY", tone: "ctx", note: "0.45 → 0.58", noteTone: "chg" } });
    expect(panel.confidence).toMatchObject({ previous: 0.45, value: 0.58 });
    expect(panel.chips).toContain("systems → organization");
  });

  it("draws a successor as the retired edge and the new edge from the same node", () => {
    // covers: AC-059.8
    const panel = panelFor(byId("edge:EDG-c3d4e5f6-a7b8"), ctx);
    expect(panel.kindLabel).toBe("Supersede");
    expect(panel.title).toBe("Move Billing engine from VM Cluster A to Kubernetes Prod-EU");
    expect(panel.graph).toMatchObject({
      layout: "fan",
      a: { title: "Billing engine" },
      rows: [
        { edge: { tone: "del", note: "retires" }, node: { title: "VM Cluster A" } },
        { edge: { tone: "add", note: "new" }, node: { title: "Kubernetes Prod-EU" } },
      ],
    });
  });

  it("draws a promotion as the working item and a new core node", () => {
    // covers: AC-059.9
    const panel = panelFor(byId("promotion:MEM-b8c9d0e1-f2a3"), ctx);
    expect(panel.kindLabel).toBe("New node");
    expect(panel.graph).toMatchObject({ layout: "pair", a: { tone: "work" }, b: { tone: "add", meta: "ProcessStep · processes", badge: "+ core node" } });
    expect(panel.evidenceText).toBe("1 source · needs 2");
    expect(panel.evidenceMet).toBe(false);
  });

  it("draws a merge into the core node and lists the edges that move", () => {
    // covers: AC-059.10
    const panel = panelFor(byId("merge:MEM-c9d0e1f2-a3b4"), ctx);
    expect(panel.graph).toMatchObject({ layout: "pair", a: { tone: "del" }, b: { title: "Customer Portal", tone: "chg" } });
    expect(panel.follows).toEqual([{ from: "Client portal", to: "Customer Portal", relation: "uses", other: "Ledger Service" }]);
    expect(panel.confidence?.label).toBe("Similarity");
  });

  it("draws a realization as the same node from target to baseline", () => {
    // covers: AC-059.11
    const panel = panelFor(byId("realization:APP-f2a3b4c5-d6e7"), ctx);
    expect(panel.title).toBe("Mark Fraud scoring as live");
    expect(panel.graph).toMatchObject({ layout: "pair", a: { tone: "target", badge: "target" }, b: { tone: "chg", badge: "baseline" } });
  });

  it("draws a model proposal's new type and relation", () => {
    // covers: AC-059.15
    const panel = panelFor(byId("model:MEM-e1f2a3b4-c5d6"), ctx);
    expect(panel.title).toBe("Add type Partner to markets");
    expect(panel.graph).toMatchObject({ layout: "pair", a: { title: "Customer", tone: "ctx" }, edge: { label: "WORKS_WITH", tone: "add" }, b: { title: "Partner", tone: "add" } });
  });

  it("falls back to node IDs when the item does not name its nodes", () => {
    // covers: AC-059.16
    const bare: ReviewItem = { id: "edge:EDG-1", kind: "edge", target_id: "EDG-1", confidence: 0.5, evidence: [], cross_domain: false, title: null, path: null, proposal: { type: "USES", from: "APP-1", to: "APP-2" } };
    const panel = panelFor(bare, ctx);
    expect(panel.title).toBe("Add APP-1 USES APP-2");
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
    const portfolio = await screen.findByRole("button", { name: /portfolio/, pressed: false });
    fireEvent.click(portfolio);
    expect(screen.getByRole("button", { name: /portfolio/, pressed: true })).toBeTruthy();
    expect(screen.getByText("Domain portfolio written on the note")).toBeTruthy();
    expect(screen.getByRole("meter", { name: /Confidence 0.62 · needs review/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: (v) => v === "Assign domain" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("ambiguous:NOTE-a7b8c9d0-e1f2", { decision: "reassign", domain: "portfolio" }));
  });
});
