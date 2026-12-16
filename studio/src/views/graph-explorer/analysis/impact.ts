/**
 * Impact (FEAT-056): what depends on the selected node, from caid's `impact` named query
 * (`POST /graph/query`, engine/query/impact.ts). The Studio adds no impact rule (D21): it shows what
 * caid returns, dependents only (the spec's default).
 */
import { browserCall, errorText, type CaidCall } from "../../../caid/browser.ts";
import { nodeIndex, type ExplorerGraph, type ExplorerNode } from "../graph.ts";
import type { Highlight } from "../highlight/state.ts";
import type { ExplorerSlotProps } from "../slots.ts";
import { IMPACT_KIND, nextToken } from "./state.ts";

/** One affected node, as a row of caid's impact answer. */
export interface ImpactHit {
  id: string;
  title: string;
  /** Hops from the start node. */
  distance: number;
  /** The node it was reached from, and over which relation and edge. */
  via: string;
  relation: string;
  edgeId: string;
}

/** Where impact comes from: caid for a live graph, the sample graph otherwise. */
export type ImpactSource = (nodeId: string) => Promise<ImpactHit[]>;

export const IMPACT_PENDING = (title: string) => `Finding what depends on ${title}.`;
export const NONE_AFFECTED = (title: string) => `Nothing depends on ${title}, so no node is affected.`;
export const IMPACT_FAILED = (detail: string) => `The impact query failed. ${detail}`;

export function impactLabel(title: string, count: number): string {
  return `Impact of ${title} · ${count} affected`;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Read the rows of `POST /graph/query` with name `impact`. Rows without an ID are skipped. */
export function readImpactHits(body: unknown): ImpactHit[] {
  const rows = record(body)?.rows;
  if (!Array.isArray(rows)) return [];
  const out: ImpactHit[] = [];
  for (const raw of rows) {
    const row = record(raw);
    const id = text(row?.id);
    if (id === "") continue;
    out.push({
      id,
      title: text(row?.title) || id,
      distance: typeof row?.distance === "number" ? row.distance : 0,
      via: text(row?.via),
      relation: text(row?.relation),
      edgeId: text(row?.edge_id),
    });
  }
  return out;
}

/**
 * Impact from caid. Target-state elements are included because the explorer can show them; the
 * filters then decide what shows, and the banner counts what they hide (AC-056.7). Depth, confidence
 * and terms stay caid's defaults.
 */
export function caidImpact(call: CaidCall = browserCall): ImpactSource {
  return async (nodeId) =>
    readImpactHits(
      await call("POST", "/graph/query", {
        name: "impact",
        params: { node_id: nodeId, direction: "dependents", include_target: true },
      }),
    );
}

/**
 * How impact travels over each term for dependents, for the sample graph only. It mirrors caid's
 * defaults (engine/query/impact.ts, 03 · Impact semantics) so the sample shows what a live answer
 * looks like; with a live graph the explorer always asks caid.
 */
const SAMPLE_TRAVEL: Record<string, "forward" | "back"> = {
  serving: "forward",
  realization: "forward",
  flow: "forward",
  triggering: "forward",
  access: "back",
  composition: "back",
  aggregation: "back",
};
const SAMPLE_DEPTH = 3;
const SAMPLE_MIN_CONFIDENCE = 0.7;

/** Impact over the sample graph, by the same rules as caid's defaults. */
export function sampleImpact(graph: ExplorerGraph): ImpactSource {
  const byId = nodeIndex(graph);
  return async (nodeId) => {
    const seen = new Set([nodeId]);
    const hits: ImpactHit[] = [];
    let frontier = [nodeId];
    for (let distance = 1; distance <= SAMPLE_DEPTH && frontier.length > 0; distance++) {
      const at = new Set(frontier);
      const next: string[] = [];
      for (const edge of graph.edges) {
        const travel = edge.term ? SAMPLE_TRAVEL[edge.term] : undefined;
        if (!travel || edge.layer !== "core" || edge.validTo !== null || edge.confidence === null || edge.confidence < SAMPLE_MIN_CONFIDENCE) continue;
        const [via, id] = travel === "forward" ? [edge.from, edge.to] : [edge.to, edge.from];
        if (!at.has(via) || seen.has(id)) continue;
        seen.add(id);
        next.push(id);
        hits.push({ id, title: byId.get(id)?.title ?? id, distance, via, relation: edge.relation, edgeId: edge.id });
      }
      frontier = next;
    }
    return hits;
  };
}

/** One line per affected node: `2 · APP-… Mobile Banking App · DEPENDS_ON Payments Gateway`. */
export function hitText(hit: ImpactHit, byId: ReadonlyMap<string, ExplorerNode>, titles: ReadonlyMap<string, string>): string {
  const via = byId.get(hit.via)?.title ?? titles.get(hit.via) ?? hit.via;
  return `${hit.distance} · ${hit.id} ${hit.title} · ${hit.relation} ${via}`;
}

export function impactHighlight(graph: ExplorerGraph, node: ExplorerNode, hits: readonly ImpactHit[]): Highlight {
  const byId = nodeIndex(graph);
  const titles = new Map(hits.map((hit) => [hit.id, hit.title]));
  const ordered = [...hits].sort((a, b) => a.distance - b.distance || a.title.localeCompare(b.title));
  return {
    kind: IMPACT_KIND,
    label: impactLabel(node.title, hits.length),
    anchor: node.id,
    nodes: [node.id, ...ordered.map((hit) => hit.id)],
    edges: ordered.map((hit) => hit.edgeId).filter((id) => id !== ""),
    rows: ordered.map((hit) => ({ id: hit.id, text: hitText(hit, byId, titles) })),
  };
}

/** Ask for the impact of `node` and show it. A newer request, a clear or a new selection drops the answer. */
export async function requestImpact(props: ExplorerSlotProps, node: ExplorerNode): Promise<void> {
  const { graph, dispatch } = props;
  const source = props.impact ?? caidImpact();
  const token = nextToken();
  dispatch({ type: "analysis/pending", from: node.id, token });
  try {
    const hits = await source(node.id);
    if (hits.length === 0) {
      dispatch({ type: "analysis/message", token, message: { from: node.id, text: NONE_AFFECTED(node.title) } });
    } else {
      dispatch({ type: "highlight/set", token, highlight: impactHighlight(graph, node, hits) });
    }
  } catch (error) {
    dispatch({ type: "analysis/message", token, message: { from: node.id, text: IMPACT_FAILED(errorText(error)) } });
  }
}
