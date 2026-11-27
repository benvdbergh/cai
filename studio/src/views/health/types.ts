export type HealthBand = "ok" | "warn" | "fail";

export type OpenTarget = {
  kind: "viewpoint" | "node";
  id: string;
};

export type HealthProblem = {
  text: string;
  target: OpenTarget;
};

export type HealthCheck = {
  id: string;
  title: string;
  detail: string;
  score: number;
  band: HealthBand;
  count: number;
  label?: string;
  problems: HealthProblem[];
};

export type ScoreRow = {
  label: string;
  score: number;
  band: HealthBand;
};

export type HealthSnapshot = {
  lastCheck: string;
  coreNodes: number;
  confirmedEdges: number;
  workingItems: number;
  byType: ScoreRow[];
  byDomain: ScoreRow[];
  trend: number[];
  checks: HealthCheck[];
};

export type ViewProps = {
  snapshot?: HealthSnapshot | null;
  status?: "loading" | "error" | "ready";
  errorDetail?: string;
  onRetry?: () => void;
  onOpen?: (target: OpenTarget) => void;
  onShowInProblems?: (checkId: string) => void;
};
