// FEAT-061: the Edit form in the Review queue item panel.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CaidError, resetCaidBridge } from "../../caid/browser.ts";
import type { ReviewItem, ReviewNodeRef } from "./fixture.ts";
import { View, type ReviewCaller } from "./View.tsx";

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
});
