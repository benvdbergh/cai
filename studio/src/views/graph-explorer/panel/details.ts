/**
 * What the node detail panel shows (FEAT-053), as a pure function of the graph.
 *
 * Edges follow the filters (spec default): they come from the visible graph. Notes and sources come
 * from the whole graph, because the filters hide notes and sources on first load and the panel still
 * names them (AC-053.1, AC-053.7).
 */
import { nodeIndex, type ExplorerEdge, type ExplorerGraph, type ExplorerNode } from "../graph.ts";

export const DESCRIBES = "DESCRIBES";
export const HAS_SOURCE = "HAS_SOURCE";

export type Direction = "out" | "in";

export interface EdgeRow {
  edge: ExplorerEdge;
  /** The node at the other end. */
  other: ExplorerNode;
}

export interface EdgeGroup {
  direction: Direction;
  relation: string;
  rows: EdgeRow[];
}

export interface NodeProperty {
  label: string;
  value: string;
}

export interface NodeDetails {
  node: ExplorerNode;
  properties: NodeProperty[];
  groups: EdgeGroup[];
  edgeCount: number;
  /** Notes that describe the node; a selected note lists itself. */
  notes: ExplorerNode[];
  /** Sources the node cites; a selected source lists itself. */
  sources: ExplorerNode[];
}

export function directionLabel(direction: Direction): string {
  return direction === "out" ? "Outgoing" : "Incoming";
}

export function formatConfidence(value: number | null | undefined): string {
  return typeof value === "number" ? value.toFixed(2) : "unknown";
}

function byTitle(a: ExplorerNode, b: ExplorerNode): number {
  return a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
}

/**
 * Note and source links (DESCRIBES, HAS_SOURCE) list under Notes and Sources for an entity or working
 * item. On a note or a source they are its only edges, so they list as edges there.
 */
function listsAsEdge(edge: ExplorerEdge, node: ExplorerNode): boolean {
  if (edge.term !== "engine") return true;
  return node.kind === "note" || node.kind === "source";
}

export function nodeDetails(graph: ExplorerGraph, visible: ExplorerGraph, id: string): NodeDetails | null {
  const all = nodeIndex(graph);
  const node = all.get(id);
  if (!node) return null;

  const groups = new Map<string, EdgeGroup>();
  let edgeCount = 0;
  for (const edge of visible.edges) {
    if (edge.from !== id && edge.to !== id) continue;
    if (!listsAsEdge(edge, node)) continue;
    const direction: Direction = edge.from === id ? "out" : "in";
    const other = all.get(direction === "out" ? edge.to : edge.from);
    if (!other) continue;
    const key = `${direction} ${edge.relation}`;
    let group = groups.get(key);
    if (!group) {
      group = { direction, relation: edge.relation, rows: [] };
      groups.set(key, group);
    }
    group.rows.push({ edge, other });
    edgeCount += 1;
  }
  const sorted = [...groups.values()].sort(
    (a, b) => (a.direction === b.direction ? 0 : a.direction === "out" ? -1 : 1) || a.relation.localeCompare(b.relation),
  );
  for (const group of sorted) {
    group.rows.sort((a, b) => b.edge.confidence - a.edge.confidence || byTitle(a.other, b.other));
  }

  const notes: ExplorerNode[] = [];
  const sources: ExplorerNode[] = [];
  if (node.kind === "note") notes.push(node);
  if (node.kind === "source") sources.push(node);
  for (const edge of graph.edges) {
    if (edge.relation === DESCRIBES && edge.to === id) {
      const note = all.get(edge.from);
      if (note) notes.push(note);
    } else if (edge.relation === HAS_SOURCE && edge.from === id) {
      const source = all.get(edge.to);
      if (source) sources.push(source);
    }
  }
  notes.sort(byTitle);
  sources.sort(byTitle);

  const domain = graph.domains.find((entry) => entry.id === node.domain)?.label ?? node.domain;
  const evidence = notes.length + sources.length;
  const properties: NodeProperty[] = [
    { label: "Type", value: node.type },
    { label: "Domain", value: domain },
    { label: "Layer", value: node.layer },
    { label: "State", value: node.state },
    { label: "Status", value: node.status ?? "not recorded" },
    { label: "Confidence", value: formatConfidence(node.confidence) },
    {
      label: "Evidence",
      value:
        evidence === 0
          ? "none linked"
          : `${notes.length} ${notes.length === 1 ? "note" : "notes"}, ${sources.length} ${sources.length === 1 ? "source" : "sources"}`,
    },
  ];

  return { node, properties, groups: sorted, edgeCount, notes, sources };
}
