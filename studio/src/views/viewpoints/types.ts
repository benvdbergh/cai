export type Origin = "user" | "agent" | "default";
export type Layout = "tree" | "list" | "graph" | "diagram" | "matrix" | "heatmap";
export type StateFilter = "baseline" | "target" | "both";
export type LayerFilter = "core" | "core+working";
export type GroupBy = "none" | "parent" | "type" | "domain";
export type NodeState = "baseline" | "target";
export type NodeLayer = "core" | "working";
export type Band = "ok" | "warn" | "fail";

export interface Domain {
  id: string;
  title: string;
  hierarchy: string;
  types: string[];
}

export interface GraphNode {
  id: string;
  name: string;
  type: string;
  domain: string;
  parent: string;
  state: NodeState;
  layer: NodeLayer;
  status: string;
  /** Numeric properties of the type, for example `maturity`. A missing property scores 0. */
  properties?: Record<string, number>;
}

export interface GraphEdge {
  from: string;
  to: string;
  relation: string;
  state: NodeState;
}

export interface CatalogEntry {
  from: string;
  to: string;
  relation: string;
  term: string;
}

export interface Viewpoint {
  id: string;
  title: string;
  question: string;
  domains: string[];
  types: string[];
  relations: string[];
  depth: number;
  state: StateFilter;
  layer: LayerFilter;
  where: string;
  layout: Layout;
  groupBy: GroupBy;
  measure: string;
  origin: Origin;
  draft: boolean;
  positions: Record<string, [number, number]>;
}

export interface ViewpointBundle {
  domains: Domain[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  catalog: CatalogEntry[];
  measurePresets: string[];
  viewpoints: Viewpoint[];
  /** True when the bundle came from caid; saves and deletes then write the file. */
  live?: boolean;
}

export interface ScopeRow {
  id: string;
  name: string;
  type: string;
  domain: string;
  value: number;
  band: Band;
  group: string;
  links: string;
  target: boolean;
  parent: string;
}

export interface TreeRow {
  id: string;
  name: string;
  type: string;
  level: number;
  target: boolean;
  context: boolean;
}

export interface MatrixModel {
  columns: { id: string; name: string }[];
  rows: { id: string; name: string; cells: { text: string; on: boolean; target: boolean }[] }[];
}

export interface GraphModel {
  nodes: { id: string; name: string; x: number; y: number; target: boolean; inScope: boolean }[];
  lines: { key: string; x1: number; y1: number; x2: number; y2: number; target: boolean }[];
}

export interface AddedNode {
  id: string;
  name: string;
  type: string;
  domain: string;
  state: NodeState;
  applied: boolean;
}

export interface AddedEdge {
  from: string;
  to: string;
  relation: string;
  term: string;
  applied: boolean;
}

export interface DiagramEdit {
  mode: "saved" | "manual";
  positions: Record<string, { x: number; y: number }>;
  added: AddedNode[];
  addedEdges: AddedEdge[];
  retired: { id: string; name: string; applied: boolean }[];
  renames: { id: string; from: string; to: string; applied: boolean }[];
}

export interface AgentHandoff {
  kind: "viewpoint-question" | "propose-model-change" | "question-pipeline";
  question?: string;
  tools: string[];
  viewpointId?: string;
  fromType?: string;
  toType?: string;
  automation?: string;
  "dry-run"?: true;
}

export const VIEWPOINT_TOOLS = [
  "list_viewpoints",
  "get_viewpoint",
  "save_viewpoint",
  "delete_viewpoint",
  "run_viewpoint",
] as const;

export const HANDOFF_EVENT = "cai-agent-handoff";

export const BOX_W = 168;
export const BOX_H = 64;
