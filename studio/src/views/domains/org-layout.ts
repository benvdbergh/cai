import { childrenOf, roots, type EntityNode } from "./model.ts";

export const BOX_W = 196;
export const BOX_H = 68;
export const GAP_X = 24;
export const GAP_Y = 44;
export const PADDING = 32;

export interface OrgBox {
  node: EntityNode;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  childCount: number;
  folded: boolean;
}

export interface OrgConnector {
  id: string;
  parentId: string;
  childId: string;
  d: string;
  target: boolean;
}

export interface OrgLayout {
  boxes: OrgBox[];
  connectors: OrgConnector[];
  width: number;
  height: number;
}

export interface CanvasTransform {
  x: number;
  y: number;
  scale: number;
}

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 2;

/**
 * Lay out visible org units into a top-down hierarchy chart.
 * When no unit has children (flat forest before REPORTS_INTO/REPORTS_TO edges exist),
 * arrange roots in a balanced grid so the canvas stays readable without extreme width.
 */
export function layoutOrgChart(nodes: readonly EntityNode[], folded: ReadonlySet<string>): OrgLayout {
  if (nodes.length === 0) {
    return { boxes: [], connectors: [], width: 0, height: 0 };
  }

  const rootNodes = roots(nodes);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const kidsOf = new Map<string, EntityNode[]>();
  for (const node of nodes) {
    kidsOf.set(node.id, childrenOf(nodes, node.id));
  }

  const hasAnyHierarchy = nodes.some((node) => (kidsOf.get(node.id)?.length ?? 0) > 0);

  if (!hasAnyHierarchy && rootNodes.length > 4) {
    return layoutFlatGrid(rootNodes);
  }

  const pos = new Map<string, { x: number; y: number; depth: number }>();
  const visited = new Set<string>();
  const hidden = new Set<string>();
  const stepX = BOX_W + GAP_X;
  const stepY = BOX_H + GAP_Y;
  let leaf = 0;

  function markHidden(parentId: string): void {
    for (const child of kidsOf.get(parentId) ?? []) {
      if (hidden.has(child.id) || visited.has(child.id)) continue;
      hidden.add(child.id);
      markHidden(child.id);
    }
  }

  function place(node: EntityNode, depth: number): void {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const allKids = kidsOf.get(node.id) ?? [];
    const unvisitedKids = allKids.filter((child) => !visited.has(child.id));

    if (folded.has(node.id)) {
      pos.set(node.id, { x: PADDING + leaf * stepX, y: PADDING + depth * stepY, depth });
      leaf += 1;
      markHidden(node.id);
      return;
    }

    if (unvisitedKids.length === 0) {
      pos.set(node.id, { x: PADDING + leaf * stepX, y: PADDING + depth * stepY, depth });
      leaf += 1;
      return;
    }

    for (const child of unvisitedKids) {
      place(child, depth + 1);
    }

    const placedKids = unvisitedKids
      .map((child) => pos.get(child.id))
      .filter((entry): entry is { x: number; y: number; depth: number } => entry !== undefined);

    if (placedKids.length === 0) {
      pos.set(node.id, { x: PADDING + leaf * stepX, y: PADDING + depth * stepY, depth });
      leaf += 1;
      return;
    }

    const first = placedKids[0]!;
    const last = placedKids[placedKids.length - 1]!;
    pos.set(node.id, {
      x: (first.x + last.x) / 2,
      y: PADDING + depth * stepY,
      depth,
    });
  }

  for (const root of rootNodes) {
    place(root, 0);
  }

  // Defensive pass for any disconnected cycle whose nodes were not reachable from roots.
  for (const node of nodes) {
    if (!visited.has(node.id) && !hidden.has(node.id)) {
      place(node, 0);
    }
  }

  const boxes: OrgBox[] = [];
  for (const [id, coord] of pos) {
    const node = byId.get(id);
    if (!node) continue;
    const childCount = kidsOf.get(id)?.length ?? 0;
    boxes.push({
      node,
      x: coord.x,
      y: coord.y,
      width: BOX_W,
      height: BOX_H,
      depth: coord.depth,
      childCount,
      folded: folded.has(id),
    });
  }

  const connectors: OrgConnector[] = [];
  for (const box of boxes) {
    if (box.folded) continue;
    const kids = (kidsOf.get(box.node.id) ?? []).filter((child) => pos.has(child.id));
    if (kids.length === 0) continue;
    const parentCx = box.x + BOX_W / 2;
    const parentBottom = box.y + BOX_H;
    const midY = parentBottom + GAP_Y / 2;

    for (const child of kids) {
      const childCoord = pos.get(child.id);
      if (!childCoord) continue;
      const childCx = childCoord.x + BOX_W / 2;
      const childTop = childCoord.y;
      const d = `M ${parentCx} ${parentBottom} V ${midY} H ${childCx} V ${childTop}`;
      connectors.push({
        id: `${box.node.id}->${child.id}`,
        parentId: box.node.id,
        childId: child.id,
        d,
        target: box.node.state === "target" || child.state === "target",
      });
    }
  }

  const width = boxes.reduce((max, box) => Math.max(max, box.x + box.width), 0) + PADDING;
  const height = boxes.reduce((max, box) => Math.max(max, box.y + box.height), 0) + PADDING;
  return { boxes, connectors, width, height };
}

function layoutFlatGrid(nodes: readonly EntityNode[]): OrgLayout {
  const columns = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(nodes.length))));
  const stepX = BOX_W + GAP_X;
  const stepY = BOX_H + 20;
  const boxes: OrgBox[] = nodes.map((node, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    return {
      node,
      x: PADDING + col * stepX,
      y: PADDING + row * stepY,
      width: BOX_W,
      height: BOX_H,
      depth: 0,
      childCount: 0,
      folded: false,
    };
  });
  const width = boxes.reduce((max, box) => Math.max(max, box.x + box.width), 0) + PADDING;
  const height = boxes.reduce((max, box) => Math.max(max, box.y + box.height), 0) + PADDING;
  return { boxes, connectors: [], width, height };
}

/** Compute pan and zoom that centers the layout inside the viewport without zooming above 1x. */
export function fitTransform(
  canvasW: number,
  canvasH: number,
  viewportW: number,
  viewportH: number,
): CanvasTransform {
  if (canvasW <= 0 || canvasH <= 0 || viewportW <= 0 || viewportH <= 0) {
    return { x: 0, y: 0, scale: 1 };
  }
  const margin = 24;
  const availW = Math.max(1, viewportW - margin * 2);
  const availH = Math.max(1, viewportH - margin * 2);
  const scale = clampScale(Math.min(1, availW / canvasW, availH / canvasH));
  const x = Math.round((viewportW - canvasW * scale) / 2);
  const y = Math.round(Math.max(margin, (viewportH - canvasH * scale) / 2));
  return { x, y, scale };
}

export function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}
