import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetCaidBridge } from "../../caid/browser.ts";
import { useFlowGlobals } from "../../graph/change/test-env.ts";
import type { ReviewBatch } from "./queue.ts";
import { View, type ReviewCaller, type ReviewItem } from "./View.tsx";

useFlowGlobals();
afterEach(() => {
  cleanup();
  resetCaidBridge();
});

function edge(id: string, title: string, confidence: number | null, batch: string | null): ReviewItem {
  return {
    id: `edge:${id}`,
    kind: "edge",
    target_id: id,
    confidence,
    evidence: ["meetings/sync.md"],
    cross_domain: false,
    title,
    path: null,
    proposal: { type: "DEPENDS_ON" },
    batch,
  };
}

const BATCH: ReviewBatch = {
  id: "RUN-11111111-2222",
  run_id: "RUN-11111111-2222",
  part: 1,
  parts: 1,
  title: "Platform sync",
  source_kind: "note",
  source: "meetings/sync.md",
  created_by: "user",
  created_at: "2026-12-14T08:00:00Z",
  items: ["edge:EDG-11111111-0001", "edge:EDG-11111111-0002", "edge:EDG-11111111-0003"],
};

function setup() {
  const open = {
    items: [
      edge("EDG-11111111-0001", "Billing depends on Ledger", 0.9, BATCH.id),
      edge("EDG-11111111-0002", "Billing depends on Kafka", 0.45, BATCH.id),
      edge("EDG-11111111-0003", "Ledger depends on Kafka", 0.7, BATCH.id),
      edge("EDG-99999999-0004", "Portal depends on Auth", 0.8, null),
    ],
  };
  const decide = vi.fn(async (id: string, body: { decision: string; ids?: string[] }) => {
    if (id === "bulk") open.items = open.items.filter((row) => !(body.ids ?? []).includes(row.id));
    else open.items = open.items.filter((row) => row.id !== id);
    return { applied: true };
  });
  const caller: ReviewCaller = {
    list: async () => open.items,
    listQueue: async () => ({ items: open.items, batches: [BATCH] }),
    decide,
    domains: async () => ["systems"],
  };
  render(<View caller={caller} />);
  return { decide, open };
}

describe("Review batches (FEAT-069)", () => {
  it("lists a batch as one stacked row that expands to its changes", async () => {
    // covers: AC-069.5, AC-069.6
    setup();
    // The newest row, the batch, is selected and so open; collapse it first.
    fireEvent.click(await screen.findByRole("button", { name: "Collapse Platform sync" }));
    const toggle = screen.getByRole("button", { name: "Expand Platform sync" });
    expect(screen.getByText("3 changes: 3 edges")).toBeTruthy();
    expect(screen.getByText("0.45–0.90")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Review items" });
    expect(within(list).queryByText("Billing depends on Kafka")).toBeNull();
    fireEvent.click(toggle);
    const kids = screen.getByRole("list", { name: "Changes in Platform sync" });
    expect(within(kids).getAllByRole("button")).toHaveLength(3);
    fireEvent.click(within(kids).getByRole("button", { name: /Billing depends on Kafka/ }));
    const back = await screen.findByRole("button", { name: /Part of batch: Platform sync/ });
    fireEvent.click(back);
    expect(await screen.findByRole("button", { name: "Accept all 3" })).toBeTruthy();
  });

  it("AC-070.20 shows the range of rated changes and counts the unrated ones", async () => {
    // covers: AC-070.20
    const items = [
      edge("EDG-11111111-0001", "Billing depends on Ledger", 0.4, BATCH.id),
      edge("EDG-11111111-0002", "Billing depends on Kafka", 0.8, BATCH.id),
      edge("EDG-11111111-0003", "Ledger depends on Kafka", null, BATCH.id),
      edge("EDG-11111111-0005", "Ledger depends on Vault", null, BATCH.id),
    ];
    const batch = { ...BATCH, items: items.map((i) => i.id) };
    const caller: ReviewCaller = {
      list: async () => items,
      listQueue: async () => ({ items, batches: [batch] }),
      decide: vi.fn(async () => ({ applied: true })),
      domains: async () => ["systems"],
    };
    render(<View caller={caller} />);
    expect(await screen.findByText("0.40–0.80")).toBeTruthy();
    expect(screen.getByText("4 changes: 4 edges · 2 unrated")).toBeTruthy();
  });

  it("accepts every change of the batch, whatever its confidence", async () => {
    // covers: AC-069.9, AC-069.18
    const { decide } = setup();
    fireEvent.click(await screen.findByRole("button", { name: /^Batch · Note/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Accept all 3" }));
    await waitFor(() => {
      expect(decide).toHaveBeenCalledWith("bulk", { decision: "confirm", ids: BATCH.items });
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: /(Expand|Collapse) Platform sync/ })).toBeNull());
    expect(screen.getAllByText("Portal depends on Auth").length).toBeGreaterThan(0);
  });

  it("accepts only the matching changes while a filter is on, and the rest stay in the batch", async () => {
    // covers: AC-069.9, AC-069.11
    const { decide, open } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "+ Filter" }));
    fireEvent.click(screen.getByRole("tab", { name: "Confidence" }));
    fireEvent.change(screen.getByLabelText("Lowest confidence"), { target: { value: "60" } });
    expect(screen.getByText("2 of 3 match")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Batch · Note/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Accept 2 matching" }));
    await waitFor(() => {
      expect(decide).toHaveBeenCalledWith("bulk", { decision: "confirm", ids: ["edge:EDG-11111111-0001", "edge:EDG-11111111-0003"] });
    });
    expect(open.items.map((i) => i.id)).toEqual(["edge:EDG-11111111-0002", "edge:EDG-99999999-0004"]);
  });

  it("rejects every open change of the batch", async () => {
    // covers: AC-069.10
    const { decide } = setup();
    fireEvent.click(await screen.findByRole("button", { name: /^Batch · Note/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Reject batch" }));
    await waitFor(() => {
      expect(decide).toHaveBeenCalledWith("bulk", { decision: "reject", ids: BATCH.items });
    });
  });

  it("AC-073.10: an agent change set shows its kind, title and rationale, and offers no open-note action", async () => {
    // covers: AC-073.10
    const agent: ReviewBatch = { ...BATCH, id: "RUN-33333333-4444", run_id: "RUN-33333333-4444", title: "Ledger ownership", source_kind: "agent", source: "", created_by: "agent", rationale: "The sync note moves the ledger to the platform team" };
    const items = [edge("EDG-33333333-0001", "Ledger owned by Platform", 0.8, agent.id), edge("EDG-33333333-0002", "Billing runs on Ledger", null, agent.id)];
    agent.items = items.map((i) => i.id);
    const caller: ReviewCaller = {
      list: async () => items,
      listQueue: async () => ({ items, batches: [agent] }),
      decide: vi.fn(async () => ({ applied: true })),
      domains: async () => ["systems"],
    };
    render(<View caller={caller} onOpenNote={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Batch · Agent change set/ }));
    const panel = await screen.findByLabelText("Batch");
    expect(within(panel).getByText("Batch · Agent change set")).toBeTruthy();
    expect(within(panel).getByRole("heading", { name: "Ledger ownership" })).toBeTruthy();
    expect(within(panel).getByText(agent.rationale!)).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "Open the note" })).toBeNull();
  });

  it("AC-073.16: rejecting a part says which edge proposals in other parts go with its node proposals", async () => {
    // covers: AC-073.16
    const run = { ...BATCH, run_id: "RUN-55555555-6666", title: "Harbor ops", source_kind: "agent" as const, source: "", created_by: "agent", rationale: "A new team runs the harbor apps" };
    const part1: ReviewBatch = { ...run, id: "RUN-55555555-6666.1", part: 1, parts: 2, items: [] };
    const part2: ReviewBatch = { ...run, id: "RUN-55555555-6666.2", part: 2, parts: 2, items: [] };
    const node: ReviewItem = { ...edge("TM-55555555", "Add Team Harbor ops", null, part1.id), id: "node:TM-55555555", kind: "node", proposal: { type: "Team", title: "Harbor ops" } };
    const near = { ...edge("EDG-55555555-0001", "Dock app owned by Harbor ops", 0.8, part1.id), proposal: { from: "AP-1", type: "OWNED_BY", to: "TM-55555555" } };
    const far = { ...edge("EDG-55555555-0002", "Harbor ops reports into Platform", 0.7, part2.id), proposal: { from: "TM-55555555", type: "REPORTS_INTO", to: "TM-1" } };
    part1.items = [node.id, near.id];
    part2.items = [far.id];
    const items = [node, near, far];
    const caller: ReviewCaller = {
      list: async () => items,
      listQueue: async () => ({ items, batches: [part1, part2] }),
      decide: vi.fn(async () => ({ applied: true })),
      domains: async () => ["systems"],
    };
    render(<View caller={caller} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Batch · Agent change set.*Harbor ops \(1 of 2\)/ }));
    const panel = await screen.findByLabelText("Batch");
    expect(within(panel).getByText("1 open edge proposal in other parts that name a node proposal of this part is rejected too")).toBeTruthy();
  });

  it("draws the batch's changes together as one change graph", async () => {
    // covers: AC-069.7
    setup();
    fireEvent.click(await screen.findByRole("button", { name: /^Batch · Note/ }));
    const panel = await screen.findByLabelText("Batch");
    expect(panel.querySelector(".react-flow")).toBeTruthy();
    expect(within(panel).getByRole("list", { name: "Changes in this batch" }).querySelectorAll("li")).toHaveLength(3);
  });

  it("shows an agent's ingest run as its own batch kind, with no note to open (AC-075.1)", async () => {
    // covers: AC-075.1
    const run: ReviewBatch = { ...BATCH, title: "Agent ingest run: 2 notes", source_kind: "agent_ingest", source: "2 notes", created_by: "agent" };
    const items = [edge("EDG-11111111-0001", "Note describes Ledger", null, run.id), edge("EDG-11111111-0002", "Note describes Kafka", null, run.id)];
    const caller: ReviewCaller = {
      list: async () => items,
      listQueue: async () => ({ items, batches: [{ ...run, items: items.map((i) => i.id) }] }),
      decide: vi.fn(async () => ({ applied: true })),
      domains: async () => ["systems"],
    };
    render(<View caller={caller} onOpenNote={() => undefined} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Batch · Agent ingest run/ }));
    const panel = await screen.findByLabelText("Batch");
    expect(within(panel).getByText("Batch · Agent ingest run")).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "Open the note" })).toBeNull();
    expect(within(panel).getByText("The notes and their front matter stay as they are")).toBeTruthy();
  });
});
