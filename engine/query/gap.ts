// The gap query (FEAT-011; 03 · Baseline and target). Decided Dec 9, 2026: target edges carry the
// baseline forward. Realization flips a target node to baseline, so every live target node is still
// to build. A live baseline entity that a current target-state edge touches is carried forward
// (unchanged); one that no target edge touches is a retirement candidate. Only domains that hold a
// target element are in scope, so a workspace with no target state has no retirement candidates.
import type { Store, StoredNode } from "../store/index.ts";
import { EngineError } from "../errors.ts";

export type GapKind = "to-build" | "retirement-candidate" | "unchanged";

export interface GapRow {
  id: string;
  title: string;
  type: string;
  domain: string | null;
  gap: GapKind;
}

export interface GapRequest {
  /** Only this domain. */
  domain?: string;
}

export function parseGapRequest(params: Record<string, unknown>): GapRequest {
  const domain = params.domain;
  if (domain !== undefined && (typeof domain !== "string" || domain === "")) throw new GapError("domain must be a domain id.");
  return domain === undefined ? {} : { domain };
}

export class GapError extends EngineError<"bad-param"> {
  constructor(message: string) {
    super("bad-param", message, "bad-param");
    this.name = "GapError";
  }
}

const RETIRED = ["deprecated", "archived"];
const ORDER: Record<GapKind, number> = { "to-build": 0, "retirement-candidate": 1, unchanged: 2 };

export async function gap(store: Store, request: GapRequest = {}): Promise<GapRow[]> {
  // Two independent reads of the common columns only (B-1); they run side by side on the read pool.
  const [nodes, targetEdges] = await Promise.all([
    store.graph.findNodes({ layer: "core", kind: "entity", excludeStatus: RETIRED }, { props: false }),
    store.graph.findEdges({ layer: "core", state: "target", current: true, excludeStatus: ["rejected"] }, { props: false }),
  ]);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const touched = new Set(targetEdges.flatMap((e) => [e.from, e.to]));

  const scope = new Set<string>();
  for (const n of nodes) if (n.state === "target" && n.domain) scope.add(n.domain);
  for (const e of targetEdges) for (const end of [byId.get(e.from), byId.get(e.to)]) if (end?.domain) scope.add(end.domain);

  const row = (n: StoredNode, kind: GapKind): GapRow => ({ id: n.id, title: n.title, type: n.type, domain: n.domain, gap: kind });
  const rows: GapRow[] = [];
  for (const n of nodes) {
    if (request.domain !== undefined && n.domain !== request.domain) continue;
    if (n.state === "target") rows.push(row(n, "to-build"));
    else if (touched.has(n.id)) rows.push(row(n, "unchanged"));
    else if (n.domain && scope.has(n.domain)) rows.push(row(n, "retirement-candidate"));
  }
  return rows.sort((a, b) => ORDER[a.gap] - ORDER[b.gap] || (a.domain ?? "").localeCompare(b.domain ?? "") || a.id.localeCompare(b.id));
}
