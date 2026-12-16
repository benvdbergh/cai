/**
 * The drawing rules both renderers share (FEAT-062, D55). None of them uses color alone
 * (AC-045.17): kind is a shape, a target element has a dashed outline, a proposed edge has a
 * dashed line, a retired element has a text mark and a change tone has a text badge.
 */
import type { ChangeTone, ElementState, NodeKind, NodeView } from "./model.ts";

export type Shape2d = "rounded" | "square" | "diamond";
export type Shape3d = "sphere" | "box" | "octahedron";

interface KindRule {
  shape2d: Shape2d;
  shape3d: Shape3d;
  /** The legend word for the shape. The 2D and 3D legends use the same word (AC-062.5). */
  word: string;
  /** How the legend names the kind. */
  name: string;
}

export const KIND_RULES: Readonly<Record<NodeKind, KindRule>> = {
  entity: { shape2d: "rounded", shape3d: "sphere", word: "Round", name: "entity" },
  note: { shape2d: "square", shape3d: "box", word: "Square", name: "note" },
  working: { shape2d: "square", shape3d: "box", word: "Square", name: "working item" },
  source: { shape2d: "diamond", shape3d: "octahedron", word: "Diamond", name: "source" },
};

const KIND_ORDER: readonly NodeKind[] = ["entity", "note", "working", "source"];

/** A target element has a dashed outline (AC-062.6). */
export function isTarget(element: { state: ElementState }): boolean {
  return element.state === "target";
}

/**
 * A proposed edge, from its status, and a target edge have a dashed line. Confidence never makes
 * a line dashed: a weak current edge is still current (D53, AC-062.11).
 */
export function isDashedEdge(edge: { status?: string | null; state: ElementState }): boolean {
  return edge.status === "proposed" || edge.state === "target";
}

/** Statuses worth a text mark (FEAT-062 data audit). "active" and "draft" are not. */
const MARKED_STATUS: ReadonlySet<string> = new Set(["proposed", "rejected", "superseded", "deprecated", "archived"]);

export function statusMark(status: string | null | undefined): string | null {
  return status && MARKED_STATUS.has(status) ? status : null;
}

export const CHANGE_TONES: Readonly<Record<ChangeTone, { badge: string; legend: string }>> = {
  added: { badge: "added", legend: "Added" },
  changed: { badge: "changed", legend: "Changed" },
  removed: { badge: "removed", legend: "Removed or retired" },
  unchanged: { badge: "unchanged", legend: "Unchanged" },
};

const TONE_ORDER: readonly ChangeTone[] = ["added", "changed", "removed", "unchanged"];

/** What hover shows: title, type label and domain (AC-062.12). */
export function hoverText(node: Pick<NodeView, "title" | "typeLabel" | "domainTitle"> & Partial<Pick<NodeView, "kind" | "sourceKind">>): string {
  if (node.kind === "source") return `${node.title} · ${node.sourceKind ? `Source · ${node.sourceKind}` : "Source"}`;
  return `${node.title} · ${node.typeLabel} · ${node.domainTitle}`;
}

/** The accessible name of a node: what the card shows, and the marks in words (AC-062.6). */
export function nodeAccessibleName(node: NodeView): string {
  // A source has no type or domain: its card shows its source kind instead (FEAT-071).
  const parts = node.kind === "source" ? [node.title, node.sourceKind ? `Source, ${node.sourceKind}` : "Source"] : [node.title, node.typeLabel, node.domainTitle];
  if (isTarget(node)) parts.push("target");
  const mark = statusMark(node.status);
  if (mark) parts.push(mark);
  if (node.change) parts.push(CHANGE_TONES[node.change].badge);
  if (node.badge) parts.push(node.badge);
  return parts.join(", ");
}

export type LegendGlyph = Shape2d | "dashed-outline" | "dashed-line" | `tone-${ChangeTone}`;

export interface LegendEntry {
  key: string;
  glyph: LegendGlyph;
  text: string;
}

/**
 * The legend for one drawing: only the shapes, outlines, lines and tones it uses (AC-062.20).
 * Kinds that share a shape share one entry, such as "Square: note or working item".
 */
export function legendEntries(
  nodes: readonly { kind: NodeKind; state: ElementState; change?: ChangeTone }[],
  edges: readonly { status?: string | null; state: ElementState; change?: ChangeTone }[] = [],
): LegendEntry[] {
  const kinds = new Set(nodes.map((node) => node.kind));
  const byWord = new Map<string, { glyph: Shape2d; names: string[] }>();
  for (const kind of KIND_ORDER) {
    if (!kinds.has(kind)) continue;
    const rule = KIND_RULES[kind];
    const entry = byWord.get(rule.word) ?? { glyph: rule.shape2d, names: [] };
    entry.names.push(rule.name);
    byWord.set(rule.word, entry);
  }
  const out: LegendEntry[] = [...byWord].map(([word, entry]) => ({
    key: `shape:${word.toLowerCase()}`,
    glyph: entry.glyph,
    text: `${word}: ${entry.names.join(" or ")}`,
  }));
  if (nodes.some(isTarget)) out.push({ key: "outline:target", glyph: "dashed-outline", text: "Dashed outline: target" });
  if (edges.some(isDashedEdge)) out.push({ key: "line:dashed", glyph: "dashed-line", text: "Dashed line: proposed or target edge" });
  const tones = new Set([...nodes, ...edges].flatMap((item) => (item.change ? [item.change] : [])));
  for (const tone of TONE_ORDER) {
    if (tones.has(tone)) out.push({ key: `tone:${tone}`, glyph: `tone-${tone}`, text: CHANGE_TONES[tone].legend });
  }
  return out;
}
