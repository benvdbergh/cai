/**
 * What the layout and display settings mean for the visible graph, as plain data (FEAT-054).
 * The canvas and the legend both read this, so the legend always names the colors the canvas draws
 * (AC-054.5). Tests read it directly because jsdom has no WebGL.
 */
import { CHART_COLOR_VARS, domainColor } from "../canvas/appearance.ts";
import { degrees, type ExplorerEdge, type ExplorerGraph, type ExplorerNode } from "../graph.ts";
import type { Emphasis } from "../highlight/emphasis.ts";
import type { ColorBy, LabelMode, LayoutMode, LayoutState } from "./state.ts";

/** A theme chart color by index (repeats past the theme's colors, D34), or the muted foreground. */
export type ColorToken = { chart: number } | "muted";

export interface LegendEntry {
  key: string;
  label: string;
  color: ColorToken;
}

/** One plane of the domain layers layout. */
export interface DomainPlane {
  domain: string;
  label: string;
  /** Height of the plane in graph space. */
  y: number;
  color: ColorToken;
}

export interface Display {
  mode: LayoutMode;
  spread: number;
  colorBy: ColorBy;
  /** Color of every visible node. */
  colors: ReadonlyMap<string, ColorToken>;
  /** The legend for `colors`, one entry per color in use. */
  legend: readonly LegendEntry[];
  /** Nodes that show a label. */
  labels: ReadonlySet<string>;
  /** Planes of the domain layers layout; empty in the other layouts. */
  planes: readonly DomainPlane[];
}

/**
 * Below this an edge counts as low confidence: the default of the workspace setting
 * `minimum_confidence.explorer` (FEAT-070). At 0 no edge is low. The live graph carries the workspace's value.
 */
export const LOW_CONFIDENCE = 0;
/** Distance between domain planes. */
export const PLANE_GAP = 120;
/** Automatic labels name about a tenth of the nodes, at most this many. */
export const AUTO_LABEL_MAX = 12;
/** With a selection or highlight, automatic labels name at most this many emphasized nodes. */
export const EMPHASIS_LABEL_MAX = 30;

// Chart color slots (CHART_COLOR_VARS order: blue, purple, red, orange, yellow, green).
const BLUE = 0;
const ORANGE = 3;
const YELLOW = 4;

export const LAYOUT_OPTIONS: readonly { id: LayoutMode; label: string }[] = [
  { id: "force-3d", label: "3D force" },
  { id: "layers", label: "Domain layers" },
  { id: "flat", label: "2D" },
];

export const COLOR_OPTIONS: readonly { id: ColorBy; label: string }[] = [
  { id: "domain", label: "Domain" },
  { id: "state", label: "State" },
  { id: "confidence", label: "Low confidence" },
];

export const LABEL_OPTIONS: readonly { id: LabelMode; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "all", label: "All" },
  { id: "off", label: "Off" },
];

/** The token as a CSS color, for the legend. Same theme variables the canvas reads. */
export function tokenCss(token: ColorToken): string {
  if (token === "muted") return "var(--vscode-descriptionForeground, #9d9d9d)";
  const [name, fallback] = CHART_COLOR_VARS[token.chart % CHART_COLOR_VARS.length] ?? CHART_COLOR_VARS[0];
  return `var(${name}, ${fallback})`;
}

/** The token as a resolved color, for the canvas. */
export function tokenColor(token: ColorToken, palette: readonly string[], muted: string): string {
  return token === "muted" ? muted : domainColor(token.chart, palette);
}

/** Domains that have a visible node, in the model's domain order; unknown domains follow in first-seen order. */
export function shownDomains(graph: ExplorerGraph, visible: Pick<ExplorerGraph, "nodes">): { id: string; label: string }[] {
  const present = new Set(visible.nodes.map((node) => node.domain));
  const out = graph.domains.filter((domain) => present.has(domain.id)).map((domain) => ({ ...domain }));
  const known = new Set(out.map((domain) => domain.id));
  for (const node of visible.nodes) {
    if (known.has(node.domain)) continue;
    known.add(node.domain);
    out.push({ id: node.domain, label: node.domain });
  }
  return out;
}

function domainIndexOf(graph: ExplorerGraph): (id: string) => number {
  const index = new Map(graph.domains.map((domain, i) => [domain.id, i]));
  let next = graph.domains.length;
  return (id) => {
    let found = index.get(id);
    if (found === undefined) {
      found = next;
      next += 1;
      index.set(id, found);
    }
    return found;
  };
}

/** One plane per shown domain, first domain on top, centered on zero (AC-054.1, AC-054.2). */
export function domainPlanes(graph: ExplorerGraph, visible: Pick<ExplorerGraph, "nodes">): DomainPlane[] {
  const domains = shownDomains(graph, visible);
  const indexOf = domainIndexOf(graph);
  const middle = (domains.length - 1) / 2;
  return domains.map((domain, i) => ({
    domain: domain.id,
    label: domain.label,
    y: (middle - i) * PLANE_GAP,
    color: { chart: indexOf(domain.id) },
  }));
}

/** Nodes with an edge rated below the minimum, and nodes with an unrated edge (FEAT-070). */
function lowConfidenceNodes(edges: readonly ExplorerEdge[], minimum: number): { low: Set<string>; unrated: Set<string> } {
  const low = new Set<string>();
  const unrated = new Set<string>();
  for (const edge of edges) {
    const into = edge.confidence === null ? unrated : edge.confidence < minimum ? low : undefined;
    if (!into) continue;
    into.add(edge.from);
    into.add(edge.to);
  }
  return { low, unrated };
}

/** Each visible node's color and the legend that names them (AC-054.5). */
export function coloring(
  graph: ExplorerGraph,
  visible: ExplorerGraph,
  colorBy: ColorBy,
): { colors: Map<string, ColorToken>; legend: LegendEntry[] } {
  const colors = new Map<string, ColorToken>();
  const used = new Set<string>();
  let entries: LegendEntry[];

  if (colorBy === "state") {
    entries = [
      { key: "baseline", label: "Baseline", color: { chart: BLUE } },
      { key: "target", label: "Target", color: { chart: YELLOW } },
      { key: "working", label: "Working layer", color: "muted" },
    ];
    const byKey = new Map(entries.map((entry) => [entry.key, entry.color]));
    for (const node of visible.nodes) {
      const key = node.layer === "working" ? "working" : node.state;
      used.add(key);
      colors.set(node.id, byKey.get(key) ?? "muted");
    }
  } else if (colorBy === "confidence") {
    const minimum = graph.lowConfidence ?? LOW_CONFIDENCE;
    entries = [
      { key: "low", label: `Low confidence (an edge below ${minimum.toFixed(2)})`, color: { chart: ORANGE } },
      { key: "unrated", label: "Not rated (an edge nobody rated yet)", color: "muted" },
      { key: "ok", label: "No low-confidence edge", color: { chart: BLUE } },
    ];
    const byKey = new Map(entries.map((entry) => [entry.key, entry.color]));
    const { low, unrated } = lowConfidenceNodes(visible.edges, minimum);
    for (const node of visible.nodes) {
      const key = low.has(node.id) ? "low" : unrated.has(node.id) ? "unrated" : "ok";
      used.add(key);
      colors.set(node.id, byKey.get(key) ?? { chart: BLUE });
    }
  } else {
    const indexOf = domainIndexOf(graph);
    entries = shownDomains(graph, visible).map((domain) => ({
      key: `domain:${domain.id}`,
      label: domain.label,
      color: { chart: indexOf(domain.id) },
    }));
    entries.push({ key: "working", label: "Working layer", color: "muted" });
    for (const node of visible.nodes) {
      if (node.layer === "working") {
        used.add("working");
        colors.set(node.id, "muted");
        continue;
      }
      used.add(`domain:${node.domain}`);
      colors.set(node.id, { chart: indexOf(node.domain) });
    }
  }
  return { colors, legend: entries.filter((entry) => used.has(entry.key)) };
}

function byDegree(nodes: readonly ExplorerNode[], degree: ReadonlyMap<string, number>): ExplorerNode[] {
  return [...nodes].sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.id.localeCompare(b.id));
}

/**
 * Which nodes show a label. Automatic: with nothing selected or highlighted, only the most connected
 * nodes (AC-054.6); otherwise the selected node and the emphasized ones.
 */
export function labeledNodes(
  visible: ExplorerGraph,
  mode: LabelMode,
  emphasis: Emphasis | null,
  selectedId: string | null,
): Set<string> {
  if (mode === "off") return new Set();
  if (mode === "all") return new Set(visible.nodes.map((node) => node.id));
  const degree = degrees(visible.edges);
  if (emphasis !== null) {
    const emphasized = visible.nodes.filter((node) => emphasis.nodes.has(node.id));
    const out = new Set(byDegree(emphasized, degree).slice(0, EMPHASIS_LABEL_MAX).map((node) => node.id));
    if (selectedId && visible.nodes.some((node) => node.id === selectedId)) out.add(selectedId);
    return out;
  }
  const connected = visible.nodes.filter((node) => (degree.get(node.id) ?? 0) > 0);
  const count = Math.min(AUTO_LABEL_MAX, Math.max(1, Math.round(visible.nodes.length / 10)));
  return new Set(byDegree(connected, degree).slice(0, count).map((node) => node.id));
}

export function displayOf(
  graph: ExplorerGraph,
  visible: ExplorerGraph,
  layout: LayoutState,
  emphasis: Emphasis | null,
  selectedId: string | null,
): Display {
  const { colors, legend } = coloring(graph, visible, layout.colorBy);
  return {
    mode: layout.mode,
    spread: layout.spread,
    colorBy: layout.colorBy,
    colors,
    legend,
    labels: labeledNodes(visible, layout.labels, emphasis, selectedId),
    planes: layout.mode === "layers" ? domainPlanes(graph, visible) : [],
  };
}
