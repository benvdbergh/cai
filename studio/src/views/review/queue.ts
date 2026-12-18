// Review queue list logic (FEAT-069): batches, filters, sort and the filtered bulk accept.
// Pure functions, so the view stays thin and tests need no DOM.
import type { ReviewItem, ReviewKind } from "./fixture.ts";

/** One batch as `GET /review` returns it (FEAT-069). */
export interface ReviewBatch {
  id: string;
  run_id: string;
  part: number;
  parts: number;
  title: string;
  source_kind: "note" | "folder_plan" | "inbox" | "agent" | "agent_ingest";
  source: string;
  created_by: string | null;
  created_at: string;
  /** An agent change set's rationale (FEAT-073). */
  rationale?: string;
  items: string[];
}

export type QueueView = "all" | "batches" | "singles";
export type QueueSort = "newest" | "confidence";

export interface QueueFilter {
  kinds: ReviewKind[];
  domains: string[];
  /** Node ids. */
  nodes: string[];
  by: string[];
  min: number;
  max: number;
  /** Also show unrated items when the range is narrowed (FEAT-070). */
  unrated: boolean;
  text: string;
}

export const EMPTY_FILTER: QueueFilter = { kinds: [], domains: [], nodes: [], by: [], min: 0, max: 1, unrated: false, text: "" };

/** Kinds a bulk accept writes. The others need a decision of their own. */
export const BULK_KINDS = new Set<ReviewKind>(["edge", "node", "promotion", "merge", "realization"]);

export const KIND_LABELS: Record<ReviewKind, string> = {
  edge: "Edge",
  node: "Node",
  merge: "Merge",
  promotion: "Promotion",
  realization: "Realization",
  ambiguous: "Classification",
  unclassified: "Unclassified",
  unlinked_note: "Unlinked note",
  model_proposal: "Model proposal",
};

const PLURAL: Record<ReviewKind, [string, string]> = {
  edge: ["edge", "edges"],
  node: ["node", "nodes"],
  merge: ["merge", "merges"],
  promotion: ["promotion", "promotions"],
  realization: ["realization", "realizations"],
  ambiguous: ["classification", "classifications"],
  unclassified: ["unclassified note", "unclassified notes"],
  unlinked_note: ["unlinked note", "unlinked notes"],
  model_proposal: ["model proposal", "model proposals"],
};

export const SOURCE_LABELS: Record<ReviewBatch["source_kind"], string> = {
  note: "Note",
  folder_plan: "Folder plan",
  inbox: "Inbox",
  agent: "Agent change set",
  agent_ingest: "Agent ingest run",
};

export function isFilterActive(f: QueueFilter): boolean {
  return f.kinds.length + f.domains.length + f.nodes.length + f.by.length > 0 || f.min > 0 || f.max < 1 || f.text.trim() !== "";
}

function domainsOf(item: ReviewItem): string[] {
  return [...new Set((item.nodes ?? []).flatMap((n) => (n.domain ? [n.domain] : [])))];
}

/** Does the item pass every filter? An unrated item passes a narrowed confidence range only when the person also chose "unrated". */
export function matches(item: ReviewItem, f: QueueFilter): boolean {
  if (f.kinds.length > 0 && !f.kinds.includes(item.kind)) return false;
  if (f.min > 0 || f.max < 1) {
    if (item.confidence === null ? !f.unrated : item.confidence < f.min - 1e-9 || item.confidence > f.max + 1e-9) return false;
  }
  if (f.domains.length > 0 && !domainsOf(item).some((d) => f.domains.includes(d))) return false;
  if (f.nodes.length > 0 && !(item.nodes ?? []).some((n) => f.nodes.includes(n.id))) return false;
  if (f.by.length > 0 && !f.by.includes(item.proposed_by ?? "")) return false;
  const text = f.text.trim().toLowerCase();
  if (text !== "") {
    const hay = [item.title ?? "", item.path ?? "", item.target_id, ...item.evidence, ...(item.nodes ?? []).map((n) => n.title)].join(" ").toLowerCase();
    if (!hay.includes(text)) return false;
  }
  return true;
}

export type QueueRow =
  | { kind: "batch"; batch: ReviewBatch; all: ReviewItem[]; hits: ReviewItem[] }
  | { kind: "item"; item: ReviewItem };

function newest(items: ReviewItem[]): string {
  return items.reduce((latest, item) => ((item.recorded_at ?? "") > latest ? (item.recorded_at ?? "") : latest), "");
}

function topConfidence(items: ReviewItem[]): number {
  return items.reduce((top, item) => Math.max(top, item.confidence ?? -1), -1);
}

/** The open items of each batch, in the batch's order. A batch id an item names but the list lacks is ignored. */
export function batchItems(items: ReviewItem[], batches: ReviewBatch[]): Map<string, ReviewItem[]> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const out = new Map<string, ReviewItem[]>();
  for (const b of batches) out.set(b.id, b.items.flatMap((id) => byId.get(id) ?? []));
  return out;
}

/** The list: batches with at least one match, and single changes that match (AC-069.5, AC-069.11, AC-069.12). */
export function buildRows(items: ReviewItem[], batches: ReviewBatch[], f: QueueFilter, view: QueueView, sort: QueueSort): QueueRow[] {
  const groups = batchItems(items, batches);
  const inBatch = new Set([...groups.values()].flat().map((item) => item.id));
  const rows: { row: QueueRow; time: string; conf: number }[] = [];
  if (view !== "singles") {
    for (const b of batches) {
      const all = groups.get(b.id) ?? [];
      const hits = all.filter((item) => matches(item, f));
      if (all.length === 0 || hits.length === 0) continue;
      rows.push({ row: { kind: "batch", batch: b, all, hits }, time: b.created_at || newest(all), conf: topConfidence(hits) });
    }
  }
  if (view !== "batches") {
    for (const item of items) {
      if (inBatch.has(item.id) || !matches(item, f)) continue;
      rows.push({ row: { kind: "item", item }, time: item.recorded_at ?? "", conf: item.confidence ?? -1 });
    }
  }
  rows.sort((a, b) => (sort === "confidence" ? b.conf - a.conf || b.time.localeCompare(a.time) : b.time.localeCompare(a.time) || b.conf - a.conf));
  return rows.map((r) => r.row);
}

/** The items the rows show: every hit of a batch and every single change. */
export function shownItems(rows: QueueRow[]): ReviewItem[] {
  return rows.flatMap((row) => (row.kind === "batch" ? row.hits : [row.item]));
}

/** Split items into those a bulk accept writes and those it skips (AC-069.14). */
export function bulkSplit(items: ReviewItem[]): { accept: ReviewItem[]; skip: ReviewItem[] } {
  return { accept: items.filter((item) => BULK_KINDS.has(item.kind)), skip: items.filter((item) => !BULK_KINDS.has(item.kind)) };
}

/** "3 edges, 1 node" */
export function countKinds(items: ReviewItem[]): string {
  const counts = new Map<ReviewKind, number>();
  for (const item of items) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([kind, n]) => `${n} ${PLURAL[kind][n === 1 ? 0 : 1]}`)
    .join(", ");
}

export function batchTitle(b: ReviewBatch): string {
  return b.parts > 1 ? `${b.title} (${b.part} of ${b.parts})` : b.title;
}

/** One line per batch and one for single changes, for the bulk confirmation. */
export function bulkGroups(items: ReviewItem[], batches: ReviewBatch[]): string[] {
  const lines: string[] = [];
  for (const b of batches) {
    const n = items.filter((item) => item.batch === b.id).length;
    if (n > 0) lines.push(`${n} from ${batchTitle(b)}`);
  }
  const known = new Set(batches.map((b) => b.id));
  const singles = items.filter((item) => !item.batch || !known.has(item.batch)).length;
  if (singles > 0) lines.push(`${singles} ${singles === 1 ? "single change" : "single changes"}`);
  return lines;
}

export interface FacetOption {
  value: string;
  label: string;
  count: number;
}

/** Filter choices with counts over all open items. */
export function facets(items: ReviewItem[]): { kinds: FacetOption[]; domains: FacetOption[]; nodes: FacetOption[]; by: FacetOption[] } {
  const tally = <K extends string>(values: [K, string][]) => {
    const map = new Map<K, FacetOption>();
    for (const [value, label] of values) {
      const row = map.get(value) ?? { value, label, count: 0 };
      row.count++;
      map.set(value, row);
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  };
  return {
    kinds: tally(items.map((item) => [item.kind, KIND_LABELS[item.kind]] as [string, string])),
    domains: tally(items.flatMap((item) => domainsOf(item).map((d) => [d, d] as [string, string]))),
    nodes: tally(items.flatMap((item) => [...new Map((item.nodes ?? []).map((n) => [n.id, n.title])).entries()] as [string, string][])),
    by: tally(items.flatMap((item) => (item.proposed_by ? [[item.proposed_by, item.proposed_by] as [string, string]] : []))),
  };
}

/** Open items per tenth of confidence, for the range filter. */
export function histogram(items: ReviewItem[]): number[] {
  const bins = Array.from({ length: 10 }, () => 0);
  for (const item of items) if (item.confidence !== null) bins[Math.min(9, Math.max(0, Math.floor(item.confidence * 10)))]!++;
  return bins;
}

/** The run of a batch part: `RUN-x.2` is part 2 of `RUN-x`. */
export function runOf(batch: string): string {
  return batch.replace(/\.\d+$/, "");
}

/** The open edge proposals that rejecting a node proposal also rejects: those of its run, in any part, that name it (AC-073.16). */
export function rejectCascade(node: ReviewItem, items: ReviewItem[]): ReviewItem[] {
  if (node.kind !== "node" || !node.batch) return [];
  const run = runOf(node.batch);
  return items.filter(
    (item) => item.kind === "edge" && !!item.batch && runOf(item.batch) === run && (item.proposal?.from === node.target_id || item.proposal?.to === node.target_id),
  );
}

/** The batch of an item, when the list names one. */
export function batchOf(item: ReviewItem, batches: ReviewBatch[]): ReviewBatch | undefined {
  return item.batch ? batches.find((b) => b.id === item.batch) : undefined;
}
