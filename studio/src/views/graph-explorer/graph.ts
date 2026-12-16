/**
 * The data contract of the Graph explorer (FEAT-045).
 *
 * The sample fixture and the live read from caid (FEAT-051) both produce an `ExplorerGraph`.
 * Every later explorer feature reads this shape and nothing else.
 */
import { neighborhood } from "../../graph/index.ts";

/** Entity: a typed core element. Working: a MEM- item. Note and source: the vault's NOTE- and SRC- nodes. */
export type NodeKind = "entity" | "working" | "note" | "source";
export type Layer = "core" | "working";
/** Baseline is how things are; target is planned (03 · State). */
export type ElementState = "baseline" | "target";
export type EdgeStatus = "confirmed" | "proposed";

export interface ExplorerDomain {
  id: string;
  label: string;
}

export interface ExplorerNode {
  id: string;
  title: string;
  kind: NodeKind;
  layer: Layer;
  /** The entity type's label, such as "Application". Working items, notes and sources name their kind. */
  type: string;
  /** Domain id. Working items, notes and sources carry the domain of the node they hang off. */
  domain: string;
  state: ElementState;
  /** Vault path of a note, or the locator of a source. */
  path?: string;
  /** The node's confidence, when the read carries it. */
  confidence?: number | null;
  /** The node's lifecycle status, such as "active" or "draft", when the read carries it. */
  status?: string | null;
}

export interface ExplorerEdge {
  id: string;
  from: string;
  to: string;
  relation: string;
  /** The relation vocabulary term, or null when the relation is unmapped. DESCRIBES and HAS_SOURCE use "engine". */
  term: string | null;
  layer: Layer;
  state: ElementState;
  /** The edge's strength, or null when nobody rated it (FEAT-070). */
  confidence: number | null;
  status: EdgeStatus;
  /** ISO date, or null when unknown. */
  validFrom: string | null;
  /** ISO date, or null while the edge still holds. */
  validTo: string | null;
}

export interface ExplorerGraph {
  /** Domains in the model's order. */
  domains: ExplorerDomain[];
  nodes: ExplorerNode[];
  edges: ExplorerEdge[];
  /** True when a bound cut the result (AC-051.5). */
  truncated: boolean;
  /** The workspace's `minimum_confidence.explorer`: below it an edge is coloured as low confidence (FEAT-070). Default LOW_CONFIDENCE. */
  lowConfidence?: number;
}

export const EMPTY_GRAPH: ExplorerGraph = { domains: [], nodes: [], edges: [], truncated: false };

/** Core IDs: a type prefix, eight hex digits and four hex digits (03 · IDs, D42). */
const CORE_ID = /^[A-Z]{2,4}-[0-9a-f]{8}-[0-9a-f]{4}$/;

export function isCoreId(id: string): boolean {
  return CORE_ID.test(id);
}

export function nodeIndex(graph: Pick<ExplorerGraph, "nodes">): Map<string, ExplorerNode> {
  return new Map(graph.nodes.map((node) => [node.id, node]));
}

/** Number of edges touching each node. */
export function degrees(edges: readonly ExplorerEdge[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const edge of edges) {
    out.set(edge.from, (out.get(edge.from) ?? 0) + 1);
    out.set(edge.to, (out.get(edge.to) ?? 0) + 1);
  }
  return out;
}

/** The node and every node one edge away, with the edges between them (the shared rule, FEAT-062). */
export const directNeighbors = neighborhood;
