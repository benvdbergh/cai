export type Band = "ok" | "warn" | "fail";

export type NodeRef = { id: string; title: string };

export type ExpectationGroup = {
  type: string;
  rows: { name: string; count: number }[];
  none: number;
  noneNote: string;
};

export type Expectation = {
  id: string;
  label: string;
  path: string;
  to: string;
  min: number;
  satisfied: number;
  total: number;
  failing: NodeRef[];
  groupBy?: ExpectationGroup;
};

export type TypeRow = {
  domainId: string;
  type: string;
  nodeCount: number;
  expectations: Expectation[];
};

export type DomainRow = {
  id: string;
  title: string;
  short: string;
  hierarchy: string;
  flat: boolean;
  nodeCount: number;
};

export type MatrixCell = {
  fromId: string;
  toId: string;
  kind: "populated" | "linked";
  percent: number;
  total: number;
  satisfied: number;
  rules: string[];
  failing: NodeRef[];
};

export type SliceHop = {
  id: string;
  title: string;
  type: string;
  domainId: string;
  via: string;
};

export type SliceNode = {
  id: string;
  title: string;
  hops: SliceHop[];
  broken: string;
};

export type SliceStep = {
  type: string;
  domainId: string;
  nodes: number;
  percent: number;
};

export type SliceQuestion = {
  viewpointId: string;
  question: string;
  short: string;
  steps: SliceStep[];
};

export type GapItem = {
  id: string;
  title: string;
  type: string;
  domainId: string;
  state: "baseline" | "target";
  note: string;
};

export type AgnosticFact = { id: string; label: string; detail: string };

export type CompletenessReport = {
  source: "fixture";
  expectationsDeclared: boolean;
  expectationsFile: string;
  layer: "core";
  domains: DomainRow[];
  types: TypeRow[];
  matrix: MatrixCell[];
  sliceNodes: SliceNode[];
  sliceQuestions: SliceQuestion[];
  toBuild: GapItem[];
  retire: GapItem[];
  unchanged: NodeRef[];
  unchangedCount: number;
  agnostic: AgnosticFact[];
};

export type JumpTarget = {
  kind: "node" | "file";
  id: string;
  label: string;
};

export type Headlines = {
  met: number;
  scored: number;
  failingNodes: number;
  nodeTotal: number;
  belowTarget: number;
  typesWithout: string[];
};

export function bandFromRatio(satisfied: number, total: number): Band | "empty" {
  if (total <= 0) return "empty";
  const share = satisfied / total;
  if (share >= 0.7) return "ok";
  if (share >= 0.4) return "warn";
  return "fail";
}

export function bandFromPercent(percent: number): Band {
  if (percent >= 70) return "ok";
  if (percent >= 40) return "warn";
  return "fail";
}

export function headlines(report: CompletenessReport): Headlines {
  const cells = report.types.flatMap((type) =>
    type.expectations.map((expectation) => ({
      type,
      expectation,
      band: bandFromRatio(expectation.satisfied, expectation.total),
    })),
  );
  const scored = cells.filter((cell) => cell.band !== "empty");
  const ids = new Set<string>();
  for (const cell of scored) {
    for (const failing of cell.expectation.failing) ids.add(failing.id);
  }
  const nodeTotal = report.types
    .filter((type) => type.expectations.some((expectation) => expectation.total > 0))
    .reduce((sum, type) => sum + type.nodeCount, 0);
  return {
    met: scored.filter((cell) => cell.band === "ok").length,
    scored: scored.length,
    failingNodes: ids.size,
    nodeTotal,
    belowTarget: scored.filter((cell) => cell.band === "warn" || cell.band === "fail").length,
    typesWithout: report.types.filter((type) => type.expectations.length === 0).map((type) => type.type),
  };
}
