/**
 * The explorer's data source for the shared detail panel (FEAT-053, FEAT-063), as a pure function
 * of the graph.
 *
 * Edges follow the filters (spec default): they come from the visible graph. Notes and sources come
 * from the whole graph, because the filters hide notes and sources on first load and the panel still
 * names them (AC-053.1, AC-053.7).
 */
import type { DetailEdge, DetailNote, DetailSource, NodeDetail, NodeView } from "../../../graph/index.ts";
import { nodeIndex, type ExplorerEdge, type ExplorerGraph, type ExplorerNode } from "../graph.ts";

export const DESCRIBES = "DESCRIBES";
export const HAS_SOURCE = "HAS_SOURCE";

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

/** One explorer node in the shared vocabulary. */
export function toNodeView(node: ExplorerNode, graph: Pick<ExplorerGraph, "domains">): NodeView {
  return {
    id: node.id,
    title: node.title,
    named: node.title !== "" && node.title !== node.id,
    typeLabel: node.type,
    domain: node.domain,
    domainTitle: graph.domains.find((domain) => domain.id === node.domain)?.label ?? node.domain,
    kind: node.kind,
    layer: node.layer,
    state: node.state,
    status: node.status ?? null,
    confidence: node.confidence ?? null,
  };
}

/** The panel's view of the selected node. `readings` comes from the model when the host has it. */
export function nodeDetails(
  graph: ExplorerGraph,
  visible: ExplorerGraph,
  id: string,
  readings: ReadonlyMap<string, string> = new Map(),
): NodeDetail | null {
  const all = nodeIndex(graph);
  const node = all.get(id);
  if (!node) return null;

  const edges: DetailEdge[] = [];
  for (const edge of visible.edges) {
    if (edge.from !== id && edge.to !== id) continue;
    if (!listsAsEdge(edge, node)) continue;
    const direction = edge.from === id ? "out" : "in";
    const other = all.get(direction === "out" ? edge.to : edge.from);
    if (!other) continue;
    edges.push({
      id: edge.id,
      relation: edge.relation,
      term: edge.term === "engine" ? null : edge.term,
      from: edge.from,
      to: edge.to,
      layer: edge.layer,
      state: edge.state,
      status: edge.status === "proposed" ? "proposed" : null,
      confidence: edge.confidence,
      direction,
      other: toNodeView(other, graph),
      evidence: null,
      validFrom: edge.validFrom,
    });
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

  return {
    node: toNodeView(node, graph),
    summary: null,
    evidenceCount: null,
    edges,
    notes: notes.sort(byTitle).map((note): DetailNote => ({ id: note.id, title: note.title, path: note.path ?? null, primary: false })),
    sources: sources.sort(byTitle).map((source): DetailSource => ({ id: source.id, title: source.title, locator: source.path ?? null })),
    readings,
  };
}

/**
 * Add what only caid's node read has (FEAT-063): the summary, the evidence count, each edge's
 * evidence and valid-from, and which note is primary. The edges stay the ones the filters show.
 */
export function withNodeRead(detail: NodeDetail, read: NodeDetail | null): NodeDetail {
  if (!read || read.node.id !== detail.node.id) return detail;
  const fromRead = new Map(read.edges.map((edge) => [edge.id, edge]));
  const primary = new Set(read.notes.filter((note) => note.primary).map((note) => note.id));
  return {
    ...detail,
    summary: read.summary,
    evidenceCount: read.evidenceCount,
    edges: detail.edges.map((edge) => {
      const live = fromRead.get(edge.id);
      return live ? { ...edge, evidence: live.evidence, validFrom: live.validFrom ?? edge.validFrom } : edge;
    }),
    notes: detail.notes.map((note) => (primary.has(note.id) ? { ...note, primary: true } : note)),
    readings: read.readings,
  };
}
