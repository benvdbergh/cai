import type {
  AgnosticFact,
  CompletenessReport,
  DomainRow,
  Expectation,
  GapItem,
  MatrixCell,
  NodeRef,
  SliceHop,
  SliceNode,
  SliceQuestion,
  TypeRow,
} from "./types.ts";

function coreId(prefix: string, n: number): string {
  return `${prefix}-${n.toString(16).padStart(8, "0")}-e5f6`;
}

function node(prefix: string, n: number, title: string): NodeRef {
  return { id: coreId(prefix, n), title };
}

const epicOnboarding = node("EPC", 0x3888, "Merchant self-service onboarding");
const epicDashboard = node("EPC", 0x3911, "Dashboard redesign");
const epicRefunds = node("EPC", 0x4002, "Bulk refunds");
const epicReports = node("EPC", 0x4005, "Settlement reports");
const epicInstant = node("EPC", 0x431, "Instant payments launch");
const capFraud = node("CAP", 0x31, "Fraud screening");
const cap3ds = node("CAP", 0x18, "3-D Secure");
const capToken = node("CAP", 0x19, "Tokenization");
const capCharge = node("CAP", 0x1a, "Chargebacks");
const capPayout = node("CAP", 0x45, "Instant payout");
const capBatch = node("CAP", 0x13, "Batch payout");
const appGateway = node("APP", 0x17, "Payments Gateway");
const appLedger = node("APP", 0x21, "Ledger Service");
const appFraud = node("APP", 0x44, "Fraud Scoring");
const appRails = node("APP", 0x51, "Instant Rails Adapter");
const appBilling = node("APP", 0x233, "Billing Engine");
const appNotify = node("APP", 0x9, "Notification service");
const appSettle = node("APP", 0x60, "Settlement engine");
const appRules = node("APP", 0x61, "Fraud rules engine");
const orgPayments = node("ORG", 0x2, "Payments");
const teamRisk = node("TEA", 0x7, "Risk team");
const teamDigital = node("TEA", 0x9, "Digital Channels");
const teamSquad = node("TEA", 0xd, "Instant payments squad");
const procSettle = node("PRC", 0x11, "Settlement run");
const procCash = node("PRC", 0x3, "Order to cash");
const procManual = node("PRC", 0x6, "Manual reconciliation");
const procCharge = node("PRC", 0x19, "Chargeback automation");
const storeLedger = node("DST", 0x3, "Ledger DB");
const storeLegacy = node("DST", 0x7, "Legacy settlement DB");
const segMid = node("SEG", 0x2, "Mid-size merchants");
const cmpAdyen = node("CMP", 0x7, "Adyen");
const goalVolume = node("GOL", 0x4, "Grow merchant volume");
const prdRefund = node("PRD", 0x118, "Partial refunds");
const prdFeed = node("PRD", 0x131, "Payout status feed");

const DOMAINS: DomainRow[] = [
  { id: "strategy", title: "Strategy and governance", short: "Strategy", hierarchy: "PART_OF_STRATEGY", flat: false, nodeCount: 52 },
  { id: "markets", title: "Customers and markets", short: "Markets", hierarchy: "PART_OF_SEGMENT", flat: false, nodeCount: 31 },
  { id: "portfolio", title: "Portfolio", short: "Portfolio", hierarchy: "PART_OF_PORTFOLIO", flat: false, nodeCount: 61 },
  { id: "processes", title: "Processes", short: "Processes", hierarchy: "PART_OF_PROCESS", flat: false, nodeCount: 38 },
  { id: "organization", title: "Organization", short: "Organization", hierarchy: "REPORTS_INTO", flat: false, nodeCount: 44 },
  { id: "data", title: "Data and information", short: "Data", hierarchy: "PART_OF_DATA", flat: false, nodeCount: 29 },
  { id: "systems", title: "Systems and applications", short: "Systems", hierarchy: "PART_OF_SYSTEM", flat: false, nodeCount: 67 },
];

const POOLS: Record<string, NodeRef[]> = {
  strategy: [goalVolume, epicOnboarding],
  markets: [segMid, cmpAdyen],
  portfolio: [capFraud, prdRefund],
  processes: [procSettle, procCash],
  organization: [orgPayments, teamRisk],
  data: [storeLedger, storeLegacy],
  systems: [appGateway, appLedger],
};

function expectation(input: {
  id: string;
  label: string;
  path: string;
  to: string;
  satisfied: number;
  total: number;
  failing?: NodeRef[];
  groupBy?: Expectation["groupBy"];
}): Expectation {
  return { min: 1, failing: [], ...input };
}

const TYPES: TypeRow[] = [
  {
    domainId: "strategy",
    type: "Epic",
    nodeCount: 27,
    expectations: [
      expectation({
        id: "epic-theme",
        label: "Reaches a Theme",
        path: "SUPPORTS",
        to: "Theme",
        satisfied: 19,
        total: 27,
        failing: [epicOnboarding, epicDashboard, epicRefunds],
        groupBy: {
          type: "Theme",
          rows: [
            { name: "Grow merchant volume", count: 10 },
            { name: "Reduce fraud losses", count: 3 },
            { name: "Cut cost to serve", count: 4 },
            { name: "Enter instant payments", count: 2 },
          ],
          none: 8,
          noneNote: "Link these epics to a theme, or ask why they exist.",
        },
      }),
      expectation({
        id: "epic-case",
        label: "Has a Business case",
        path: "HAS_CASE",
        to: "BusinessCase",
        satisfied: 16,
        total: 27,
        failing: [epicOnboarding, epicDashboard, epicReports],
      }),
      expectation({
        id: "epic-cap",
        label: "Realized by a Capability",
        path: "REALISED_BY",
        to: "Capability",
        satisfied: 15,
        total: 27,
        failing: [epicOnboarding, epicRefunds],
      }),
    ],
  },
  {
    domainId: "strategy",
    type: "Initiative",
    nodeCount: 0,
    expectations: [
      expectation({
        id: "initiative-goal",
        label: "Reaches a Goal",
        path: "SUPPORTS",
        to: "Goal",
        satisfied: 0,
        total: 0,
      }),
    ],
  },
  { domainId: "strategy", type: "Regulation", nodeCount: 9, expectations: [] },
  { domainId: "markets", type: "Competitor", nodeCount: 12, expectations: [] },
  {
    domainId: "portfolio",
    type: "Capability",
    nodeCount: 28,
    expectations: [
      expectation({
        id: "cap-owner",
        label: "Has an owner",
        path: "OWNED_BY",
        to: "OrgUnit",
        satisfied: 26,
        total: 28,
        failing: [teamDigital, teamRisk],
        groupBy: {
          type: "Org unit",
          rows: [
            { name: "Digital Channels", count: 12 },
            { name: "Core Payments", count: 10 },
            { name: "Risk", count: 4 },
          ],
          none: 2,
          noneNote: "Assign an owner before the next planning round.",
        },
      }),
      expectation({
        id: "cap-prd",
        label: "Has a Feature PRD",
        path: "SPECIFIED_BY",
        to: "FeaturePRD",
        satisfied: 17,
        total: 28,
        failing: [cap3ds, capToken, capCharge],
      }),
    ],
  },
  {
    domainId: "portfolio",
    type: "Feature PRD",
    nodeCount: 28,
    expectations: [
      expectation({
        id: "prd-wi",
        label: "Tracked in a work item",
        path: "TRACKED_IN",
        to: "WorkItem",
        satisfied: 20,
        total: 28,
        failing: [prdRefund, prdFeed],
      }),
      expectation({
        id: "prd-app",
        label: "Realized in an App feature",
        path: "REALISED_BY",
        to: "AppFeature",
        satisfied: 15,
        total: 28,
        failing: [prdRefund],
      }),
    ],
  },
  {
    domainId: "portfolio",
    type: "Product",
    nodeCount: 5,
    expectations: [
      expectation({
        id: "prod-cap",
        label: "Has a Capability",
        path: "HAS_CAPABILITY",
        to: "Capability",
        satisfied: 4,
        total: 5,
        failing: [node("PRO", 0x2, "Checkout")],
      }),
    ],
  },
  {
    domainId: "processes",
    type: "Process",
    nodeCount: 38,
    expectations: [
      expectation({
        id: "proc-owner",
        label: "Has an owner",
        path: "OWNED_BY",
        to: "Team",
        satisfied: 20,
        total: 38,
        failing: [procManual, procCash],
      }),
    ],
  },
  { domainId: "organization", type: "Org unit", nodeCount: 44, expectations: [] },
  { domainId: "data", type: "Data store", nodeCount: 29, expectations: [] },
  {
    domainId: "systems",
    type: "Application",
    nodeCount: 18,
    expectations: [
      expectation({
        id: "app-src",
        label: "Has a source link",
        path: "HAS_SOURCE",
        to: "Source",
        satisfied: 7,
        total: 18,
        failing: [appSettle, appNotify, appRules],
      }),
    ],
  },
];

const PERCENT: readonly (readonly number[])[] = [
  [84, 35, 71, 22, 48, 8, 31],
  [29, 58, 52, 12, 9, 6, 4],
  [66, 41, 76, 38, 93, 24, 81],
  [14, 10, 57, 47, 62, 53, 44],
  [11, 4, 38, 46, 91, 5, 18],
  [3, 2, 19, 41, 14, 33, 58],
  [24, 3, 77, 29, 36, 52, 72],
];

const PAIR_RULES: Record<string, string[]> = {
  "strategy>portfolio": ["Epic -REALISED_BY-> Capability, min 1"],
  "strategy>strategy": ["Epic -SUPPORTS-> Theme, min 1", "Epic -HAS_CASE-> BusinessCase, min 1"],
  "portfolio>organization": ["Capability -OWNED_BY-> OrgUnit, min 1"],
  "portfolio>systems": ["Capability -SUPPORTED_BY-> Application, min 1"],
  "portfolio>strategy": ["Capability -SUPPORTS-> Theme, min 1"],
  "systems>portfolio": ["Application -SUPPORTS-> Capability, min 1"],
  "systems>data": ["Application -USES-> BusinessObject, min 1"],
  "processes>organization": ["ProcessStep -OWNED_BY-> Team, min 1"],
  "processes>portfolio": ["Process -SUPPORTED_BY-> Capability, min 1"],
  "markets>portfolio": ["Segment -SUPPORTED_BY-> Product, min 1"],
};

function buildMatrix(domains: DomainRow[]): MatrixCell[] {
  const cells: MatrixCell[] = [];
  domains.forEach((from, i) => {
    const row = PERCENT[i];
    if (!row) return;
    domains.forEach((to, j) => {
      const percent = row[j];
      if (percent === undefined) return;
      const total = from.nodeCount;
      const satisfied = Math.min(total, Math.round((total * percent) / 100));
      const key = `${from.id}>${to.id}`;
      const diagonal = i === j;
      const listed = PAIR_RULES[key];
      const rules = listed ?? [
        diagonal
          ? from.flat
            ? "Roots count as populated in this flat domain."
            : `Every node reaches its parent via ${from.hierarchy}.`
          : `No expectation is declared for this pair. The share counts any relation into ${to.short}.`,
      ];
      const failCount = total - satisfied;
      const pool = POOLS[from.id] ?? [];
      cells.push({
        fromId: from.id,
        toId: to.id,
        kind: diagonal ? "populated" : "linked",
        percent,
        total,
        satisfied,
        rules,
        failing: failCount > 0 ? pool.slice(0, 2) : [],
      });
    });
  });
  return cells;
}

function hop(ref: NodeRef, type: string, domainId: string, via: string): SliceHop {
  return { id: ref.id, title: ref.title, type, domainId, via };
}

const SLICE_NODES: SliceNode[] = [
  {
    id: "epic-onboarding",
    title: "Merchant onboarding epic",
    broken: "No capability realizes this epic, so the trace stops before portfolio and systems.",
    hops: [
      hop(epicOnboarding, "Epic", "strategy", ""),
      hop(teamDigital, "Team", "organization", "OWNED_BY"),
    ],
  },
  {
    id: "fraud-screening",
    title: "Fraud screening",
    broken: "",
    hops: [
      hop(capFraud, "Capability", "portfolio", ""),
      hop(appFraud, "Application", "systems", "REALISED_BY"),
      hop(teamRisk, "Team", "organization", "OWNED_BY"),
      hop(orgPayments, "Org unit", "organization", "REPORTS_INTO"),
    ],
  },
  {
    id: "settlement-run",
    title: "Settlement run",
    broken: "",
    hops: [
      hop(procSettle, "Process", "processes", ""),
      hop(appLedger, "Application", "systems", "SUPPORTED_BY"),
      hop(storeLedger, "Data store", "data", "USES"),
    ],
  },
];

const SLICE_QUESTIONS: SliceQuestion[] = [
  {
    viewpointId: "capability-heatmap",
    question: "Which capabilities are thinly supported?",
    short: "Thinly supported capabilities",
    steps: [
      { type: "Capability", domainId: "portfolio", nodes: 28, percent: 64 },
      { type: "Application", domainId: "systems", nodes: 18, percent: 82 },
      { type: "Team", domainId: "organization", nodes: 14, percent: 71 },
    ],
  },
  {
    viewpointId: "retire-ledger",
    question: "Who is affected if the Ledger Service is retired?",
    short: "Retire Ledger Service",
    steps: [
      { type: "Application", domainId: "systems", nodes: 18, percent: 88 },
      { type: "Capability", domainId: "portfolio", nodes: 28, percent: 61 },
      { type: "Process step", domainId: "processes", nodes: 41, percent: 36 },
      { type: "Org unit", domainId: "organization", nodes: 9, percent: 91 },
    ],
  },
  {
    viewpointId: "goals-product",
    question: "Are all strategic goals backed by a product?",
    short: "Goals backed by a product",
    steps: [
      { type: "Goal", domainId: "strategy", nodes: 6, percent: 100 },
      { type: "Epic", domainId: "strategy", nodes: 27, percent: 70 },
      { type: "Capability", domainId: "portfolio", nodes: 28, percent: 85 },
      { type: "Product", domainId: "portfolio", nodes: 5, percent: 80 },
    ],
  },
];

function gap(item: Omit<GapItem, "state"> & { state: GapItem["state"] }): GapItem {
  return item;
}

const TO_BUILD: GapItem[] = [
  gap({ id: epicInstant.id, title: epicInstant.title, type: "Epic", domainId: "strategy", state: "target", note: "Evidence candidate: note launch-plan.md" }),
  gap({ id: capPayout.id, title: capPayout.title, type: "Capability", domainId: "portfolio", state: "target", note: "Realized by Instant Rails Adapter." }),
  gap({ id: prdFeed.id, title: prdFeed.title, type: "Feature PRD", domainId: "portfolio", state: "target", note: "No baseline evidence yet." }),
  gap({ id: procCharge.id, title: procCharge.title, type: "Process", domainId: "processes", state: "target", note: "Evidence candidate: IN-04." }),
  gap({ id: teamSquad.id, title: teamSquad.title, type: "Team", domainId: "organization", state: "target", note: "Reports into Payments." }),
  gap({ id: appRails.id, title: appRails.title, type: "Application", domainId: "systems", state: "target", note: "Evidence candidate: repo payments-instant." }),
];

const RETIRE: GapItem[] = [
  gap({ id: capBatch.id, title: capBatch.title, type: "Capability", domainId: "portfolio", state: "baseline", note: "Superseded by Instant payout." }),
  gap({ id: procManual.id, title: procManual.title, type: "Process", domainId: "processes", state: "baseline", note: "No target element carries this process forward." }),
  gap({ id: storeLegacy.id, title: storeLegacy.title, type: "Data store", domainId: "data", state: "baseline", note: "No target element carries this store forward." }),
  gap({ id: appBilling.id, title: appBilling.title, type: "Application", domainId: "systems", state: "baseline", note: "Replaced by Instant Rails Adapter." }),
  gap({ id: appNotify.id, title: appNotify.title, type: "Application", domainId: "systems", state: "baseline", note: "No target element carries this application forward." }),
];

const AGNOSTIC: AgnosticFact[] = [
  { id: "nodes", label: "Core nodes", detail: "322 entity nodes sit in the core layer." },
  { id: "parent", label: "Hierarchy parents", detail: "The Matrix diagonal is the share of nodes under a hierarchy parent." },
  { id: "links", label: "Cross-domain links", detail: "Each other Matrix cell is the share of nodes that link to the other domain." },
  { id: "orphans", label: "Orphan nodes", detail: "Orphan nodes are core entity nodes with no edge to another entity." },
];

export const FIXTURE: CompletenessReport = {
  source: "fixture",
  expectationsDeclared: true,
  expectationsFile: "model/expectations.yaml",
  layer: "core",
  domains: DOMAINS,
  types: TYPES,
  matrix: buildMatrix(DOMAINS),
  sliceNodes: SLICE_NODES,
  sliceQuestions: SLICE_QUESTIONS,
  toBuild: TO_BUILD,
  retire: RETIRE,
  unchanged: [appGateway, appLedger, teamRisk, procSettle],
  unchangedCount: 41,
  agnostic: AGNOSTIC,
};

export const AGNOSTIC_REPORT: CompletenessReport = {
  ...FIXTURE,
  expectationsDeclared: false,
  types: FIXTURE.types.map((type) => ({ ...type, expectations: [] })),
};

export const EMPTY_REPORT: CompletenessReport = {
  source: "fixture",
  expectationsDeclared: false,
  expectationsFile: "model/expectations.yaml",
  layer: "core",
  domains: [],
  types: [],
  matrix: [],
  sliceNodes: [],
  sliceQuestions: [],
  toBuild: [],
  retire: [],
  unchanged: [],
  unchangedCount: 0,
  agnostic: [],
};
