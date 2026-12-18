import { describe, expect, it } from "vitest";
import type { ReviewItem } from "./fixture.ts";
import { panelFor } from "./panel.ts";
import { batchTitle, buildRows, bulkGroups, bulkSplit, countKinds, EMPTY_FILTER, isFilterActive, matches, rejectCascade, shownItems, type ReviewBatch } from "./queue.ts";

function item(id: string, kind: ReviewItem["kind"], extra: Partial<ReviewItem> = {}): ReviewItem {
  return { id, kind, target_id: id, confidence: 0.5, evidence: [], cross_domain: false, title: id, path: null, proposal: null, batch: null, ...extra };
}

function batch(id: string, items: string[], extra: Partial<ReviewBatch> = {}): ReviewBatch {
  return { id, run_id: id, part: 1, parts: 1, title: `Batch ${id}`, source_kind: "note", source: `${id}.md`, created_by: "user", created_at: "2026-12-14T08:00:00Z", items, ...extra };
}

const items = [
  item("edge:A", "edge", { batch: "B1", confidence: 0.45, nodes: [{ id: "APP-1", kind: "core", layer: "baseline", state: null, title: "Billing", type: "Application", domain: "systems" }] }),
  item("node:B", "node", { batch: "B1", confidence: 0.9, nodes: [{ id: "PRC-1", kind: "core", layer: "baseline", state: null, title: "Settlement", type: "Process", domain: "processes" }] }),
  item("ambiguous:C", "ambiguous", { batch: "B1", confidence: 0.6 }),
  item("edge:D", "edge", { batch: "B2", confidence: 0.8, proposed_by: "agent" }),
  item("merge:E", "merge", { confidence: 0.93, recorded_at: "2026-12-10T00:00:00Z" }),
];
const batches = [batch("B1", ["edge:A", "node:B", "ambiguous:C"]), batch("B2", ["edge:D"], { created_at: "2026-12-15T08:00:00Z", part: 2, parts: 2 })];

describe("review queue rows (FEAT-069)", () => {
  it("shows a batch as one row and its items never as single rows", () => {
    // covers: AC-069.5
    const rows = buildRows(items, batches, EMPTY_FILTER, "all", "newest");
    expect(rows.map((r) => (r.kind === "batch" ? r.batch.id : r.item.id))).toEqual(["B2", "B1", "merge:E"]);
    const b1 = rows[1]!;
    expect(b1.kind === "batch" && b1.all.length).toBe(3);
    expect(countKinds(items.slice(0, 3))).toBe("1 edge, 1 node, 1 classification");
    expect(batchTitle(batches[1]!)).toBe("Batch B2 (2 of 2)");
  });

  it("filters on kind, confidence, domain, node and proposer, keeping batches with a match", () => {
    // covers: AC-069.11
    const rows = buildRows(items, batches, { ...EMPTY_FILTER, kinds: ["edge"] }, "all", "newest");
    expect(rows.map((r) => (r.kind === "batch" ? `${r.batch.id}:${r.hits.length}/${r.all.length}` : r.item.id))).toEqual(["B2:1/1", "B1:1/3"]);
    expect(matches(items[0]!, { ...EMPTY_FILTER, min: 0.4, max: 0.5 })).toBe(true);
    expect(matches(items[1]!, { ...EMPTY_FILTER, min: 0.4, max: 0.5 })).toBe(false);
    expect(matches(items[1]!, { ...EMPTY_FILTER, domains: ["processes"] })).toBe(true);
    expect(matches(items[0]!, { ...EMPTY_FILTER, nodes: ["PRC-1"] })).toBe(false);
    expect(matches(items[3]!, { ...EMPTY_FILTER, by: ["agent"] })).toBe(true);
    expect(buildRows(items, batches, { ...EMPTY_FILTER, by: ["nobody"] }, "all", "newest")).toEqual([]);
  });

  it("AC-070.19 hides unrated items under a narrowed range unless unrated is chosen", () => {
    // covers: AC-070.19
    const low = item("edge:L", "edge", { confidence: 0.4 });
    const high = item("edge:H", "edge", { confidence: 0.8 });
    const none = item("edge:N", "edge", { confidence: null });
    const range = { ...EMPTY_FILTER, min: 0.3, max: 1 };
    expect([low, high, none].filter((i) => matches(i, range)).map((i) => i.id)).toEqual(["edge:L", "edge:H"]);
    expect([low, high, none].filter((i) => matches(i, { ...range, unrated: true })).map((i) => i.id)).toEqual(["edge:L", "edge:H", "edge:N"]);
    expect(matches(none, EMPTY_FILTER)).toBe(true);
  });

  it("shows only batches or only single changes, with the filters still on", () => {
    // covers: AC-069.12
    expect(buildRows(items, batches, EMPTY_FILTER, "batches", "newest").every((r) => r.kind === "batch")).toBe(true);
    expect(buildRows(items, batches, EMPTY_FILTER, "singles", "newest").map((r) => r.kind === "item" && r.item.id)).toEqual(["merge:E"]);
    expect(buildRows(items, batches, { ...EMPTY_FILTER, kinds: ["edge"] }, "singles", "newest")).toEqual([]);
  });

  it("offers bulk accept only with a filter on", () => {
    // covers: AC-069.13
    expect(isFilterActive(EMPTY_FILTER)).toBe(false);
    expect(isFilterActive({ ...EMPTY_FILTER, text: "billing" })).toBe(true);
  });

  it("bulk accepts edges and nodes, skips a classification and counts per batch", () => {
    // covers: AC-069.14
    const shown = shownItems(buildRows(items, batches, { ...EMPTY_FILTER, min: 0.4 }, "all", "newest"));
    const { accept, skip } = bulkSplit(shown);
    expect(accept.map((i) => i.id).sort()).toEqual(["edge:A", "edge:D", "merge:E", "node:B"]);
    expect(skip.map((i) => i.id)).toEqual(["ambiguous:C"]);
    expect(bulkGroups(accept, batches)).toEqual(["2 from Batch B1", "1 from Batch B2 (2 of 2)", "1 single change"]);
  });

  it("drops a batch whose changes were all decided", () => {
    // covers: AC-069.17
    const rest = items.filter((i) => i.batch !== "B2");
    expect(buildRows(rest, batches, EMPTY_FILTER, "all", "newest").some((r) => r.kind === "batch" && r.batch.id === "B2")).toBe(false);
  });

  it("AC-073.16: a node reject names the open edge proposals of its run, in every part, that it also rejects", () => {
    // covers: AC-073.16
    const node = item("node:TM-new", "node", { target_id: "TM-new", batch: "RUN-1.1", proposal: { type: "Team", title: "Harbor ops" } });
    const queue = [
      node,
      item("edge:E1", "edge", { batch: "RUN-1.1", proposal: { from: "AP-1", type: "OWNED_BY", to: "TM-new" } }),
      item("edge:E2", "edge", { batch: "RUN-1.2", proposal: { from: "TM-new", type: "REPORTS_INTO", to: "TM-1" } }),
      item("edge:E3", "edge", { batch: "RUN-1.2", proposal: { from: "AP-2", type: "USES", to: "AP-3" } }),
      item("edge:E4", "edge", { batch: "RUN-2", proposal: { from: "AP-4", type: "OWNED_BY", to: "TM-new" } }),
    ];
    expect(rejectCascade(node, queue).map((i) => i.id)).toEqual(["edge:E1", "edge:E2"]);
    expect(rejectCascade(queue[1]!, queue)).toEqual([]);
    const panel = panelFor(node, { trusted: 0.6, floor: 0.4, typeDomains: {}, chosenDomain: "", cascade: 2 });
    expect(panel.onReject).toContain("2 open edge proposals of its batch that name it are rejected too");
  });
});
