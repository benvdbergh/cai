/**
 * What every explorer slot receives. The view renders one component per slot; each feature
 * fills its own slot file and leaves the view alone:
 *
 * - toolbar: `local/ScopeControls.tsx` (FEAT-055), `layouts/LayoutControls.tsx` (FEAT-054)
 * - floating left panel: `filters/FiltersPanel.tsx` (FEAT-052)
 * - right side panel: `panel/DetailPanel.tsx` (FEAT-053)
 * - legend and display: `layouts/Legend.tsx` (FEAT-054)
 * - header action: `save/SaveViewpoint.tsx` (FEAT-057)
 * - banner over the graph: `analysis/Banner.tsx` (FEAT-056)
 */
import type { AsOfRead } from "./filters/useAsOfGraph.ts";
import type { ImpactSource } from "./analysis/impact.ts";
import type { ExplorerGraph } from "./graph.ts";
import type { ExplorerDispatch, ExplorerState } from "./state.ts";

export interface ExplorerSlotProps {
  /** Everything loaded. */
  graph: ExplorerGraph;
  /** What the canvas draws: `visibleGraph(graph, state)`. */
  visible: ExplorerGraph;
  state: ExplorerState;
  dispatch: ExplorerDispatch;
  /** The live as-of re-read (FEAT-052), idle on sample data and for today. */
  asOfRead?: AsOfRead;
  /** Where impact comes from (FEAT-056). Without one, impact asks caid. */
  impact?: ImpactSource;
}
