/** The detail panel's entry points for path and impact (FEAT-056). */
import type { PanelEntry } from "../panel/entries.ts";
import { requestImpact } from "./impact.ts";
import { IMPACT_KIND, PATH_KIND } from "./state.ts";

export const PATH_ENTRY_LABEL = "Path to…";
export const IMPACT_ENTRY_LABEL = "Impact";

/** Pick a second node; pressed while picking or while this node's path shows. Pressing it again clears. */
export const PATH_ENTRY: PanelEntry = {
  id: "path",
  label: PATH_ENTRY_LABEL,
  pressed: ({ state }, node) =>
    state.analysis.picking === node.id || (state.highlight?.kind === PATH_KIND && state.highlight.anchor === node.id),
  run: (props, node) => {
    if (PATH_ENTRY.pressed?.(props, node)) props.dispatch({ type: "highlight/clear" });
    else props.dispatch({ type: "analysis/pick", from: node.id });
  },
};

/** Impact is caid's query over core elements, so it shows for entities only. Pressing it again clears. */
export const IMPACT_ENTRY: PanelEntry = {
  id: "impact",
  label: IMPACT_ENTRY_LABEL,
  available: (_props, node) => node.kind === "entity",
  pressed: ({ state }, node) =>
    state.analysis.pending?.from === node.id || (state.highlight?.kind === IMPACT_KIND && state.highlight.anchor === node.id),
  run: (props, node) => {
    if (IMPACT_ENTRY.pressed?.(props, node)) props.dispatch({ type: "highlight/clear" });
    else void requestImpact(props, node);
  },
};
