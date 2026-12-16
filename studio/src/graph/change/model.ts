/**
 * The change set every change graph draws (FEAT-064): nodes and edges, each with a change tone
 * (02 principle 2). A surface such as the Review queue builds the set; the drawing, its layout and
 * its one-sentence description come from here.
 */
import type { LayoutKind } from "../layout/service.ts";
import type { EdgeView, NodeView } from "../model.ts";
import { CHANGE_TONES } from "../rules.ts";

export interface ProposedValue {
  label: string;
  value: string;
}

/** `id` is the node's key in the drawing; `ref` is the graph node it stands for. */
export interface ChangeNode extends NodeView {
  /** The graph node the detail panel opens, or null when the node has no ID yet (AC-064.8). */
  ref: string | null;
  /** A choice the user makes in the drawing, such as a candidate domain (AC-064.10). */
  pick?: string;
  /** The `pick` the user made (AC-059.12). */
  chosen?: boolean;
  /** What a proposal sets on a node that has no ID yet (AC-064.8). */
  proposed?: readonly ProposedValue[];
}

export type ChangeEdge = EdgeView;

export interface ChangeSet {
  nodes: readonly ChangeNode[];
  edges: readonly ChangeEdge[];
}

function isChain(ids: readonly string[], edges: readonly ChangeEdge[]): boolean {
  if (edges.length !== ids.length - 1) return false;
  return ids.slice(1).every((to, i) => edges.some((edge) => edge.from === ids[i] && edge.to === to));
}

function isFan(ids: readonly string[], edges: readonly ChangeEdge[]): boolean {
  const [hub, ...spokes] = ids;
  if (edges.length !== spokes.length || !edges.every((edge) => edge.from === hub)) return false;
  const ends = new Set(edges.map((edge) => edge.to));
  return ends.size === spokes.length && spokes.every((id) => ends.has(id));
}

/** A pair, a row and a fan use fixed layouts with no ELK.js (AC-064.11); a larger set is layered. */
export function changeLayout(change: ChangeSet): LayoutKind {
  const ids = change.nodes.map((node) => node.id);
  if (change.edges.length === 0) return ids.length <= 3 ? "row" : "grid";
  if (isChain(ids, change.edges)) return ids.length === 2 ? "pair" : "row";
  if (isFan(ids, change.edges)) return "fan";
  return "layered";
}

function tone(item: { change?: NodeView["change"] }, note?: string): string {
  const parts = [item.change ? CHANGE_TONES[item.change].badge : null, note ?? null].filter((part): part is string => part !== null);
  return parts.length > 0 ? ` (${parts.join(", ")})` : "";
}

/** One sentence that says what the change does, for screen readers (AC-064.6). */
export function describeChange(change: ChangeSet): string {
  const byId = new Map(change.nodes.map((node) => [node.id, node]));
  const title = (id: string) => byId.get(id)?.title ?? id;
  const linked = new Set<string>();
  const parts = change.edges.map((edge) => {
    linked.add(edge.from);
    linked.add(edge.to);
    return `${title(edge.from)} ${edge.relation} ${title(edge.to)}${tone(edge, edge.note)}`;
  });
  for (const node of change.nodes) {
    if (node.chosen) parts.push(`${node.title} (chosen)`);
    else if (!linked.has(node.id) || (node.change && node.change !== "unchanged")) parts.push(`${node.title}${tone(node)}`);
  }
  return `${parts.join("; ")}.`;
}
