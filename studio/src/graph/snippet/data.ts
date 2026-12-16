/**
 * What a neighborhood snippet draws (FEAT-065): one or more start nodes, their direct neighbors and
 * the edges between them, from the shared detail panel's read. Many neighbors through one relation
 * and direction fold into one group node with a count. The snippet has its own fixed layout, so it
 * never loads ELK.js (AC-065.13).
 */
import type { ChangeSet } from "../change/model.ts";
import { directionLabel, groupEdges, type DetailEdge, type Direction } from "../detail/data.ts";
import type { FlatNode, PlacedNode } from "../layout/elk-layout.ts";
import type { LayoutService } from "../layout/service.ts";
import type { EdgeView, NodeView } from "../model.ts";
import { isTarget } from "../rules.ts";

/** More neighbors than this through one relation and direction fold into a group (open question default). */
export const GROUP_SIZE = 5;

export interface SnippetGroup {
  /** The group node's ID in the drawing. */
  id: string;
  direction: Direction;
  relation: string;
  count: number;
  unfolded: boolean;
}

/** Incoming neighbors on the left of the start nodes, outgoing on the right. */
export type Side = "in" | "start" | "out";

/** One start node with its direct edges. */
export interface Neighborhood {
  start: NodeView;
  edges: readonly DetailEdge[];
}

export interface Snippet {
  starts: NodeView[];
  nodes: NodeView[];
  edges: EdgeView[];
  side: ReadonlyMap<string, Side>;
  /** Every relation with more than GROUP_SIZE neighbors, folded or not. */
  groups: SnippetGroup[];
  neighborCount: number;
  relationCount: number;
}

export interface SnippetOptions {
  includeTarget?: boolean;
  includeWorking?: boolean;
  /** Group IDs the user unfolded. */
  unfolded?: ReadonlySet<string>;
}

export function groupId(startId: string, direction: Direction, relation: string): string {
  return `group:${startId}:${direction}:${relation}`;
}

/** Target and working neighbors show only when the host view shows them (AC-065.10). */
export function visibleEdges(edges: readonly DetailEdge[], options: SnippetOptions = {}): DetailEdge[] {
  return edges.filter(
    (edge) =>
      (options.includeTarget || (!isTarget(edge) && !isTarget(edge.other))) &&
      (options.includeWorking || (edge.layer !== "working" && edge.other.layer !== "working")),
  );
}

function groupNode(group: SnippetGroup): NodeView {
  return {
    id: group.id,
    title: `${group.count} linked nodes`,
    named: true,
    typeLabel: "Group",
    domain: null,
    domainTitle: `${directionLabel(group.direction)} ${group.relation}`,
    kind: "entity",
    layer: "core",
    state: "baseline",
    status: null,
    confidence: null,
  };
}

function edgeView(edge: DetailEdge): EdgeView {
  const { id, relation, term, from, to, layer, state, status, confidence } = edge;
  return { id, relation, term, from, to, layer, state, status, confidence };
}

export function buildSnippet(start: NodeView, edges: readonly DetailEdge[], options: SnippetOptions = {}): Snippet {
  return buildNeighborhood([{ start, edges }], options);
}

/** The start nodes stand in the middle; an edge between two start nodes always draws and never folds. */
export function buildNeighborhood(starts: readonly Neighborhood[], options: SnippetOptions = {}): Snippet {
  const unfolded = options.unfolded ?? new Set<string>();
  const startIds = new Set(starts.map(({ start }) => start.id));
  const nodes = new Map<string, NodeView>(starts.map(({ start }) => [start.id, start]));
  const side = new Map<string, Side>(starts.map(({ start }) => [start.id, "start"]));
  const drawn = new Map<string, EdgeView>();
  const groups: SnippetGroup[] = [];
  const neighbors = new Set<string>();
  const relations = new Set<string>();

  for (const { start, edges } of starts) {
    const shown = visibleEdges(edges, options).filter((edge) => edge.other.id !== start.id);
    for (const edge of shown) {
      if (!startIds.has(edge.other.id)) neighbors.add(edge.other.id);
      relations.add(edge.relation);
    }
    for (const { direction, relation, rows } of groupEdges(shown)) {
      const foldable = rows.filter((edge) => !startIds.has(edge.other.id));
      let draw = rows;
      if (foldable.length > GROUP_SIZE) {
        const id = groupId(start.id, direction, relation);
        const group: SnippetGroup = { id, direction, relation, count: foldable.length, unfolded: unfolded.has(id) };
        groups.push(group);
        if (!group.unfolded) {
          nodes.set(id, groupNode(group));
          side.set(id, direction);
          drawn.set(id, {
            id,
            relation,
            term: rows[0]!.term,
            from: direction === "out" ? start.id : id,
            to: direction === "out" ? id : start.id,
            layer: "core",
            state: "baseline",
            status: null,
            confidence: null,
          });
          draw = rows.filter((edge) => startIds.has(edge.other.id));
        }
      }
      for (const edge of draw) {
        if (!nodes.has(edge.other.id)) {
          nodes.set(edge.other.id, edge.other);
          side.set(edge.other.id, direction);
        }
        if (!drawn.has(edge.id)) drawn.set(edge.id, edgeView(edge));
      }
    }
  }

  return {
    starts: starts.map(({ start }) => start),
    nodes: [...nodes.values()],
    edges: [...drawn.values()],
    side,
    groups,
    neighborCount: neighbors.size,
    relationCount: relations.size,
  };
}

/**
 * The proposed change on top of the current neighborhood (AC-065.8): a start node and a current edge
 * that the change touches take its change tone, and a changed edge between two start nodes that the
 * read does not have yet is drawn in its tone.
 */
export function withChange(snippet: Snippet, change: ChangeSet): Snippet {
  const refOf = new Map(change.nodes.map((node) => [node.id, node.ref]));
  const toneOf = new Map<string, NonNullable<NodeView["change"]>>();
  for (const node of change.nodes) {
    if (node.ref !== null && node.change && node.change !== "unchanged" && !toneOf.has(node.ref)) toneOf.set(node.ref, node.change);
  }
  const changed = new Map(change.edges.filter((edge) => edge.change && edge.change !== "unchanged").map((edge) => [edge.id, edge]));
  const isStart = (id: string | null | undefined): id is string => id !== null && id !== undefined && snippet.side.get(id) === "start";

  const nodes = snippet.nodes.map((node) => {
    const tone = isStart(node.id) ? toneOf.get(node.id) : undefined;
    return tone ? { ...node, change: tone } : node;
  });
  const edges = snippet.edges.map((edge) => {
    const tone = changed.get(edge.id)?.change;
    return tone ? { ...edge, change: tone } : edge;
  });
  const drawn = new Set(edges.map((edge) => edge.id));
  const relations = new Set(edges.map((edge) => edge.relation));
  let relationCount = snippet.relationCount;
  for (const edge of changed.values()) {
    const from = refOf.get(edge.from);
    const to = refOf.get(edge.to);
    if (drawn.has(edge.id) || !isStart(from) || !isStart(to)) continue;
    edges.push({ ...edge, from, to });
    if (!relations.has(edge.relation)) {
      relations.add(edge.relation);
      relationCount += 1;
    }
  }
  return { ...snippet, nodes, edges, relationCount };
}

function names(titles: readonly string[]): string {
  if (titles.length <= 1) return titles[0] ?? "";
  return `${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}`;
}

/** The snippet's accessible name (AC-065.11). */
export function snippetSummary(snippet: Pick<Snippet, "starts" | "neighborCount" | "relationCount">): string {
  const { neighborCount: n, relationCount: r } = snippet;
  const of = names(snippet.starts.map((start) => start.title));
  if (r === 0) return `Neighborhood of ${of}: no edges.`;
  if (n === 0) return `Neighborhood of ${of}: no neighbors, ${r} ${r === 1 ? "relation" : "relations"} between them.`;
  return `Neighborhood of ${of}: ${n} ${n === 1 ? "neighbor" : "neighbors"} through ${r} ${r === 1 ? "relation" : "relations"}.`;
}

const GAP_X = 72;
const GAP_Y = 24;

/** Incoming neighbors in a column on the left, the start nodes in the middle, outgoing on the right. */
export function snippetLayout(side: ReadonlyMap<string, Side>): LayoutService {
  return {
    async layout(request) {
      const column = (which: Side) => request.nodes.filter((node) => (side.get(node.id) ?? "out") === which);
      const columns = (["in", "start", "out"] as const).map(column).filter((nodes) => nodes.length > 0);
      const heights = columns.map((nodes) => nodes.reduce((sum, node) => sum + node.height, 0) + GAP_Y * (nodes.length - 1));
      const tallest = Math.max(0, ...heights);
      const placed = new Map<string, PlacedNode>();
      let x = 0;
      columns.forEach((nodes: FlatNode[], i) => {
        let y = (tallest - heights[i]!) / 2;
        for (const node of nodes) {
          placed.set(node.id, { id: node.id, position: { x, y }, width: node.width, height: node.height });
          y += node.height + GAP_Y;
        }
        x += Math.max(...nodes.map((node) => node.width)) + GAP_X;
      });
      return { nodes: request.nodes.map((node) => placed.get(node.id)!), ran: "fixed", failed: false };
    },
  };
}
