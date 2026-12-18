// Review batches (FEAT-069, FEAT-073): the proposals one ingest run or one agent change set made, reviewed together.
// The queue stays a query over the graph (01 · Review queue). A run stamps `review_run` on what it
// proposes, and the list groups open items by that stamp, in parts of at most the batch size.
import type { EdgeInput, NodeInput, NodePatch, Store } from "../store/index.ts";
import { mintId } from "../graph/index.ts";
import type { ReviewItem } from "./queue.ts";

/** Default largest batch, in changes (FEAT-069 AC-069.3). */
export const DEFAULT_MAX_BATCH_SIZE = 15;

/** The run stamped on each proposal it makes. */
export interface ReviewRun {
  id: string;
  /** Short title from the source, such as the note's title or the folder. */
  title: string;
  /** What produced it: note extraction, a folder plan, the inbox, an agent change set (FEAT-073), or an agent's ingest run (FEAT-075). */
  source_kind: "note" | "folder_plan" | "inbox" | "agent" | "agent_ingest";
  /** Vault path or folder of the source. Empty for an agent change set. */
  source: string;
  created_by: string | null;
  created_at: string;
  /** Why the agent filed the change set (FEAT-073). */
  rationale?: string;
}

/** One batch as `GET /review` returns it. */
export interface ReviewBatch {
  id: string;
  run_id: string;
  /** 1-based part of the run, and how many parts it has. */
  part: number;
  parts: number;
  title: string;
  source_kind: ReviewRun["source_kind"];
  source: string;
  created_by: string | null;
  created_at: string;
  /** The change set's rationale; left out for other runs. */
  rationale?: string;
  /** Queue ids of its open items, in the order the run made them. */
  items: string[];
}

export function newReviewRun(fields: Omit<ReviewRun, "id" | "created_at">): ReviewRun {
  return { id: mintId("RUN"), created_at: new Date().toISOString(), ...fields };
}

/** Props keys that make a node an open review item. */
const PROPOSAL_KEYS = ["ambiguous_classification", "unclassified", "promotion_proposal", "merge_proposal", "realization_candidate", "model_proposal", "ingest_proposal"];

function nodeNeedsStamp(n: NodeInput): boolean {
  if (n.status === "proposed") return true;
  if (n.kind === "note") return true;
  return PROPOSAL_KEYS.some((k) => n.props?.[k] !== undefined && n.props?.[k] !== null && n.props?.[k] !== false);
}

/**
 * A store whose writes stamp `review_run` on every proposal, proposed note and proposal mark they make.
 * Everything else passes through. An open proposal that an earlier run made keeps its batch.
 */
export function stampReviewRun(store: Store, run: ReviewRun): Store {
  const g = store.graph;
  const mark = async (id: string) => {
    await g.updateNode(id, { props: { review_run: run } });
  };
  const graph = new Proxy(g, {
    get(target, key) {
      if (key === "writeEdge") {
        return async (e: EdgeInput) => target.writeEdge(e.status === "proposed" ? { ...e, props: { ...(e.props ?? {}), review_run: run } } : e);
      }
      if (key === "writeNode" || key === "replaceNode") {
        return async (n: NodeInput) => {
          await (key === "writeNode" ? target.writeNode(n) : target.replaceNode(n));
          if (nodeNeedsStamp(n)) await mark(n.id);
        };
      }
      if (key === "updateNode") {
        return async (id: string, patch: NodePatch) => {
          const props = patch.props;
          const proposes = props && PROPOSAL_KEYS.some((k) => props[k] !== undefined && props[k] !== null && props[k] !== false);
          await target.updateNode(id, proposes ? { ...patch, props: { ...props, review_run: run } } : patch);
        };
      }
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return new Proxy(store, {
    get(target, key) {
      if (key === "graph") return graph;
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function asRun(v: unknown): ReviewRun | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.title !== "string") return undefined;
  const kind = r.source_kind === "folder_plan" || r.source_kind === "inbox" || r.source_kind === "agent" || r.source_kind === "agent_ingest" ? r.source_kind : "note";
  return {
    id: r.id,
    title: r.title,
    source_kind: kind,
    source: typeof r.source === "string" ? r.source : "",
    created_by: typeof r.created_by === "string" ? r.created_by : null,
    created_at: typeof r.created_at === "string" ? r.created_at : "",
    ...(typeof r.rationale === "string" && r.rationale !== "" ? { rationale: r.rationale } : {}),
  };
}

/** Symbol key under which a listed item carries its run. JSON leaves it out. */
export const RUN: unique symbol = Symbol("review_run");

/** The run stored on an edge or node, if any. */
export function runOf(props: Record<string, unknown> | undefined): ReviewRun | undefined {
  return asRun(props?.review_run);
}

/**
 * Group items by their run into batches of at most `maxSize` (FEAT-069 AC-069.1, AC-069.2).
 * A new node stays in the part of the first edge that names it, so a part may hold one more.
 * Sets `batch` on each item. Items without a run stay single (AC-069.4).
 */
export function groupBatches(items: ReviewItem[], maxSize: number = DEFAULT_MAX_BATCH_SIZE): ReviewBatch[] {
  const size = Number.isInteger(maxSize) && maxSize > 0 ? maxSize : DEFAULT_MAX_BATCH_SIZE;
  const byRun = new Map<string, { run: ReviewRun; items: ReviewItem[] }>();
  for (const item of items) {
    item.batch = null;
    const run = (item as { [RUN]?: ReviewRun })[RUN];
    if (!run) continue;
    const entry = byRun.get(run.id) ?? { run, items: [] };
    entry.items.push(item);
    byRun.set(run.id, entry);
  }
  const batches: ReviewBatch[] = [];
  for (const { run, items: list } of byRun.values()) {
    // Order: new nodes right before the first edge that names them, then the rest by time and id.
    const sorted = [...list].sort((a, b) => (a.recorded_at ?? "").localeCompare(b.recorded_at ?? "") || a.id.localeCompare(b.id));
    const parts: ReviewItem[][] = [];
    let current: ReviewItem[] = [];
    const placed = new Set<string>();
    const nodesFirst = new Map(sorted.filter((i) => i.kind === "node").map((i) => [i.target_id, i]));
    for (const item of sorted) {
      if (placed.has(item.id)) continue;
      const group: ReviewItem[] = [item];
      if (item.kind === "edge") {
        for (const end of [item.proposal?.from, item.proposal?.to]) {
          const node = typeof end === "string" ? nodesFirst.get(end) : undefined;
          if (node && !placed.has(node.id)) group.unshift(node);
        }
      }
      // A part may run over by the nodes its last edge needs.
      if (current.length >= size) {
        parts.push(current);
        current = [];
      }
      for (const g of group) {
        placed.add(g.id);
        current.push(g);
      }
    }
    if (current.length > 0) parts.push(current);
    parts.forEach((part, i) => {
      const id = parts.length === 1 ? run.id : `${run.id}.${i + 1}`;
      for (const item of part) item.batch = id;
      batches.push({
        id,
        run_id: run.id,
        part: i + 1,
        parts: parts.length,
        title: run.title,
        source_kind: run.source_kind,
        source: run.source,
        created_by: run.created_by,
        created_at: run.created_at,
        ...(run.rationale ? { rationale: run.rationale } : {}),
        items: part.map((x) => x.id),
      });
    });
  }
  return batches.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
}

/** A copy of the item without its run key. */
export function withoutRun(item: ReviewItem): ReviewItem {
  const copy = { ...item } as ReviewItem & { [RUN]?: ReviewRun };
  delete copy[RUN];
  return copy;
}
