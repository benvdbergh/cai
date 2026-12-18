// Batch panel (FEAT-069): everything one ingest proposes, drawn as one change graph, with what
// accepting and rejecting the batch does. Each change can still be opened and decided on its own.
import { useMemo } from "react";
import { ChangeGraph, type ChangeEdge, type ChangeNode, type ChangeSet } from "../../graph/index.ts";
import type { ReviewItem } from "./fixture.ts";
import type { PanelModel } from "./panel.ts";
import { batchTitle, bulkSplit, countKinds, KIND_LABELS, rejectCascade, SOURCE_LABELS, type ReviewBatch } from "./queue.ts";

const RANK: Record<string, number> = { added: 4, removed: 3, changed: 2, unchanged: 1 };

/** Join the change sets of a batch's items into one drawing. A node the batch proposes and an edge that names it become one node. */
export function batchChange(parts: { itemId: string; change: ChangeSet }[]): ChangeSet {
  const nodes = new Map<string, ChangeNode>();
  const edges = new Map<string, ChangeEdge>();
  for (const { itemId, change } of parts) {
    const key = (node: ChangeNode | undefined, id: string): string => {
      if (id.startsWith("new:")) return id.slice(4);
      if (node && node.ref === null) return `${itemId}/${id}`;
      return node?.ref ?? id;
    };
    const local = new Map(change.nodes.map((node) => [node.id, node]));
    for (const node of change.nodes) {
      const id = key(node, node.id);
      const prior = nodes.get(id);
      if (!prior || (RANK[node.change ?? "unchanged"] ?? 0) > (RANK[prior.change ?? "unchanged"] ?? 0)) nodes.set(id, { ...node, id });
    }
    for (const edge of change.edges) {
      const from = key(local.get(edge.from), edge.from);
      const to = key(local.get(edge.to), edge.to);
      edges.set(`${edge.id}|${from}|${to}`, { ...edge, id: `${itemId}/${edge.id}`, from, to });
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

export interface BatchPanelProps {
  batch: ReviewBatch;
  /** Its open items. */
  items: ReviewItem[];
  /** Every open item in the queue, for the edges in other parts that a node reject also rejects. */
  queue?: ReviewItem[];
  /** The items the filters show, when a filter is on. */
  hits: ReviewItem[] | null;
  models: Map<string, PanelModel>;
  busy: boolean;
  onOpenItem: (id: string) => void;
  onAccept: (ids: string[]) => void;
  onReject: (ids: string[]) => void;
  onOpenNote?: (path: string) => void;
}

export function BatchPanel({ batch, items, queue = [], hits, models, busy, onOpenItem, onAccept, onReject, onOpenNote }: BatchPanelProps) {
  const filtered = hits !== null && hits.length < items.length;
  const target = filtered ? hits : items;
  const { accept, skip } = bulkSplit(target);
  const change = useMemo(
    () => batchChange(items.flatMap((item) => (models.get(item.id) ? [{ itemId: item.id, change: models.get(item.id)!.change }] : []))),
    [items, models],
  );
  const left = items.length - accept.length;
  const elsewhere = new Set(items.flatMap((item) => rejectCascade(item, queue)).filter((edge) => !items.includes(edge))).size;
  const acceptLabel = filtered ? `Accept ${accept.length} matching` : accept.length === items.length ? `Accept all ${accept.length}` : `Accept ${accept.length} of ${items.length}`;
  const openFirstNaming = (node: ChangeNode) => {
    const hit = items.find((item) => (item.nodes ?? []).some((n) => n.id === node.ref) || item.target_id === node.ref);
    if (hit) onOpenItem(hit.id);
  };
  return (
    <div className="rq-panel rq-batch" aria-label="Batch">
      <header className="rq-head">
        <p className="rq-kicker">
          <span className="review-kind rq-batch-kind">Batch · {SOURCE_LABELS[batch.source_kind]}</span>
          <span className="rq-mono rq-muted">{batch.id}</span>
        </p>
        <h2>{batchTitle(batch)}</h2>
        <p className="rq-muted rq-small">
          {items.length} open: {countKinds(items)}
          {batch.created_by ? ` · by ${batch.created_by}` : ""}
        </p>
      </header>
      {batch.source_kind === "agent" ? (
        // An agent change set has no source file: it shows why the agent filed it (FEAT-073).
        <div className="rq-batch-source">
          <span>{batch.rationale || "No rationale recorded"}</span>
        </div>
      ) : (
        <div className="rq-batch-source">
          <span className="rq-mono">{batch.source || "Source not recorded"}</span>
          {batch.source_kind === "note" && batch.source && onOpenNote ? (
            <button type="button" className="cai-button" onClick={() => onOpenNote(batch.source)}>
              Open the note
            </button>
          ) : null}
        </div>
      )}
      <div className="rq-well">
        <p className="rq-muted rq-small">What this batch changes in the graph. Select a node to review the change that names it.</p>
        <ChangeGraph change={change} onOpen={openFirstNaming} />
      </div>
      <ul className="rq-batch-items" aria-label="Changes in this batch">
        {items.map((item) => {
          const model = models.get(item.id);
          const dim = filtered && !hits!.includes(item);
          return (
            <li key={item.id} className={dim ? "is-dim" : undefined}>
              <span className="rq-batch-item-main">
                <span className="review-kind">{model?.kindLabel ?? KIND_LABELS[item.kind]}</span>
                <span>{model?.title ?? item.title ?? item.target_id}</span>
                {!dim && skip.includes(item) ? <span className="rq-muted rq-small">Needs a decision of its own</span> : null}
              </span>
              <span className="rq-mono">{item.confidence === null ? "Not rated" : item.confidence.toFixed(2)}</span>
              <button type="button" className="cai-button" onClick={() => onOpenItem(item.id)}>
                Review
              </button>
            </li>
          );
        })}
      </ul>
      <div className="rq-outcomes">
        <div>
          <p className="rq-outcome-head">Accept</p>
          <ul className="rq-outcome rq-outcome-accept">
            <li>{accept.length} {accept.length === 1 ? "change is" : "changes are"} written, each as its own accept would, whatever its confidence</li>
            <li>{left > 0 ? `${left} stay open in this batch` : "The batch leaves the queue"}</li>
          </ul>
        </div>
        <div>
          <p className="rq-outcome-head">Reject batch</p>
          <ul className="rq-outcome">
            <li>All {items.length} open changes are kept as rejected</li>
            {elsewhere > 0 ? (
              <li>
                {elsewhere} open {elsewhere === 1 ? "edge proposal" : "edge proposals"} in other parts that name a node proposal of this part {elsewhere === 1 ? "is" : "are"} rejected too
              </li>
            ) : null}
            <li>
              {batch.source_kind === "agent"
                ? "The current graph stays as it is"
                : batch.source_kind === "agent_ingest"
                  ? "The notes and their front matter stay as they are"
                  : "The source and its ingest commit stay"}
            </li>
          </ul>
        </div>
      </div>
      <div className="review-actions rq-actions">
        <button type="button" className="cai-button-primary" disabled={busy || accept.length === 0} onClick={() => onAccept(accept.map((item) => item.id))}>
          {acceptLabel}
        </button>
        <button type="button" className="cai-button review-reject" disabled={busy} onClick={() => onReject(items.map((item) => item.id))}>
          Reject batch
        </button>
      </div>
    </div>
  );
}
