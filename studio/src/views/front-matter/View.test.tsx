import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_LABEL } from "../../ui/kit/index.tsx";
import { View } from "./View.tsx";
import { clearReport, emptyReport, fixtureReport, type FrontMatterReport } from "./fixture.ts";

const CORE_ID = /^[A-Z]+-[0-9a-f]{8}-[0-9a-f]{4}$/;

function rowFor(path: string): HTMLElement {
  const item = screen.getByText(path).closest("li");
  if (!item) throw new Error(`No row for ${path}`);
  return item;
}

function typeRow(type: string): HTMLElement {
  const item = screen.getByRole("rowheader", { name: type }).closest("tr");
  if (!item) throw new Error(`No type row for ${type}`);
  return item;
}

async function openFixture(load: () => Promise<FrontMatterReport> = () => Promise.resolve(fixtureReport)) {
  render(<View load={load} />);
  await screen.findByRole("heading", { name: "Front matter" });
}

describe("Front matter view", () => {
  afterEach(() => {
    cleanup();
  });

  it("labels the built-in report as a sample", async () => {
    // covers: AC-043.1
    render(<View />);
    await screen.findByRole("heading", { name: "Front matter" });
    expect(screen.getByText(new RegExp(SAMPLE_LABEL))).toBeTruthy();
    cleanup();
    await openFixture();
    expect(screen.queryByText(new RegExp(SAMPLE_LABEL))).toBeNull();
  });

  it("shows Tier 1 and Tier 0 counts", async () => {
    // covers: AC-043.1
    await openFixture();
    expect(screen.getByText("46 of 50 valid")).toBeTruthy();
    expect(screen.getByText("12 notes")).toBeTruthy();
    expect(screen.getByText(/Never an error/)).toBeTruthy();
  });

  it("shows ok, warn, and fail bands", async () => {
    // covers: AC-043.2
    await openFixture();
    expect(within(typeRow("Record")).getByText("ok").className).toContain("cai-band-ok");
    expect(within(typeRow("Epic")).getByText("warn").className).toContain("cai-band-warn");
    expect(within(typeRow("Process")).getByText("fail").className).toContain("cai-band-fail");
  });

  it("shows a summary diff before Apply fix", async () => {
    // covers: AC-043.3
    await openFixture();
    expect(screen.queryByRole("button", { name: "Apply fix" })).toBeNull();
    expect(screen.queryByText("+ summary: Refunds for card and bank-transfer payments")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add missing field" }));
    expect(screen.getByText("+ summary: Refunds for card and bank-transfer payments")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Apply fix" })).toBeTruthy();
  });

  it("shows a prefix diff with a core id and an alias", async () => {
    // covers: AC-043.4
    await openFixture();
    fireEvent.click(screen.getByRole("button", { name: "Fix prefix" }));
    expect(screen.getByText("+ entity_id: XYZ-f6e5d4c3-b2a1")).toBeTruthy();
    expect(screen.getByText("+ aliases: [BIL-0233a1b2-e5f6]")).toBeTruthy();
    expect("XYZ-f6e5d4c3-b2a1").toMatch(CORE_ID);
  });

  it("does not write the vault when the user applies a fix", async () => {
    // covers: AC-043.5
    await openFixture();
    fireEvent.click(screen.getByRole("button", { name: "Add missing field" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply fix" }));
    expect(screen.getByRole("status").textContent).toBe("Nothing was written to the vault.");
    expect(screen.getByText("vault/portfolio/refund-handling.md")).toBeTruthy();
  });

  it("offers only Open the note when a problem has no quick fix", async () => {
    // covers: AC-043.6
    await openFixture();
    for (const path of [
      "vault/strategy/epic-0391.md",
      "vault/processes/settlement-run.md",
      "vault/data/ledger-entry.md",
      "vault/markets/card-acquirer.md",
    ]) {
      const names = within(rowFor(path))
        .getAllByRole("button")
        .map((button) => button.textContent);
      expect(names).toEqual(["Open the note"]);
    }
  });

  it("opens the fixture note without a domain field", async () => {
    // covers: AC-043.7
    await openFixture();
    fireEvent.click(within(rowFor("vault/markets/card-acquirer.md")).getByRole("button", { name: "Open the note" }));
    const note = screen.getByRole("region", { name: "Note front matter" });
    for (const field of ["title", "note_kind", "status", "summary", "entity_id", "related_entity_ids", "source_refs"]) {
      expect(within(note).getByText(field)).toBeTruthy();
    }
    expect(within(note).getByText("XYZ-a1b2c3d4-e5f6")).toBeTruthy();
    expect("XYZ-a1b2c3d4-e5f6").toMatch(CORE_ID);
    expect(within(note).queryByText("domain")).toBeNull();
    expect(within(note).queryByText(/DEPENDS_ON|OWNED_BY/)).toBeNull();
  });

  it("shows an error and retries the load", async () => {
    // covers: AC-043.8
    const load = vi
      .fn<() => Promise<FrontMatterReport>>()
      .mockRejectedValueOnce(new Error("caid is unreachable"))
      .mockResolvedValueOnce(fixtureReport);
    render(<View load={load} />);
    expect(await screen.findByRole("heading", { name: "The front matter report did not load" })).toBeTruthy();
    expect(screen.getByText("caid is unreachable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    expect(await screen.findByRole("heading", { name: "Front matter" })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shows an empty state when the report has no notes", async () => {
    // covers: AC-043.9
    render(<View load={() => Promise.resolve(emptyReport)} />);
    expect(await screen.findByRole("heading", { name: "No notes in this workspace" })).toBeTruthy();
  });

  it("shows a loading state while the report is pending", () => {
    // covers: AC-043.10
    render(<View load={() => new Promise(() => {})} />);
    expect(screen.getByText("Loading front matter validity")).toBeTruthy();
  });

  it("does not list a hub note as an error", async () => {
    // covers: AC-043.11
    await openFixture();
    expect(screen.getByText("A hub note needs no entity link.")).toBeTruthy();
    expect(screen.queryByText("vault/systems/_systems.md")).toBeNull();
  });

  it("names the enforced folder", async () => {
    // covers: AC-043.12
    await openFixture();
    const card = screen.getByRole("region", { name: "Enforced folders" });
    expect(within(card).getByText("systems")).toBeTruthy();
    expect(within(card).getByText(/block only/)).toBeTruthy();
  });

  it("shows a clear status when no problems remain", async () => {
    // covers: AC-043.13
    render(<View load={() => Promise.resolve(clearReport)} />);
    const status = await screen.findByText("No front matter problems left.");
    expect(status.getAttribute("role")).toBe("status");
  });
});
