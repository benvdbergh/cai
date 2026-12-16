// FEAT-061: the Edit form in the Review queue item panel.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CaidError, resetCaidBridge } from "../../caid/browser.ts";
import { useFlowGlobals } from "../../graph/change/test-env.ts";
import type { ReviewItem, ReviewNodeRef } from "./fixture.ts";
import { View, type ReviewCaller } from "./View.tsx";

useFlowGlobals();
afterEach(() => {
  cleanup();
  resetCaidBridge();
});

const ref = (id: string, type: string, title: string, kind = "entity"): ReviewNodeRef => ({ id, kind, layer: "core", type, domain: "portfolio", state: "baseline", title });
const note = ref("NOTE-1", "Note", "Nuvia note", "note");
const product = ref("PRD-1", "Product", "stackfleet");
const customer = ref("CUS-1", "Customer", "Nuvia");

const describes: ReviewItem = {
  id: "edge:EDG-1",
  kind: "edge",
  target_id: "EDG-1",
  confidence: 0.6,
  evidence: ["portfolio/Nuvia.md"],
  cross_domain: false,
  title: null,
  path: null,
  proposal: { type: "DESCRIBES", from: "NOTE-1", to: "PRD-1" },
  nodes: [note, product],
};

function caller(overrides: Partial<ReviewCaller> = {}): ReviewCaller {
  let items = [describes];
  return {
    list: async () => items,
    decide: async () => ({ applied: true }),
    domains: async () => ["portfolio"],
    relations: async () => [{ type: "USES", from: ["Customer"], to: ["Product"] }],
    searchNodes: async () => [customer],
    editProposal: vi.fn(async () => {
      items = [{ ...describes, id: "edge:EDG-2", target_id: "EDG-2", confidence: 0.55, proposal: { type: "USES", from: "CUS-1", to: "PRD-1" }, nodes: [customer, product] }];
      return { id: "EDG-2", replaced: "EDG-1" };
    }),
    ...overrides,
  };
}

const button = (name: string) => screen.getByRole("button", { name: (v) => v === name });

async function openEdit(c: ReviewCaller) {
  render(<View caller={c} connection="live" />);
  fireEvent.click(await screen.findByRole("button", { name: (v) => v === "Edit" }));
}

async function pickCustomer() {
  fireEvent.change(screen.getByLabelText("Find a node for from"), { target: { value: "Nuvia" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Find" })[0]!);
  fireEvent.click(await screen.findByRole("button", { name: "Nuvia (Customer)" }));
}

describe("Edit a proposal before accepting it (FEAT-061)", () => {
  it("offers only DESCRIBES from a note and says why", async () => {
    // covers: AC-061.2
    await openEdit(caller());
    const select = screen.getByLabelText("Relation") as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(["DESCRIBES"]);
    expect(screen.getByText(/Nuvia note is a note/)).toBeTruthy();
  });

  it("lists the relations for a new end and redraws the change before save", async () => {
    // covers: AC-061.3, AC-061.5
    await openEdit(caller());
    await pickCustomer();
    const select = screen.getByLabelText("Relation") as HTMLSelectElement;
    expect(select.value).toBe("USES");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Add Nuvia USES stackfleet");
  });

  it("AC-064.2 draws the edited relation and ends, and the confidence bar shows the edited confidence, before save", async () => {
    // covers: AC-064.2, AC-061.5
    await openEdit(caller());
    await pickCustomer();
    fireEvent.change(screen.getByLabelText("Confidence"), { target: { value: "0.55" } });
    const figure = screen.getByRole("figure");
    expect(figure.getAttribute("aria-label")).toBe("Change: Nuvia USES stackfleet (added).");
    const titles = [...figure.querySelectorAll(".react-flow__node")].map((el) => el.getAttribute("aria-label"));
    expect(titles).toEqual(["Nuvia, Customer, portfolio, unchanged", "stackfleet, Product, portfolio, unchanged"]);
    expect(screen.getByRole("group", { name: /^USES to stackfleet/ })).toBeTruthy();
    expect(screen.getByRole("meter", { name: /Confidence 0.55/ })).toBeTruthy();
  });

  it("stores the edit and shows the saved proposal", async () => {
    // covers: AC-061.6
    const c = caller();
    await openEdit(c);
    await pickCustomer();
    fireEvent.change(screen.getByLabelText("Confidence"), { target: { value: "0.55" } });
    fireEvent.click(button("Save changes"));
    await waitFor(() => expect(c.editProposal).toHaveBeenCalledWith("EDG-1", { type: "USES", from: "CUS-1", confidence: 0.55 }));
    expect(await screen.findByText("edge:EDG-2")).toBeTruthy();
    expect(screen.queryByLabelText("Relation")).toBeNull();
    expect(screen.getAllByText("portfolio/Nuvia.md").length).toBeGreaterThan(0);
  });

  it("shows a refusal on the field it concerns and keeps the form", async () => {
    // covers: AC-061.7
    const refused = new CaidError(409, "USES allows Customer to Product, not Customer to Team.", {
      error: { code: "conflict", message: "refused", details: [{ path: "/to", rule: "endpoint-not-allowed", message: "x" }] },
    });
    const c = caller({ editProposal: vi.fn(async () => { throw refused; }) });
    await openEdit(c);
    await pickCustomer();
    fireEvent.click(button("Save changes"));
    expect((await screen.findByRole("alert")).textContent).toContain("USES allows Customer to Product");
    expect(screen.getByLabelText("Relation")).toBeTruthy();
  });

  it("drops unsaved changes on cancel", async () => {
    // covers: AC-061.10
    await openEdit(caller());
    await pickCustomer();
    fireEvent.click(button("Cancel"));
    expect(screen.queryByLabelText("Relation")).toBeNull();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Add Nuvia note DESCRIBES stackfleet");
  });

  it("keeps save off until something changed", async () => {
    await openEdit(caller());
    expect((button("Save changes") as HTMLButtonElement).disabled).toBe(true);
  });

  it("accepts an edited proposal at the edited confidence", async () => {
    // covers: AC-061.8
    const decide = vi.fn(async () => ({ applied: true }));
    const c = caller({ decide });
    await openEdit(c);
    await pickCustomer();
    fireEvent.change(screen.getByLabelText("Confidence"), { target: { value: "0.55" } });
    fireEvent.click(button("Save changes"));
    expect(await screen.findByText("The write goes to the graph at confidence 0.55")).toBeTruthy();
    fireEvent.click(button("Accept edge"));
    await waitFor(() => expect(decide).toHaveBeenCalledWith("edge:EDG-2", { decision: "confirm" }));
  });
});

const service: ReviewItem = {
  id: "node:SRV-9",
  kind: "node",
  target_id: "SRV-9",
  confidence: 0.4,
  evidence: ["meetings/2026-12-10.md"],
  cross_domain: false,
  title: "Billing",
  path: null,
  proposal: { type: "Service", title: "Billing", summary: "Bills customers.", state: "baseline", confidence: 0.4, props: { tier: "gold", seats: 3 }, proposes: "SRV-1" },
  original: { id: "SRV-1", type: "Service", title: "Invoicing", summary: "Bills customers.", state: "baseline", confidence: 0.7, props: { tier: "silver", seats: 3 } },
  nodes: [],
};

describe("Edit a proposed node (FEAT-061)", () => {
  it("shows a node change beside the original and stores an edit", async () => {
    // covers: AC-061.9
    let items = [service];
    const editProposal = vi.fn(async (_id: string, body: Record<string, unknown>) => {
      items = [{ ...service, title: String(body.title), proposal: { ...service.proposal, ...body } }];
      return { id: "SRV-9", replaced: null };
    });
    render(<View caller={{ list: async () => items, decide: async () => ({ applied: true }), domains: async () => [], editProposal }} connection="live" />);
    expect(await screen.findByRole("heading", { level: 2, name: "Rename Invoicing to Billing" })).toBeTruthy();
    expect(screen.getByText("title: Invoicing → Billing")).toBeTruthy();
    expect(screen.getByText("tier: silver → gold")).toBeTruthy();
    expect(button("Accept change")).toBeTruthy();
    fireEvent.click(button("Edit"));
    expect((screen.getByLabelText("Confidence") as HTMLInputElement).value).toBe("0.4");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Billing service" } });
    fireEvent.change(screen.getByLabelText("seats"), { target: { value: "5" } });
    expect(screen.getByRole("heading", { level: 2, name: "Rename Invoicing to Billing service" })).toBeTruthy();
    fireEvent.click(button("Save changes"));
    await waitFor(() =>
      expect(editProposal).toHaveBeenCalledWith("SRV-9", { title: "Billing service", props: { tier: "gold", seats: 5 } }),
    );
    expect(await screen.findByRole("heading", { level: 2, name: "Rename Invoicing to Billing service" })).toBeTruthy();
  });
});
