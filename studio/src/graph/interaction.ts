/**
 * The interaction rules every drawing shares (FEAT-062): hover names a node; a click selects it,
 * its direct neighbors stand out and the rest is dimmed (AC-045.16); a click on the background or
 * Escape clears the selection.
 */
import { useCallback, useMemo, useState } from "react";

export interface Emphasis {
  nodes: ReadonlySet<string>;
  edges: ReadonlySet<string>;
}

/** The node and every node one edge away, with the edges between them. */
export function neighborhood(edges: readonly { id: string; from: string; to: string }[], id: string): { nodes: Set<string>; edges: Set<string> } {
  const nodes = new Set([id]);
  const touching = new Set<string>();
  for (const edge of edges) {
    if (edge.from !== id && edge.to !== id) continue;
    nodes.add(edge.from);
    nodes.add(edge.to);
    touching.add(edge.id);
  }
  return { nodes, edges: touching };
}

export interface GraphSelection {
  selectedId: string | null;
  hoverId: string | null;
  /** Null when nothing stands out, so nothing is dimmed. */
  emphasis: Emphasis | null;
  select(id: string | null): void;
  hover(id: string | null): void;
}

/**
 * Selection and hover for one drawing. With `selectedId` and `onSelect` the host owns the
 * selection; otherwise the hook keeps it. A `highlight` from the host, such as the node an edge
 * row in the detail panel points at (AC-063.19), wins over the selection's neighborhood.
 */
export function useGraphSelection(
  edges: readonly { id: string; from: string; to: string }[],
  options: { selectedId?: string | null; onSelect?: (id: string | null) => void; highlight?: Emphasis | null } = {},
): GraphSelection {
  const [own, setOwn] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const controlled = options.selectedId !== undefined;
  const selectedId = controlled ? (options.selectedId ?? null) : own;
  const { onSelect, highlight } = options;
  const select = useCallback(
    (id: string | null) => {
      if (!controlled) setOwn(id);
      onSelect?.(id);
    },
    [controlled, onSelect],
  );
  const emphasis = useMemo(() => {
    if (highlight) return highlight;
    return selectedId ? neighborhood(edges, selectedId) : null;
  }, [edges, selectedId, highlight]);
  return { selectedId, hoverId, emphasis, select, hover: setHoverId };
}
