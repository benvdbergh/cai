import type { Direction, ImpactRow } from "./model.ts";

export const DEFAULT_NODE = "APP-a1b2c3d4-e5f6";
export const DEFAULT_TITLE = "Ledger Service";

export function fixtureModel(): unknown {
  return {
    domains: [
      { id: "organization", title: "Organization", root: "vault/organization" },
      { id: "strategy", title: "Strategy", root: "vault/strategy" },
      { id: "processes", title: "Processes", root: "vault/processes" },
      { id: "portfolio", title: "Portfolio", root: "vault/portfolio" },
      { id: "systems", title: "Systems", root: "vault/systems" },
    ],
    types: [
      { name: "OrgUnit", prefix: "OU", domain: "organization", label: "Organizational unit" },
      { name: "Process", prefix: "PC", domain: "processes", label: "Process" },
      { name: "Theme", prefix: "TH", domain: "strategy", label: "Theme" },
      { name: "Epic", prefix: "EP", domain: "strategy", label: "Epic" },
      { name: "BusinessCase", prefix: "BC", domain: "strategy", label: "Business case" },
      { name: "Capability", prefix: "CA", domain: "portfolio", label: "Capability" },
      { name: "Application", prefix: "APP", domain: "systems", label: "Application" },
    ],
    relations: [
      { type: "REPORTS_INTO", from: ["OrgUnit"], to: ["OrgUnit"], cardinality: "many", vocabulary: "composition" },
      { type: "OWNED_BY", from: ["Process", "Theme"], to: ["OrgUnit"], cardinality: "one", vocabulary: "assignment" },
      { type: "REALIZED_BY", from: ["Epic"], to: ["Capability"], cardinality: "many", vocabulary: "realization" },
      { type: "RUNS_ON", from: ["Process"], to: ["Application"], cardinality: "many", vocabulary: "serving" },
      { type: "HAS_CASE", from: ["Epic"], to: ["BusinessCase"], cardinality: "one" },
    ],
    unmapped: ["HAS_CASE"],
    vocabulary: [
      {
        term: "composition",
        reads_as: "is part of (strongly)",
        impact: "target-to-source",
        relations: [{ type: "REPORTS_INTO", from: ["OrgUnit"], to: ["OrgUnit"], cardinality: "many", inverse: false }],
      },
      {
        term: "assignment",
        reads_as: "is responsible for or performs",
        impact: null,
        relations: [{ type: "OWNED_BY", from: ["Process", "Theme"], to: ["OrgUnit"], cardinality: "one", inverse: true }],
      },
      {
        term: "realization",
        reads_as: "implements",
        impact: "source-to-target",
        relations: [{ type: "REALIZED_BY", from: ["Epic"], to: ["Capability"], cardinality: "many", inverse: false }],
      },
      {
        term: "serving",
        reads_as: "provides functionality to",
        impact: "source-to-target",
        relations: [{ type: "RUNS_ON", from: ["Process"], to: ["Application"], cardinality: "many", inverse: true }],
      },
    ],
  };
}

const dependents: ImpactRow[] = [
  {
    id: "PC-d0e1f2a3-b4c5",
    title: "Settlement run",
    domain: "processes",
    term: "serving",
    relation: "RUNS_ON",
    via: DEFAULT_NODE,
    distance: 1,
    state: "baseline",
  },
  {
    id: "APP-c1d2e3f4-a5b6",
    title: "Realtime Rails",
    domain: "systems",
    term: "realization",
    relation: "REALIZED_BY",
    via: DEFAULT_NODE,
    distance: 1,
    state: "target",
  },
];

const dependencies: ImpactRow[] = [
  {
    id: "CA-f1a2b3c4-d5e6",
    title: "Fraud screening",
    domain: "portfolio",
    term: "serving",
    relation: "RUNS_ON",
    via: DEFAULT_NODE,
    distance: 1,
    state: "baseline",
  },
];

export function fixtureImpact(nodeId: string, direction: Direction): ImpactRow[] {
  if (nodeId !== DEFAULT_NODE) return [];
  const rows = direction === "dependencies" ? dependencies : dependents;
  return rows.map((row) => ({ ...row }));
}

export const FIXTURE_NODES = [
  { id: DEFAULT_NODE, title: DEFAULT_TITLE },
  { id: "PC-d0e1f2a3-b4c5", title: "Settlement run" },
] as const;
