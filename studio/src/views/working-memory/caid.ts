/** Calls that exist in engine/api/operations.ts. */
import type { WorkingItem } from "./fixture.ts";

export { CAID_ORIGIN, CaidError, browserCall, isCaidDown } from "../../caid/browser.ts";
export type { CaidCall, CaidMethod } from "../../caid/browser.ts";

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "The call failed.";
}

export interface RememberResult {
  outcome?: string;
  node_id?: string;
  status?: string;
}

export interface PromoteResult {
  node_id?: string;
  status?: string;
}

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
}

export function readRemember(value: unknown): RememberResult {
  const body = asRecord(value);
  return {
    outcome: typeof body?.outcome === "string" ? body.outcome : undefined,
    node_id: typeof body?.node_id === "string" ? body.node_id : undefined,
    status: typeof body?.status === "string" ? body.status : undefined,
  };
}

export function readPromote(value: unknown): PromoteResult {
  const body = asRecord(value);
  return {
    node_id: typeof body?.node_id === "string" ? body.node_id : undefined,
    status: typeof body?.status === "string" ? body.status : undefined,
  };
}

export interface LiveEdge {
  id: string;
  fromId: string;
  fromTitle: string;
  relation: string;
  toId: string;
  toTitle: string;
  evidence: string;
}

/** Map GET /node edges. The response has no evidence field, so evidence stays empty. */
export function edgesFromNode(itemId: string, itemTitle: string, value: unknown): LiveEdge[] {
  const body = asRecord(value);
  const edges = body?.edges;
  if (!Array.isArray(edges)) return [];
  const out: LiveEdge[] = [];
  for (const raw of edges) {
    const edge = asRecord(raw);
    const node = asRecord(edge?.node);
    if (!edge || edge.layer !== "working" || !node || typeof node.id !== "string") continue;
    const relation = typeof edge.type === "string" ? edge.type : "";
    const otherTitle = typeof node.title === "string" ? node.title : node.id;
    const inbound = edge.direction === "in";
    out.push({
      id: typeof edge.id === "string" ? edge.id : `${itemId}:${node.id}:${relation}`,
      fromId: inbound ? node.id : itemId,
      fromTitle: inbound ? otherTitle : itemTitle,
      relation,
      toId: inbound ? itemId : node.id,
      toTitle: inbound ? itemTitle : otherTitle,
      evidence: "",
    });
  }
  return out;
}

/** Map `GET /working` (FEAT-040): items by priority, their working edges and the promotion level. */
export function readWorkingList(value: unknown): { items: WorkingItem[]; edges: LiveEdge[]; level?: string } {
  const body = asRecord(value);
  const items: WorkingItem[] = [];
  for (const raw of Array.isArray(body?.items) ? body.items : []) {
    const node = asRecord(raw);
    if (!node || typeof node.id !== "string") continue;
    items.push({
      id: node.id,
      title: typeof node.title === "string" ? node.title : node.id,
      label: typeof node.type_label === "string" ? node.type_label : typeof node.type === "string" ? node.type : "",
      priority: typeof node.priority === "number" ? node.priority : null,
      useCount: typeof node.use_count === "number" ? node.use_count : 0,
      lastSeen: typeof node.last_seen === "string" ? node.last_seen.slice(0, 10) : "never",
      evidence: Array.isArray(node.evidence) ? node.evidence.filter((e): e is string => typeof e === "string") : [],
      proposed: isObject(asRecord(node.props)?.promotion_proposal) || isObject(asRecord(node.props)?.merge_proposal),
    });
  }
  const edges: LiveEdge[] = [];
  for (const raw of Array.isArray(body?.edges) ? body.edges : []) {
    const edge = asRecord(raw);
    if (!edge || typeof edge.id !== "string" || typeof edge.from !== "string" || typeof edge.to !== "string") continue;
    edges.push({
      id: edge.id,
      fromId: edge.from,
      fromTitle: typeof edge.from_title === "string" ? edge.from_title : edge.from,
      relation: typeof edge.relation === "string" ? edge.relation : "",
      toId: edge.to,
      toTitle: typeof edge.to_title === "string" ? edge.to_title : edge.to,
      evidence: Array.isArray(edge.evidence) ? edge.evidence.filter((e): e is string => typeof e === "string").join(", ") : "",
    });
  }
  return { items, edges, ...(typeof body?.promotion_level === "string" ? { level: body.promotion_level } : {}) };
}

function isObject(value: unknown): boolean {
  return typeof value === "object" && value !== null;
}
