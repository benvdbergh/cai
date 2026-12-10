import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CaidUnreachableError } from "../../caid/browser.ts";
import { View, type CaidCall } from "./View.tsx";

const BRITISH = [
  "behaviour",
  "colour",
  "organisation",
  "favourite",
  "labelled",
  "centre",
  "cancelled",
  "grey",
  "defence",
  "analyse",
  "whilst",
  "amongst",
];

const APPLY_FOLDER = "02-Delivery/Applications";

function liveItem(overrides: Record<string, unknown> = {}) {
  return {
    path: "TO BE SORTED/stay.md",
    domain: "systems",
    type: "Note",
    folder: "vault/systems/",
    entity: "XYZ-a1b2c3d4-e5f6",
    confidence: 0.8,
    evidence: ["line 1: stay"],
    ...overrides,
  };
}

function planForApply() {
  return {
    dry_run: true,
    notes: [
      {
        path: "02-Delivery/Applications/ledger.md",
        folder: APPLY_FOLDER,
        status: "planned",
        domain: { value: "systems", confidence: 0.9, evidence: ["line"], method: "content" },
        diff: [{ op: "add", key: "title", from: null, to: "Ledger Service" }],
        front_matter: { title: "Ledger Service" },
      },
    ],
    counts: {
      by_folder: { [APPLY_FOLDER]: { linked: 10, planned: 2, review: 1 } },
      by_domain: {},
    },
  };
}

function responder(options: {
  items?: unknown[];
  batches?: unknown[];
  domains?: unknown[];
  types?: unknown[];
  plan?: unknown;
  failItems?: boolean;
  /** caid answered the item request with an error. */
  itemsError?: string;
  failApply?: boolean;
}): CaidCall {
  return async (method, path, body) => {
    if (options.itemsError && method === "GET" && path === "/ingest/items") {
      throw new Error(options.itemsError);
    }
    if (options.failItems && method === "GET" && path === "/ingest/items") {
      throw new CaidUnreachableError("caid is down");
    }
    if (method === "GET" && path === "/ingest/items") return { items: options.items ?? [] };
    if (method === "GET" && path === "/ingest/batches") return { batches: options.batches ?? [] };
    if (method === "GET" && path === "/model") return { domains: options.domains ?? [], types: options.types ?? [] };
    if (method === "POST" && path === "/ingest/scan") return { scan: { notes: [], needs_text: [] } };
    if (method === "POST" && path === "/ingest/plan") return { plan: options.plan ?? { notes: [], counts: { by_folder: {}, by_domain: {} } } };
    if (method === "POST" && path === "/ingest/items") return { items: options.items ?? [] };
    if (method === "POST" && path.endsWith("/decide")) return { ignored: true };
    if (method === "POST" && path.endsWith("/revert")) return { batch: { id: "batch-0412", files: [], commit: null, createdAt: "2026-11-24" } };
    if (method === "POST" && path === "/ingest/folders/graduate") {
      const b = body as { folder: string; undo?: boolean };
      return { folder: b.folder, diff: [`${b.undo ? "-" : "+"} validation.enforced_folders: ${b.folder}`] };
    }
    if (method === "POST" && path === "/ingest/apply") {
      if (options.failApply) throw new Error("Apply failed.");
      return { dry_run: body && typeof body === "object" ? (body as { dry_run?: boolean }).dry_run : true, applied: true };
    }
    return {};
  };
}

function renderLive(options: Parameters<typeof responder>[0] = {}) {
  const call = vi.fn(responder(options));
  const view = render(<View connection="live" call={call} />);
  return { call, view };
}

async function openBulk() {
  fireEvent.click(await screen.findByRole("button", { name: "Bulk adoption" }));
}

afterEach(() => cleanup());

describe("Ingest view", () => {
  it("shows the fixture file when the item request fails in probe mode", async () => {
    // covers: AC-035.1
    const call = vi.fn(responder({ failItems: true }));
    render(<View connection="probe" call={call} />);
    const proposal = await screen.findByRole("region", { name: "Proposal" });
    expect(proposal.textContent).toContain("Systems and applications");
    expect(proposal.textContent).toContain("Application");
    expect(proposal.textContent).toContain("vault/systems/ledger-service/meetings/");
    expect(proposal.textContent).toContain("XYZ-a1b2c3d4-e5f6");
    expect(proposal.textContent).toContain("0.55");
    expect(screen.getByRole("region", { name: "Front matter" }).textContent).toContain("title: Session note");
    expect(screen.getByRole("region", { name: "Extracted items" }).textContent).toContain("Use gRPC for new ledger APIs");
    expect(screen.getByRole("region", { name: "Evidence" }).textContent).toContain("Agreed: all new ledger calls go over gRPC.");
  });

  it("shows ErrorState when unreachable in live mode and never falls back to fixtures", async () => {
    renderLive({ failItems: true });
    expect(await screen.findByRole("heading", { name: "Ingest did not load" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Proposal" })).toBeNull();
  });

  it("shows the error text when caid answers the item request with an error", async () => {
    // covers: AC-035.1
    const { call } = renderLive({ itemsError: "The inbox is locked." });
    expect(await screen.findByRole("heading", { name: "Ingest did not load" })).toBeTruthy();
    expect(screen.getByText("The inbox is locked.")).toBeTruthy();
    expect(screen.queryByText(/caid is down/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Proposal" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Try again|Retry/ }));
    await waitFor(() => {
      expect(call.mock.calls.filter((entry) => entry[1] === "/ingest/items").length).toBe(2);
    });
  });

  it("opens with reads, scan, and plan only and writes nothing", async () => {
    // covers: AC-035.10
    const { call } = renderLive({ items: [liveItem()] });
    await screen.findByRole("button", { name: "Bulk adoption" });
    const sent = call.mock.calls.map((entry) => `${entry[0]} ${entry[1]}`).sort();
    expect(sent).toEqual([
      "GET /ingest/batches",
      "GET /ingest/items",
      "GET /model",
      "POST /ingest/plan",
      "POST /ingest/scan",
    ]);
  });

  it("shows the bulk steps and the folder table", async () => {
    // covers: AC-035.2
    render(<View connection="offline" />);
    await openBulk();
    for (const label of ["Scan", "Plan", "Apply", "Review"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getAllByText("Graduate").length).toBeGreaterThan(0);
    expect(screen.getByRole("columnheader", { name: "Notes" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Linked" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Planned" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "In review" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /Coverage/ })).toBeTruthy();
  });

  it("shows the diff and waits to send dry_run false", async () => {
    // covers: AC-035.3
    const { call } = renderLive({ plan: planForApply(), items: [liveItem()] });
    await openBulk();
    fireEvent.click(await screen.findByRole("button", { name: "Apply plan" }));
    const diff = screen.getByRole("region", { name: "Diff" });
    expect(diff.textContent).toContain("Ledger Service");
    expect(screen.getByRole("button", { name: "Confirm apply" })).toBeTruthy();
    expect(call.mock.calls.some((entry) => entry[1] === "/ingest/apply" && (entry[2] as { dry_run?: boolean } | undefined)?.dry_run === false)).toBe(false);
  });

  it("closes the diff after a successful apply and sends dry_run false once", async () => {
    // covers: AC-035.3
    const { call } = renderLive({ plan: planForApply(), items: [liveItem()] });
    await openBulk();
    fireEvent.click(await screen.findByRole("button", { name: "Apply plan" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm apply" }));
    expect(await screen.findByText("The folder plan is applied.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Diff" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm apply" })).toBeNull();
    const writes = call.mock.calls.filter((entry) => entry[1] === "/ingest/apply" && (entry[2] as { dry_run?: boolean } | undefined)?.dry_run === false);
    expect(writes).toHaveLength(1);
  });

  it("says that nothing was written when Confirm runs on fixture data", async () => {
    // covers: AC-035.3
    render(<View connection="offline" />);
    await openBulk();
    fireEvent.click(screen.getAllByRole("button", { name: "Apply plan" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Confirm apply" }));
    expect(screen.getByText("Nothing was written. The screen shows fixture data.")).toBeTruthy();
  });

  it("offers Revert only when revertedAt is absent", async () => {
    // covers: AC-035.4
    renderLive({
      items: [liveItem()],
      batches: [
        { id: "batch-0412", files: ["a.md"], commit: "abc", createdAt: "2026-11-24" },
        { id: "batch-0402", files: ["b.md"], commit: "def", createdAt: "2026-11-02", revertedAt: "2026-11-03" },
      ],
    });
    fireEvent.click(await screen.findByRole("button", { name: "Show batch history" }));
    const openBatch = screen.getByRole("listitem", { name: "batch-0412" });
    const closedBatch = screen.getByRole("listitem", { name: "batch-0402" });
    expect(within(openBatch).getByRole("button", { name: "Revert" })).toBeTruthy();
    expect(within(closedBatch).queryByRole("button", { name: "Revert" })).toBeNull();
    expect(closedBatch.textContent).toContain("reverted");
  });

  it("shows EmptyState when the live inbox has no files", async () => {
    // covers: AC-035.5
    renderLive({ items: [] });
    expect(await screen.findByRole("heading", { name: "Inbox is empty" })).toBeTruthy();
    expect(screen.queryByText("touched-session.md")).toBeNull();
  });

  it("shows LoadingState while the first load runs", () => {
    // covers: AC-035.6
    const call: CaidCall = () => new Promise(() => {});
    render(<View connection="live" call={call} />);
    expect(screen.getByText("Loading ingest")).toBeTruthy();
  });

  it("shows ErrorState and keeps the diff when apply fails", async () => {
    // covers: AC-035.7
    const { call } = renderLive({ plan: planForApply(), items: [liveItem()], failApply: true });
    await openBulk();
    fireEvent.click(await screen.findByRole("button", { name: "Apply plan" }));
    expect(screen.getByRole("region", { name: "Diff" }).textContent).toContain("Ledger Service");
    fireEvent.click(screen.getByRole("button", { name: "Confirm apply" }));
    expect(await screen.findByRole("heading", { name: "The call failed" })).toBeTruthy();
    expect(screen.getByText("Apply failed.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Diff" }).textContent).toContain("Ledger Service");
    expect(call).toHaveBeenCalledWith("POST", "/ingest/apply", { folder: APPLY_FOLDER, dry_run: false });
  });

  it("sends pasted text to POST /ingest/items", async () => {
    // covers: AC-035.8
    const { call } = renderLive({ items: [liveItem()] });
    fireEvent.click(await screen.findByRole("button", { name: "Paste text" }));
    fireEvent.change(screen.getByLabelText("Pasted note text"), { target: { value: "Hello vault" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to inbox" }));
    await waitFor(() => {
      expect(call).toHaveBeenCalledWith("POST", "/ingest/items", { text: "Hello vault" });
    });
  });

  it("sends ignore to decide when the file has a note id", async () => {
    // covers: AC-035.9
    const { call } = renderLive({
      items: [liveItem({ note_id: "NOTE-a1b2c3d4-e5f6" })],
    });
    fireEvent.click(await screen.findByRole("button", { name: "Ignore" }));
    await waitFor(() => {
      expect(call).toHaveBeenCalledWith("POST", "/ingest/items/NOTE-a1b2c3d4-e5f6/decide", { decision: "ignore" });
    });
  });

  it("runs scan and reports that the scan wrote nothing", async () => {
    // covers: AC-035.10
    const { call } = renderLive({ items: [liveItem()] });
    await openBulk();
    fireEvent.click(screen.getByRole("button", { name: "Run scan" }));
    expect(await screen.findByText("The scan wrote nothing.")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("POST", "/ingest/scan", {});
  });

  it("heads each domain group with the domain title", async () => {
    // covers: AC-035.11
    render(<View connection="offline" />);
    await openBulk();
    expect(screen.queryByRole("rowheader", { name: /Customers and markets/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Group by domain" }));
    expect(screen.getByRole("rowheader", { name: /Customers and markets/ })).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: /Systems and applications/ })).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: /To classify/ })).toBeTruthy();
  });

  it("lists trusted files in the diff and omits a file below 0.70", () => {
    // covers: AC-035.12
    render(<View connection="offline" />);
    fireEvent.click(screen.getByRole("button", { name: /Apply all trusted/ }));
    const diff = screen.getByRole("region", { name: "Diff" });
    expect(diff.textContent).toContain("payments-sync.md");
    expect(diff.textContent).toContain("acquirer-renewal.md");
    expect(diff.textContent).toContain("0.70");
    expect(diff.textContent).not.toContain("q1-roadmap-ideas.md");
    expect(diff.textContent).not.toContain("touched-session.md");
  });

  it("changes domain, type, folder, and link on screen before apply", async () => {
    // covers: AC-035.13
    const { call } = renderLive({
      items: [liveItem({ type: "Application", folder: "vault/systems/applications/", entity: "XYZ-a1b2c3d4-e5f6" })],
      domains: [
        { id: "systems", root: "vault/systems", title: "Systems and applications" },
        { id: "markets", root: "vault/markets", title: "Customers and markets" },
      ],
      types: [
        { name: "Application", prefix: "APP", domain: "systems", label: "Application" },
        { name: "Segment", prefix: "SEG", domain: "markets", label: "Segment" },
        { name: "Customer", prefix: "CUS", domain: "markets", label: "Customer" },
      ],
    });
    fireEvent.click(await screen.findByRole("button", { name: "Edit placement" }));
    const callsBefore = call.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Domain"), { target: { value: "markets" } });
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "Customer" } });
    fireEvent.change(screen.getByLabelText("Folder"), { target: { value: "vault/markets/customers/" } });
    fireEvent.change(screen.getByLabelText("Link"), { target: { value: "APP-b2c3d4e5-f6a7" } });
    const proposal = screen.getByRole("region", { name: "Proposal" });
    expect(proposal.textContent).toContain("Customers and markets");
    expect(proposal.textContent).toContain("Customer");
    expect(proposal.textContent).toContain("vault/markets/customers/");
    expect(proposal.textContent).toContain("APP-b2c3d4e5-f6a7");
    expect(call.mock.calls.length).toBe(callsBefore);
    expect(call.mock.calls.some((entry) => entry[1] === "/ingest/apply")).toBe(false);
  });

  it("keeps a left file in the list and does not call decide", async () => {
    // covers: AC-035.14
    const { call } = renderLive({
      items: [liveItem({ note_id: "NOTE-a1b2c3d4-e5f6" })],
    });
    fireEvent.click(await screen.findByRole("button", { name: "Leave in inbox" }));
    expect(screen.getAllByText("stay.md").length).toBeGreaterThan(0);
    expect(screen.getByText("left in inbox")).toBeTruthy();
    expect(call.mock.calls.some((entry) => String(entry[1]).includes("/decide"))).toBe(false);
  });

  it("graduates a folder at the coverage target with POST /ingest/folders/graduate", async () => {
    // covers: AC-035.15
    const { call } = renderLive({
      items: [liveItem()],
      plan: {
        notes: [],
        counts: { by_folder: { "03-Intelligence": { linked: 96, planned: 0, review: 4 } }, by_domain: {} },
      },
    });
    await openBulk();
    fireEvent.click(screen.getByRole("button", { name: "Graduate" }));
    const confirm = await screen.findByRole("button", { name: "Confirm graduate" });
    // The first call is the dry run; nothing is written before Confirm.
    expect(call.mock.calls.filter((entry) => entry[1] === "/ingest/folders/graduate").map((entry) => entry[2])).toEqual([{ folder: "03-Intelligence" }]);
    expect(screen.getByRole("region", { name: "Graduation" }).textContent).toContain("+ validation.enforced_folders: 03-Intelligence");
    fireEvent.click(confirm);
    expect(await screen.findByText(/Graduated 03-Intelligence\./)).toBeTruthy();
    expect(call.mock.calls.some((entry) => entry[1] === "/ingest/folders/graduate" && (entry[2] as { dry_run?: boolean }).dry_run === false)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Undo graduation" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm undo" }));
    expect(await screen.findByText(/Undid the graduation of 03-Intelligence\./)).toBeTruthy();
    expect(call.mock.calls.some((entry) => entry[1] === "/ingest/folders/graduate" && (entry[2] as { undo?: boolean }).undo === true)).toBe(true);
  });

  it("uses American spelling on the fixture screen", async () => {
    // covers: AC-035.16
    render(<View connection="offline" />);
    const read = () => (document.body.textContent ?? "").toLowerCase();
    for (const word of BRITISH) {
      expect(read()).not.toContain(word);
    }
    await openBulk();
    for (const word of BRITISH) {
      expect(read()).not.toContain(word);
    }
  });

  it("builds a plan and reports that the plan wrote nothing", async () => {
    // covers: AC-035.17
    const { call } = renderLive({ items: [liveItem()] });
    await openBulk();
    fireEvent.click(screen.getByRole("button", { name: "Build plan" }));
    expect(await screen.findByText("The plan wrote nothing.")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("POST", "/ingest/plan", {});
  });

  it("shows a folder diff and does not confirm a write", async () => {
    // covers: AC-035.18
    const { call } = renderLive({ plan: planForApply(), items: [liveItem()] });
    await openBulk();
    fireEvent.click(await screen.findByRole("button", { name: "Preview diff" }));
    expect(screen.getByRole("region", { name: "Diff" }).textContent).toContain("Ledger Service");
    expect(screen.queryByRole("button", { name: "Confirm apply" })).toBeNull();
    expect(call.mock.calls.some((entry) => entry[1] === "/ingest/apply")).toBe(false);
  });

  it("shows Apply ingest items at propose", () => {
    // covers: AC-035.19
    render(<View connection="offline" />);
    const banner = screen.getByRole("banner");
    expect(banner.textContent).toContain("Apply ingest items");
    expect(banner.textContent).toContain("propose");
  });
});
