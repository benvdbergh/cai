/**
 * Fictional sample graph for the Graph explorer. The view labels it as sample data (02).
 * Core IDs use the form in 03 · IDs; the hex digits come from a hash of the title so they stay stable.
 */
import type { ExplorerDomain, ExplorerEdge, ExplorerGraph, ExplorerNode } from "./graph.ts";

export const TODAY = "2026-11-25";

function hex(text: string, digits: number): string {
  // FNV-1a, twice with different seeds, for 16 stable hex digits.
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return (a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0")).slice(0, digits);
}

export function sampleId(prefix: string, title: string): string {
  const digits = hex(`${prefix}:${title}`, 12);
  return `${prefix}-${digits.slice(0, 8)}-${digits.slice(8, 12)}`;
}

interface Spec {
  /** Type prefix and type label. */
  type: [string, string];
  title: string;
  /** Title of the parent in the same domain. */
  parent?: string;
  target?: boolean;
}

const DOMAINS: readonly (ExplorerDomain & { composition: string; specs: readonly Spec[] })[] = [
  {
    id: "strategy",
    label: "Strategy",
    composition: "PART_OF",
    specs: [
      { type: ["GOL", "Goal"], title: "Grow card revenue" },
      { type: ["GOL", "Goal"], title: "Lower cost to serve" },
      { type: ["GOL", "Goal"], title: "Instant payments everywhere", target: true },
      { type: ["OBJ", "Objective"], title: "Settle same day", parent: "Lower cost to serve" },
      { type: ["OBJ", "Objective"], title: "Halve fraud losses", parent: "Grow card revenue" },
      { type: ["OBJ", "Objective"], title: "Open banking partners", parent: "Grow card revenue" },
      { type: ["OBJ", "Objective"], title: "Real-time ledger", parent: "Instant payments everywhere", target: true },
      { type: ["CAP", "Capability"], title: "Payment processing" },
      { type: ["CAP", "Capability"], title: "Fraud detection", parent: "Payment processing" },
      { type: ["CAP", "Capability"], title: "Settlement", parent: "Payment processing" },
      { type: ["CAP", "Capability"], title: "Customer onboarding" },
      { type: ["CAP", "Capability"], title: "Reporting" },
    ],
  },
  {
    id: "markets",
    label: "Markets",
    composition: "PART_OF",
    specs: [
      { type: ["MKT", "Market"], title: "Retail Benelux" },
      { type: ["MKT", "Market"], title: "Retail Nordics" },
      { type: ["MKT", "Market"], title: "SME Europe" },
      { type: ["SEG", "Segment"], title: "Students", parent: "Retail Benelux" },
      { type: ["SEG", "Segment"], title: "Families", parent: "Retail Benelux" },
      { type: ["SEG", "Segment"], title: "Freelancers", parent: "SME Europe" },
      { type: ["SEG", "Segment"], title: "Webshops", parent: "SME Europe" },
      { type: ["CHN", "Channel"], title: "Mobile app" },
      { type: ["CHN", "Channel"], title: "Web banking" },
      { type: ["CHN", "Channel"], title: "Partner API", target: true },
      { type: ["PRD", "Product"], title: "Debit card" },
      { type: ["PRD", "Product"], title: "Merchant acquiring" },
    ],
  },
  {
    id: "portfolio",
    label: "Portfolio",
    composition: "PART_OF",
    specs: [
      { type: ["PGM", "Programme"], title: "Payments modernisation" },
      { type: ["PGM", "Programme"], title: "Customer 360" },
      { type: ["PRJ", "Project"], title: "Ledger migration", parent: "Payments modernisation" },
      { type: ["PRJ", "Project"], title: "Instant payments rollout", parent: "Payments modernisation", target: true },
      { type: ["PRJ", "Project"], title: "Fraud model refresh", parent: "Payments modernisation" },
      { type: ["PRJ", "Project"], title: "Single customer view", parent: "Customer 360" },
      { type: ["PRJ", "Project"], title: "Consent hub", parent: "Customer 360" },
      { type: ["EPC", "Epic"], title: "Dual-run ledgers", parent: "Ledger migration" },
      { type: ["EPC", "Epic"], title: "Archive cut-over", parent: "Ledger migration" },
      { type: ["EPC", "Epic"], title: "Onboarding redesign", parent: "Customer 360" },
      { type: ["EPC", "Epic"], title: "Partner sandbox", parent: "Instant payments rollout", target: true },
    ],
  },
  {
    id: "processes",
    label: "Processes",
    composition: "PART_OF",
    specs: [
      { type: ["PRC", "Process"], title: "Order to cash" },
      { type: ["PRC", "Process"], title: "Settlement run", parent: "Order to cash" },
      { type: ["PRC", "Process"], title: "Chargeback handling", parent: "Order to cash" },
      { type: ["PRC", "Process"], title: "Customer onboarding flow" },
      { type: ["PRC", "Process"], title: "KYC review", parent: "Customer onboarding flow" },
      { type: ["PRC", "Process"], title: "Account opening", parent: "Customer onboarding flow" },
      { type: ["PRC", "Process"], title: "Month-end close" },
      { type: ["PRC", "Process"], title: "Reconciliation", parent: "Month-end close" },
      { type: ["PRC", "Process"], title: "Regulatory reporting", parent: "Month-end close" },
      { type: ["PRC", "Process"], title: "Instant settlement", parent: "Order to cash", target: true },
      { type: ["EVT", "Event"], title: "Payment received" },
      { type: ["EVT", "Event"], title: "Fraud alert raised" },
    ],
  },
  {
    id: "organisation",
    label: "Organisation",
    composition: "PART_OF",
    specs: [
      { type: ["ORG", "Organisation unit"], title: "Payments" },
      { type: ["ORG", "Organisation unit"], title: "Risk" },
      { type: ["ORG", "Organisation unit"], title: "Finance" },
      { type: ["TEA", "Team"], title: "Ledger team", parent: "Payments" },
      { type: ["TEA", "Team"], title: "Gateway team", parent: "Payments" },
      { type: ["TEA", "Team"], title: "Digital Channels", parent: "Payments" },
      { type: ["TEA", "Team"], title: "Fraud analytics", parent: "Risk" },
      { type: ["TEA", "Team"], title: "Financial control", parent: "Finance" },
      { type: ["TEA", "Team"], title: "Platform team" },
      { type: ["ROL", "Role"], title: "Settlement officer", parent: "Finance" },
      { type: ["ROL", "Role"], title: "KYC analyst", parent: "Risk" },
      { type: ["TEA", "Team"], title: "Open banking squad", parent: "Payments", target: true },
    ],
  },
  {
    id: "data",
    label: "Data",
    composition: "PART_OF",
    specs: [
      { type: ["DOB", "Data object"], title: "Payment" },
      { type: ["DOB", "Data object"], title: "Ledger entry", parent: "Payment" },
      { type: ["DOB", "Data object"], title: "Customer" },
      { type: ["DOB", "Data object"], title: "Consent", parent: "Customer" },
      { type: ["DOB", "Data object"], title: "Merchant" },
      { type: ["DOB", "Data object"], title: "Fraud score", parent: "Payment" },
      { type: ["DST", "Data store"], title: "Ledger DB" },
      { type: ["DST", "Data store"], title: "Ledger archive" },
      { type: ["DST", "Data store"], title: "Customer DB" },
      { type: ["DST", "Data store"], title: "Analytics lake" },
      { type: ["DST", "Data store"], title: "Event stream", target: true },
    ],
  },
  {
    id: "systems",
    label: "Systems",
    composition: "PART_OF",
    specs: [
      { type: ["APP", "Application"], title: "Ledger Service" },
      { type: ["APP", "Application"], title: "Payments Gateway" },
      { type: ["APP", "Application"], title: "Fraud Engine" },
      { type: ["APP", "Application"], title: "Mobile Banking App" },
      { type: ["APP", "Application"], title: "Web Banking" },
      { type: ["APP", "Application"], title: "CRM" },
      { type: ["APP", "Application"], title: "Onboarding Portal" },
      { type: ["APP", "Application"], title: "Reporting Suite" },
      { type: ["APP", "Application"], title: "Instant Payments Hub", target: true },
      { type: ["API", "Interface"], title: "Ledger gRPC API", parent: "Ledger Service" },
      { type: ["API", "Interface"], title: "Payments REST API", parent: "Payments Gateway" },
      { type: ["PLT", "Platform"], title: "Container platform" },
      { type: ["PLT", "Platform"], title: "Message bus" },
    ],
  },
];

/** [from title, relation, to title, term, proposed?] across or within domains. */
const LINKS: readonly [string, string, string, string, boolean?][] = [
  ["Payment processing", "SUPPORTS", "Grow card revenue", "influence"],
  ["Settlement", "SUPPORTS", "Settle same day", "influence"],
  ["Fraud detection", "SUPPORTS", "Halve fraud losses", "influence"],
  ["Customer onboarding", "SUPPORTS", "Open banking partners", "influence", true],
  ["Reporting", "SUPPORTS", "Lower cost to serve", "influence"],
  ["Ledger Service", "REALIZES", "Settlement", "realization"],
  ["Payments Gateway", "REALIZES", "Payment processing", "realization"],
  ["Fraud Engine", "REALIZES", "Fraud detection", "realization"],
  ["Onboarding Portal", "REALIZES", "Customer onboarding", "realization"],
  ["Reporting Suite", "REALIZES", "Reporting", "realization"],
  ["Instant Payments Hub", "REALIZES", "Real-time ledger", "realization"],
  ["Payments Gateway", "DEPENDS_ON", "Ledger Service", "serving"],
  ["Payments Gateway", "DEPENDS_ON", "Fraud Engine", "serving"],
  ["Mobile Banking App", "DEPENDS_ON", "Payments Gateway", "serving"],
  ["Web Banking", "DEPENDS_ON", "Payments Gateway", "serving"],
  ["Onboarding Portal", "DEPENDS_ON", "CRM", "serving"],
  ["Reporting Suite", "DEPENDS_ON", "Analytics lake", "serving", true],
  ["Instant Payments Hub", "DEPENDS_ON", "Ledger Service", "serving"],
  ["Instant Payments Hub", "DEPENDS_ON", "Message bus", "serving"],
  ["Ledger Service", "RUNS_ON", "Container platform", "serving"],
  ["Payments Gateway", "RUNS_ON", "Container platform", "serving"],
  ["Fraud Engine", "RUNS_ON", "Container platform", "serving"],
  ["Fraud Engine", "USES", "Message bus", "serving"],
  ["Ledger Service", "WRITES", "Ledger DB", "access"],
  ["Ledger Service", "WRITES", "Ledger archive", "access"],
  ["CRM", "WRITES", "Customer DB", "access"],
  ["Onboarding Portal", "READS", "Customer DB", "access"],
  ["Fraud Engine", "READS", "Payment", "access"],
  ["Fraud Engine", "WRITES", "Fraud score", "access"],
  ["Reporting Suite", "READS", "Analytics lake", "access"],
  ["Instant Payments Hub", "WRITES", "Event stream", "access"],
  ["Ledger DB", "STORES", "Ledger entry", "access"],
  ["Customer DB", "STORES", "Customer", "access"],
  ["Customer DB", "STORES", "Consent", "access"],
  ["Analytics lake", "STORES", "Merchant", "access", true],
  ["Ledger team", "OWNS", "Ledger Service", "assignment"],
  ["Gateway team", "OWNS", "Payments Gateway", "assignment"],
  ["Fraud analytics", "OWNS", "Fraud Engine", "assignment"],
  ["Digital Channels", "OWNS", "Mobile Banking App", "assignment"],
  ["Digital Channels", "OWNS", "Web Banking", "assignment"],
  ["Platform team", "OWNS", "Container platform", "assignment"],
  ["Platform team", "OWNS", "Message bus", "assignment"],
  ["Financial control", "OWNS", "Reporting Suite", "assignment"],
  ["Open banking squad", "OWNS", "Instant Payments Hub", "assignment"],
  ["Settlement officer", "PERFORMS", "Settlement run", "assignment"],
  ["KYC analyst", "PERFORMS", "KYC review", "assignment"],
  ["Ledger Service", "SERVES", "Settlement run", "serving"],
  ["Ledger Service", "SERVES", "Reconciliation", "serving"],
  ["Payments Gateway", "SERVES", "Order to cash", "serving"],
  ["Fraud Engine", "SERVES", "Chargeback handling", "serving"],
  ["Onboarding Portal", "SERVES", "Account opening", "serving"],
  ["CRM", "SERVES", "KYC review", "serving"],
  ["Reporting Suite", "SERVES", "Regulatory reporting", "serving"],
  ["Instant Payments Hub", "SERVES", "Instant settlement", "serving"],
  ["Payment received", "TRIGGERS", "Settlement run", "triggering"],
  ["Fraud alert raised", "TRIGGERS", "Chargeback handling", "triggering"],
  ["Settlement run", "TRIGGERS", "Reconciliation", "triggering"],
  ["Settlement run", "REALIZES", "Settlement", "realization"],
  ["Account opening", "REALIZES", "Customer onboarding", "realization"],
  ["Mobile app", "DEPENDS_ON", "Mobile Banking App", "serving"],
  ["Web banking", "DEPENDS_ON", "Web Banking", "serving"],
  ["Partner API", "DEPENDS_ON", "Payments REST API", "serving"],
  ["Debit card", "SOLD_IN", "Retail Benelux", "association"],
  ["Debit card", "SOLD_IN", "Retail Nordics", "association"],
  ["Merchant acquiring", "SOLD_IN", "SME Europe", "association"],
  ["Students", "USES", "Mobile app", "serving"],
  ["Families", "USES", "Web banking", "serving"],
  ["Webshops", "USES", "Merchant acquiring", "serving"],
  ["Freelancers", "USES", "Partner API", "serving", true],
  ["Ledger migration", "CHANGES", "Ledger Service", "influence"],
  ["Archive cut-over", "CHANGES", "Ledger archive", "influence"],
  ["Dual-run ledgers", "CHANGES", "Ledger DB", "influence"],
  ["Instant payments rollout", "CHANGES", "Instant Payments Hub", "influence"],
  ["Fraud model refresh", "CHANGES", "Fraud Engine", "influence"],
  ["Single customer view", "CHANGES", "CRM", "influence"],
  ["Consent hub", "CHANGES", "Consent", "influence", true],
  ["Onboarding redesign", "CHANGES", "Onboarding Portal", "influence"],
  ["Payments modernisation", "SUPPORTS", "Instant payments everywhere", "influence"],
  ["Customer 360", "SUPPORTS", "Open banking partners", "influence"],
  ["Payments", "RESPONSIBLE_FOR", "Payment processing", "assignment"],
  ["Risk", "RESPONSIBLE_FOR", "Fraud detection", "assignment"],
  ["Finance", "RESPONSIBLE_FOR", "Reporting", "assignment"],
  ["Payment", "FLOWS_TO", "Merchant", "flow"],
  ["Ledger Service", "MIRRORS", "Event stream", "flow", true],
];

const WORKING: readonly [string, string, string][] = [
  ["Ledger team prefers gRPC", "prefers", "Ledger Service"],
  ["Settlement batch fails when FX rates are stale", "fails when", "Settlement run"],
  ["Gateway timeouts spike at month end", "observed on", "Payments Gateway"],
];

const NOTES: readonly [string, string][] = [
  ["vault/systems/ledger-service.md", "Ledger Service"],
  ["vault/systems/payments-gateway.md", "Payments Gateway"],
  ["vault/processes/settlement-run.md", "Settlement run"],
  ["vault/strategy/payment-processing.md", "Payment processing"],
];

const SOURCES: readonly [string, string][] = [
  ["confluence/PAY/architecture-v4", "Payments Gateway"],
  ["jira/PAY-2144", "Ledger Service"],
  ["confluence/FIN/settlement-runbook", "Settlement run"],
];

function buildFixture(): ExplorerGraph {
  const nodes: ExplorerNode[] = [];
  const edges: ExplorerEdge[] = [];
  const byTitle = new Map<string, ExplorerNode>();

  function addEdge(
    from: ExplorerNode,
    relation: string,
    to: ExplorerNode,
    term: string | null,
    extra: Partial<ExplorerEdge> = {},
  ): void {
    const state = from.state === "target" || to.state === "target" ? "target" : "baseline";
    edges.push({
      id: sampleId("EDG", `${from.id} ${relation} ${to.id}`),
      from: from.id,
      to: to.id,
      relation,
      term,
      layer: "core",
      state,
      confidence: 1,
      status: "confirmed",
      validFrom: state === "target" ? null : "2025-01-01",
      validTo: null,
      ...extra,
    });
  }

  for (const domain of DOMAINS) {
    for (const spec of domain.specs) {
      const node: ExplorerNode = {
        id: sampleId(spec.type[0], spec.title),
        title: spec.title,
        kind: "entity",
        layer: "core",
        type: spec.type[1],
        domain: domain.id,
        state: spec.target ? "target" : "baseline",
        confidence: 0.9,
        status: spec.target ? "draft" : "active",
      };
      nodes.push(node);
      byTitle.set(spec.title, node);
    }
    for (const spec of domain.specs) {
      if (!spec.parent) continue;
      const child = byTitle.get(spec.title);
      const parent = byTitle.get(spec.parent);
      if (child && parent) addEdge(child, domain.composition, parent, "composition");
    }
  }

  for (const [from, relation, to, term, proposed] of LINKS) {
    const a = byTitle.get(from);
    const b = byTitle.get(to);
    if (!a || !b) throw new Error(`Sample link names an unknown node: ${from} -> ${to}`);
    addEdge(a, relation, b, term, proposed ? { confidence: 0.62, status: "proposed" } : { confidence: 0.91 });
  }

  for (const [title, phrase, about] of WORKING) {
    const anchor = byTitle.get(about);
    if (!anchor) continue;
    const item: ExplorerNode = {
      id: sampleId("MEM", title),
      title,
      kind: "working",
      layer: "working",
      type: "Working item",
      domain: anchor.domain,
      state: "baseline",
      confidence: 0.7,
      status: "draft",
    };
    nodes.push(item);
    addEdge(item, phrase, anchor, null, { layer: "working", confidence: 0.7, status: "proposed", validFrom: TODAY });
  }

  for (const [path, about] of NOTES) {
    const anchor = byTitle.get(about);
    if (!anchor) continue;
    const note: ExplorerNode = {
      id: sampleId("NOTE", path),
      title: path.split("/").pop() ?? path,
      kind: "note",
      layer: "core",
      type: "Note",
      domain: anchor.domain,
      state: "baseline",
      path,
    };
    nodes.push(note);
    addEdge(note, "DESCRIBES", anchor, "engine");
  }

  for (const [locator, about] of SOURCES) {
    const anchor = byTitle.get(about);
    if (!anchor) continue;
    const source: ExplorerNode = {
      id: sampleId("SRC", locator),
      title: locator,
      kind: "source",
      layer: "core",
      type: "Source",
      domain: anchor.domain,
      state: "baseline",
      path: locator,
    };
    nodes.push(source);
    addEdge(anchor, "HAS_SOURCE", source, "engine");
  }

  return {
    domains: DOMAINS.map(({ id, label }) => ({ id, label })),
    nodes,
    edges,
    truncated: false,
  };
}

export const FIXTURE: ExplorerGraph = buildFixture();

/** A few sample IDs that tests and the default selection use. */
export const LEDGER_ID = sampleId("APP", "Ledger Service");
export const GATEWAY_ID = sampleId("APP", "Payments Gateway");
export const LEDGER_DB_ID = sampleId("DST", "Ledger DB");
export const HUB_ID = sampleId("APP", "Instant Payments Hub");
