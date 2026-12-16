/**
 * Filter step of the visible-graph pipeline (FEAT-052), plus the pure helpers the filters panel
 * and later features (path search in FEAT-056) use.
 */
import type { ExplorerEdge, ExplorerGraph, ExplorerNode } from "../graph.ts";
import type { ExplorerState } from "../state.ts";
import { UNMAPPED_TERM, type FiltersState } from "./state.ts";

/** DESCRIBES and HAS_SOURCE carry this term. The notes and sources switches govern them, not the term list. */
const ENGINE_TERM = "engine";

/** The term entry an edge falls under in the relation filter, or null for engine edges. */
export function termOf(edge: Pick<ExplorerEdge, "term">): string | null {
  if (edge.term === ENGINE_TERM) return null;
  return edge.term ?? UNMAPPED_TERM;
}

/** The instant an as-of date stands for: the end of that day (UTC), as caid reads it (FEAT-051). */
function asOfInstant(date: string): number {
  return Date.parse(`${date}T23:59:59.999Z`);
}

/** Whether an edge held at `instant`: started by then (or no known start) and not yet ended. */
export function heldAt(edge: Pick<ExplorerEdge, "validFrom" | "validTo">, instant: number): boolean {
  const from = edge.validFrom === null ? Number.NaN : Date.parse(edge.validFrom);
  const to = edge.validTo === null ? Number.NaN : Date.parse(edge.validTo);
  return (Number.isNaN(from) || from <= instant) && (Number.isNaN(to) || to > instant);
}

export function nodePasses(node: ExplorerNode, filters: FiltersState): boolean {
  const { show } = filters;
  if (node.state === "target" && !show.target) return false;
  switch (node.kind) {
    case "working":
      return show.working;
    case "note":
      return show.notes && !filters.hiddenDomains.includes(node.domain);
    case "source":
      return show.sources && !filters.hiddenDomains.includes(node.domain);
    default:
      return !filters.hiddenDomains.includes(node.domain) && !filters.hiddenTypes.includes(node.type);
  }
}

export function edgePasses(edge: ExplorerEdge, filters: FiltersState, instant: number): boolean {
  if (edge.state === "target" && !filters.show.target) return false;
  if (edge.layer === "working" && !filters.show.working) return false;
  // FEAT-070: a minimum above 0 leaves unrated edges out.
  if (filters.minConfidence > 0 && (edge.confidence === null || edge.confidence < filters.minConfidence - 1e-9)) return false;
  const term = termOf(edge);
  if (term !== null && filters.hiddenTerms.includes(term)) return false;
  return heldAt(edge, instant);
}

/**
 * Apply the filters. Nodes go first; an edge stays when both its ends and the edge itself pass.
 * With orphans off, a node left without edges goes too, except the selected node, so a search
 * hit stays in view (AC-052.5).
 */
export function filterStep(graph: ExplorerGraph, state: ExplorerState, now: number = Date.now()): ExplorerGraph {
  const filters = state.filters;
  const instant = filters.asOf === null ? now : asOfInstant(filters.asOf);
  const nodes = graph.nodes.filter((node) => nodePasses(node, filters));
  const kept = new Set(nodes.map((node) => node.id));
  const edges = graph.edges.filter((edge) => kept.has(edge.from) && kept.has(edge.to) && edgePasses(edge, filters, instant));
  if (filters.show.orphans) return { ...graph, nodes, edges };
  const linked = new Set<string>();
  for (const edge of edges) {
    linked.add(edge.from);
    linked.add(edge.to);
  }
  const selected = state.selection.selectedId;
  return { ...graph, nodes: nodes.filter((node) => linked.has(node.id) || node.id === selected), edges };
}

/** Domains with the number of entities in each, in the model's order. */
export function domainOptions(graph: ExplorerGraph): { id: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const node of graph.nodes) {
    if (node.kind === "entity") counts.set(node.domain, (counts.get(node.domain) ?? 0) + 1);
  }
  return graph.domains.map((domain) => ({ ...domain, count: counts.get(domain.id) ?? 0 }));
}

/** Entity types in the domains that are on, sorted by label. Hidden types stay listed so they can be turned back on. */
export function typeOptions(graph: ExplorerGraph, filters: FiltersState): string[] {
  const types = new Set<string>(filters.hiddenTypes);
  for (const node of graph.nodes) {
    if (node.kind === "entity" && !filters.hiddenDomains.includes(node.domain)) types.add(node.type);
  }
  return [...types].sort((a, b) => a.localeCompare(b));
}

/** Relation terms in the loaded graph, sorted, with `unmapped` last when any relation lacks a term. */
export function termOptions(graph: ExplorerGraph): string[] {
  const terms = new Set<string>();
  let unmapped = false;
  for (const edge of graph.edges) {
    const term = termOf(edge);
    if (term === UNMAPPED_TERM) unmapped = true;
    else if (term !== null) terms.add(term);
  }
  const sorted = [...terms].sort((a, b) => a.localeCompare(b));
  return unmapped ? [...sorted, UNMAPPED_TERM] : sorted;
}

/**
 * Nodes whose title or ID contains the query, case ignored, across the whole loaded graph
 * (hidden nodes included). An exact ID match comes first, then titles that start with the query.
 */
export function searchNodes(graph: ExplorerGraph, query: string, limit = 8): ExplorerNode[] {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return [];
  const rank = (node: ExplorerNode): number => {
    const id = node.id.toLowerCase();
    const title = node.title.toLowerCase();
    if (id === q) return 0;
    if (title === q) return 1;
    if (title.startsWith(q) || id.startsWith(q)) return 2;
    return 3;
  };
  return graph.nodes
    .filter((node) => node.title.toLowerCase().includes(q) || node.id.toLowerCase().includes(q))
    .map((node) => ({ node, rank: rank(node) }))
    .sort((a, b) => a.rank - b.rank || a.node.title.localeCompare(b.node.title))
    .slice(0, limit)
    .map((entry) => entry.node);
}
