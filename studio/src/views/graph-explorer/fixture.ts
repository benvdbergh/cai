/** Fictional neighborhood. Core IDs use the form in 03 · IDs. */

export const TODAY = "2026-11-25";
export const AS_OF_SAMPLE = "2026-06-30";

export const LEDGER_ID = "APP-4c91e2aa-10b3";
export const GATEWAY_ID = "APP-8e11aa20-44c2";
export const FRAUD_ID = "CAP-7d02aa11-44e8";
export const SETTLEMENT_CAP_ID = "CAP-11aa22bb-55c3";
export const CHANNELS_ID = "TEA-91c0bb22-88d1";
export const SETTLEMENT_RUN_ID = "PRC-22aa10c3-09ef";
export const PAYMENTS_ID = "ORG-aa10bb33-77c2";
export const GOAL_ID = "GOL-bb20cc44-11a9";
export const LEDGER_DB_ID = "DST-cc30dd55-22b0";
export const LEDGER_ARCHIVE_ID = "DST-aa11bb22-66e3";
export const PLATFORM_ID = "PLT-dd40ee66-33c1";
export const PREFERS_ID = "MEM-0139aa01-0001";

export const PICKER_IDS = [LEDGER_ID, FRAUD_ID, CHANNELS_ID, SETTLEMENT_RUN_ID];
export const PATH_TARGET_IDS = [PAYMENTS_ID, GOAL_ID, LEDGER_DB_ID, GATEWAY_ID];

export interface GraphNode {
  id: string;
  title: string;
  typeLabel: string;
  domain: string;
  domainLabel: string;
  layer: "core" | "working";
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  relation: string;
  layer: "core" | "working";
  confidence: number;
  status: "confirmed" | "proposed" | "working";
  validFrom: string;
  validTo: string | null;
}

export interface GraphNote {
  id: string;
  path: string;
  role: string;
}

export interface GraphSource {
  id: string;
  locator: string;
  direction: string;
}

export interface GraphSnapshot {
  nodes: GraphNode[];
  edges: GraphEdge[];
  notes: Record<string, GraphNote[]>;
  sources: Record<string, GraphSource[]>;
}

export interface Filters {
  type: string;
  domain: string;
  relation: string;
  minConfidence: number;
  includeWorking: boolean;
  asOf: string;
}

export interface NeighborhoodRow {
  edgeId: string;
  direction: "in" | "out";
  relation: string;
  otherId: string;
  otherTitle: string;
  typeLabel: string;
  domain: string;
  domainLabel: string;
  confidenceText: string;
  status: GraphEdge["status"];
}

export const DEFAULT_FILTERS: Filters = {
  type: "all",
  domain: "all",
  relation: "all",
  minConfidence: 0.4,
  includeWorking: false,
  asOf: "today",
};

const node = (
  id: string,
  title: string,
  typeLabel: string,
  domain: string,
  domainLabel: string,
  layer: GraphNode["layer"] = "core",
): GraphNode => ({ id, title, typeLabel, domain, domainLabel, layer });

const edge = (
  id: string,
  from: string,
  to: string,
  relation: string,
  confidence: number,
  status: GraphEdge["status"],
  validFrom: string,
  validTo: string | null = null,
  layer: GraphEdge["layer"] = "core",
): GraphEdge => ({ id, from, to, relation, layer, confidence, status, validFrom, validTo });

export const FIXTURE: GraphSnapshot = {
  nodes: [
    node(LEDGER_ID, "Ledger Service", "Application", "systems", "Systems"),
    node(GATEWAY_ID, "Payments Gateway", "Application", "systems", "Systems"),
    node(FRAUD_ID, "Fraud screening", "Capability", "portfolio", "Portfolio"),
    node(SETTLEMENT_CAP_ID, "Settlement capability", "Capability", "portfolio", "Portfolio"),
    node(CHANNELS_ID, "Digital Channels", "Team", "organization", "Organization"),
    node(SETTLEMENT_RUN_ID, "Settlement run", "Process", "processes", "Processes"),
    node(PAYMENTS_ID, "Payments", "Organizational unit", "organization", "Organization"),
    node(GOAL_ID, "Grow merchant volume", "Goal", "strategy", "Strategy"),
    node(LEDGER_DB_ID, "Ledger DB", "Data store", "data", "Data"),
    node(LEDGER_ARCHIVE_ID, "Ledger archive", "Data store", "data", "Data"),
    node(PLATFORM_ID, "Kubernetes Prod-EU", "Platform", "platform", "Platform"),
    node(PREFERS_ID, "Ledger team prefers gRPC", "working item", "working", "Working", "working"),
  ],
  edges: [
    edge("EDG-aa01bb02-0101", LEDGER_ID, LEDGER_DB_ID, "USES", 0.91, "confirmed", "2026-08-01"),
    edge("EDG-aa01bb02-0102", LEDGER_ID, LEDGER_ARCHIVE_ID, "USES", 0.91, "confirmed", "2025-01-01", "2026-07-01"),
    edge("EDG-aa01bb02-0103", LEDGER_ID, CHANNELS_ID, "OWNED_BY", 0.91, "confirmed", "2026-01-01"),
    edge("EDG-aa01bb02-0104", SETTLEMENT_RUN_ID, LEDGER_ID, "SUPPORTED_BY", 0.91, "confirmed", "2026-01-01"),
    edge("EDG-aa01bb02-0105", SETTLEMENT_CAP_ID, LEDGER_ID, "REALIZED_BY", 0.62, "proposed", "2026-01-01"),
    edge("EDG-aa01bb02-0106", LEDGER_ID, PLATFORM_ID, "PART_OF_SYSTEM", 1, "confirmed", "2026-01-01"),
    edge("EDG-aa01bb02-0107", CHANNELS_ID, PAYMENTS_ID, "REPORTS_INTO", 0.91, "confirmed", "2026-01-01"),
    edge("EDG-aa01bb02-0108", GATEWAY_ID, LEDGER_ID, "DEPENDS_ON", 0.91, "confirmed", "2026-01-01"),
    edge("EDG-aa01bb02-0109", GATEWAY_ID, GOAL_ID, "SUPPORTS", 0.62, "proposed", "2026-01-01"),
    edge("EDG-aa01bb02-0110", FRAUD_ID, CHANNELS_ID, "OWNED_BY", 0.91, "confirmed", "2026-01-01"),
    edge("EDG-aa01bb02-0111", PREFERS_ID, LEDGER_ID, "prefers", 0.7, "working", "2026-01-01", null, "working"),
  ],
  notes: {
    [LEDGER_ID]: [{ id: "NOTE-1100aa01-0001", path: "vault/systems/ledger-service.md", role: "primary" }],
    [FRAUD_ID]: [{ id: "NOTE-1100aa01-0002", path: "vault/portfolio/fraud-screening.md", role: "primary" }],
    [CHANNELS_ID]: [{ id: "NOTE-1100aa01-0003", path: "vault/organization/digital-channels.md", role: "primary" }],
    [SETTLEMENT_RUN_ID]: [{ id: "NOTE-1100aa01-0004", path: "vault/processes/settlement-run.md", role: "primary" }],
  },
  sources: {
    [LEDGER_ID]: [
      { id: "SRC-2200bb02-0001", locator: "confluence/PAY/architecture-v4", direction: "linked" },
      { id: "SRC-2200bb02-0002", locator: "jira/PAY-2144", direction: "pulled" },
    ],
    [FRAUD_ID]: [{ id: "SRC-2200bb02-0003", locator: "confluence/PAY/risk-overview", direction: "linked" }],
    [CHANNELS_ID]: [{ id: "SRC-2200bb02-0004", locator: "orgchart/digital-channels", direction: "pulled" }],
    [SETTLEMENT_RUN_ID]: [{ id: "SRC-2200bb02-0005", locator: "confluence/OPS/runbook-settlement", direction: "linked" }],
  },
};

export function nodeById(snapshot: GraphSnapshot, id: string): GraphNode | undefined {
  return snapshot.nodes.find((item) => item.id === id);
}

export function nodeLabel(item: GraphNode): string {
  return `${item.id} ${item.title}`;
}

export function asOfDate(asOf: string): string {
  return asOf === "today" ? TODAY : asOf;
}

export function edgeVisible(item: GraphEdge, filters: Pick<Filters, "minConfidence" | "includeWorking" | "asOf">): boolean {
  if (!filters.includeWorking && item.layer !== "core") return false;
  if (item.confidence < filters.minConfidence) return false;
  const date = asOfDate(filters.asOf);
  if (item.validFrom > date) return false;
  if (item.validTo !== null && date >= item.validTo) return false;
  return true;
}

export function otherId(item: GraphEdge, selectedId: string): string {
  return item.from === selectedId ? item.to : item.from;
}

export function openIncident(snapshot: GraphSnapshot, selectedId: string, filters: Filters): GraphEdge[] {
  return snapshot.edges.filter((item) => {
    if (item.from !== selectedId && item.to !== selectedId) return false;
    return edgeVisible(item, filters);
  });
}

export function neighborhoodRows(snapshot: GraphSnapshot, selectedId: string, filters: Filters): NeighborhoodRow[] {
  const rows: NeighborhoodRow[] = [];
  for (const item of openIncident(snapshot, selectedId, filters)) {
    if (filters.relation !== "all" && item.relation !== filters.relation) continue;
    const id = otherId(item, selectedId);
    const other = nodeById(snapshot, id);
    if (!other) continue;
    if (filters.type !== "all" && other.typeLabel !== filters.type) continue;
    if (filters.domain !== "all" && other.domain !== filters.domain) continue;
    rows.push({
      edgeId: item.id,
      direction: item.from === selectedId ? "out" : "in",
      relation: item.relation,
      otherId: id,
      otherTitle: other.title,
      typeLabel: other.typeLabel,
      domain: other.domain,
      domainLabel: other.domainLabel,
      confidenceText: item.layer === "working" ? "working" : item.confidence.toFixed(2),
      status: item.status,
    });
  }
  rows.sort((a, b) => a.relation.localeCompare(b.relation, "en-US") || a.otherTitle.localeCompare(b.otherTitle, "en-US"));
  return rows;
}

export function choiceLabels(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, "en-US"));
}

export function domainChoices(nodes: GraphNode[]): { id: string; label: string }[] {
  const labels = new Map<string, string>();
  for (const item of nodes) {
    if (item.layer !== "core") continue;
    labels.set(item.domain, item.domainLabel);
  }
  return [...labels.entries()]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "en-US"));
}

/** Shortest core path under confidence and as-of. Type and domain do not prune it. */
export function findPath(edges: GraphEdge[], from: string, to: string, minConfidence: number, asOf: string): GraphEdge[] {
  const open = edges.filter((item) => edgeVisible(item, { minConfidence, includeWorking: false, asOf }));
  const next = new Map<string, GraphEdge[]>();
  for (const item of open) {
    const fromList = next.get(item.from) ?? [];
    fromList.push(item);
    next.set(item.from, fromList);
    const toList = next.get(item.to) ?? [];
    toList.push(item);
    next.set(item.to, toList);
  }
  const came = new Map<string, GraphEdge>();
  const seen = new Set<string>([from]);
  const queue = [from];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    if (current === to) break;
    for (const item of next.get(current) ?? []) {
      const other = item.from === current ? item.to : item.from;
      if (seen.has(other)) continue;
      seen.add(other);
      came.set(other, item);
      queue.push(other);
    }
  }
  if (!seen.has(to) || from === to) return [];
  const hops: GraphEdge[] = [];
  let cursor = to;
  while (cursor !== from) {
    const hop = came.get(cursor);
    if (!hop) return [];
    hops.unshift(hop);
    cursor = hop.from === cursor ? hop.to : hop.from;
  }
  return hops;
}
