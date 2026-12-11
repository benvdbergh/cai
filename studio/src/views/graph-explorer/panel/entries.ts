/**
 * Entry points other features add to the detail panel's action row: the local view (FEAT-055),
 * and path and impact (FEAT-056). Each feature keeps its entry in its own folder and adds one line
 * to `PANEL_ENTRIES`. The panel shows only the entries listed here, so none shows before its
 * feature lands.
 */
import { IMPACT_ENTRY, PATH_ENTRY } from "../analysis/entries.ts";
import type { ExplorerNode } from "../graph.ts";
import { LOCAL_VIEW_ENTRY } from "../local/entry.ts";
import type { ExplorerSlotProps } from "../slots.ts";

export interface PanelEntry {
  /** Stable key, such as "local", "path" or "impact". */
  id: string;
  label: string;
  /** Pressed state for a toggle, such as the local view being on. */
  pressed?: (props: ExplorerSlotProps, node: ExplorerNode) => boolean;
  /** False hides the entry for this node. */
  available?: (props: ExplorerSlotProps, node: ExplorerNode) => boolean;
  run: (props: ExplorerSlotProps, node: ExplorerNode) => void;
}

export const PANEL_ENTRIES: readonly PanelEntry[] = [
  LOCAL_VIEW_ENTRY,
  PATH_ENTRY,
  IMPACT_ENTRY,
];
