import type { PanelEntry } from "../panel/entries.ts";

/** "Local view" in the detail panel (FEAT-055): shows the node's neighborhood, or the whole graph again. */
export const LOCAL_VIEW_ENTRY: PanelEntry = {
  id: "local",
  label: "Local view",
  pressed: ({ state }, node) => state.scope.mode === "local" && state.scope.centerId === node.id,
  run: (props, node) => {
    const on = props.state.scope.mode === "local" && props.state.scope.centerId === node.id;
    props.dispatch(on ? { type: "scope/whole" } : { type: "scope/local", id: node.id });
  },
};
