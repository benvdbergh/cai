/**
 * Fixed layouts for small, known shapes (FEAT-062): a pair, a fan and a row need no layout engine,
 * so a view that uses only these never loads ELK.js (AC-062.16). The grid is also the fallback when
 * a layout fails (AC-062.19).
 */
import type { FlatNode, PlacedNode } from "./elk-layout.ts";

export type FixedLayoutKind = "pair" | "fan" | "row" | "grid";

const GAP_X = 72;
const GAP_Y = 24;

function place(node: FlatNode, x: number, y: number): PlacedNode {
  return { id: node.id, position: { x, y }, width: node.width, height: node.height };
}

function row(nodes: readonly FlatNode[], gap: number): PlacedNode[] {
  let x = 0;
  return nodes.map((node) => {
    const placed = place(node, x, 0);
    x += node.width + gap;
    return placed;
  });
}

/** The first node on the left, the others in one column on the right, centered on it. */
function fan(nodes: readonly FlatNode[]): PlacedNode[] {
  const [hub, ...spokes] = nodes;
  if (!hub) return [];
  const height = spokes.reduce((sum, node) => sum + node.height, 0) + GAP_Y * Math.max(0, spokes.length - 1);
  const x = hub.width + GAP_X * 2;
  let y = 0;
  const placed = spokes.map((node) => {
    const at = place(node, x, y);
    y += node.height + GAP_Y;
    return at;
  });
  return [place(hub, 0, Math.max(0, (height - hub.height) / 2)), ...placed];
}

function grid(nodes: readonly FlatNode[]): PlacedNode[] {
  const columns = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
  const width = Math.max(0, ...nodes.map((node) => node.width));
  const height = Math.max(0, ...nodes.map((node) => node.height));
  return nodes.map((node, i) => place(node, (i % columns) * (width + GAP_Y), Math.floor(i / columns) * (height + GAP_Y)));
}

/** Positions in input order. Fixed layouts ignore compound parents: every node sits on the root. */
export function fixedLayout(kind: FixedLayoutKind, nodes: readonly FlatNode[]): PlacedNode[] {
  if (kind === "fan") return fan(nodes);
  if (kind === "grid") return grid(nodes);
  return row(nodes, kind === "pair" ? GAP_X * 2 : GAP_X);
}
