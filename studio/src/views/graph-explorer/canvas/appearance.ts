/**
 * How nodes and edges look, as plain data. The canvas turns these into Three.js objects;
 * tests read them directly because jsdom has no WebGL.
 */
import type { ExplorerEdge, ExplorerNode, NodeKind } from "../graph.ts";
import type { Emphasis } from "../highlight/emphasis.ts";

/** Circle: entity. Square: note or working item. Diamond: source (FEAT-045, design legend). */
export type NodeShape = "sphere" | "box" | "octahedron";
/** Dashed ring: target element. */
export type NodeOutline = "none" | "dashed";

export interface NodeAppearance {
  shape: NodeShape;
  outline: NodeOutline;
  size: number;
  color: string;
  opacity: number;
}

export interface EdgeAppearance {
  /** Dashed: proposed, target or working edge. */
  dashed: boolean;
  highlighted: boolean;
  opacity: number;
}

export const DIMMED_NODE_OPACITY = 0.15;
export const DIMMED_EDGE_OPACITY = 0.06;
export const NODE_OPACITY = 0.95;
export const EDGE_OPACITY = 0.45;

export const SHAPE_LEGEND = "Circle: entity · square: note or working item · diamond: source. Dashed ring: target. Dashed line: proposed, target or working edge.";

export function nodeShape(kind: NodeKind): NodeShape {
  if (kind === "source") return "octahedron";
  if (kind === "note" || kind === "working") return "box";
  return "sphere";
}

/** Size grows with the number of edges, so well-connected nodes read as larger (FEAT-045 · Scope). */
export function nodeSize(degree: number): number {
  return 3 + Math.sqrt(Math.max(0, degree)) * 1.6;
}

export function nodeAppearance(
  node: ExplorerNode,
  input: { degree: number; color: string; emphasis: Emphasis | null },
): NodeAppearance {
  const dimmed = input.emphasis !== null && !input.emphasis.nodes.has(node.id);
  return {
    shape: nodeShape(node.kind),
    outline: node.state === "target" ? "dashed" : "none",
    size: nodeSize(input.degree),
    color: input.color,
    opacity: dimmed ? DIMMED_NODE_OPACITY : NODE_OPACITY,
  };
}

export function edgeAppearance(edge: ExplorerEdge, emphasis: Emphasis | null): EdgeAppearance {
  const highlighted = emphasis !== null && emphasis.edges.has(edge.id);
  const dimmed = emphasis !== null && !highlighted;
  return {
    dashed: edge.state === "target" || edge.status === "proposed" || edge.layer === "working",
    highlighted,
    opacity: highlighted ? 0.95 : dimmed ? DIMMED_EDGE_OPACITY : EDGE_OPACITY,
  };
}

/** VS Code chart colors, read from the theme at runtime. These fallbacks only apply outside VS Code. */
export const CHART_COLOR_VARS = [
  ["--vscode-charts-blue", "#3794ff"],
  ["--vscode-charts-purple", "#b180d7"],
  ["--vscode-charts-red", "#f14c4c"],
  ["--vscode-charts-orange", "#d18616"],
  ["--vscode-charts-yellow", "#cca700"],
  ["--vscode-charts-green", "#89d185"],
] as const;

/** Domain colors repeat when domains outnumber the theme's chart colors (D34). */
export function domainColor(index: number, palette: readonly string[]): string {
  if (palette.length === 0) return "#888888";
  const slot = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[slot] ?? "#888888";
}

/** Normalize a CSS color for Three.js: drop the alpha of #rrggbbaa / #rgba; null when empty. */
export function cssColor(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  if (text === "") return null;
  if (/^#[0-9a-fA-F]{8}$/.test(text)) return text.slice(0, 7);
  if (/^#[0-9a-fA-F]{4}$/.test(text)) return text.slice(0, 4);
  return text;
}
