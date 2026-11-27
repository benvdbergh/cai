/** Calls that exist in engine/api/operations.ts. The view adds no route. */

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
