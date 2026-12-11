import type { ReactElement } from "react";
import { Segmented } from "../../../ui/kit/index.tsx";
import type { ExplorerSlotProps } from "../slots.ts";
import { MAX_DEPTH, MIN_DEPTH } from "./state.ts";

export const SCOPE_LABEL = "Scope";
export const WHOLE_LABEL = "Whole graph";
export const LOCAL_LABEL = "Local";
export const DEPTH_LABEL = "Depth";
export const LOCAL_NEEDS_SELECTION = "Select a node to see its local view.";

/** Toolbar slot: whole graph or the local neighborhood of the selected node, and its depth (FEAT-055). */
export function ScopeControls(props: ExplorerSlotProps): ReactElement {
  const { scope, selection } = props.state;
  const { dispatch } = props;
  const local = scope.mode === "local";
  const canGoLocal = local || selection.selectedId !== null || scope.centerId !== null;
  return (
    <div className="graph-scope">
      <Segmented
        label={SCOPE_LABEL}
        value={scope.mode}
        options={[
          { id: "whole", label: WHOLE_LABEL },
          {
            id: "local",
            label: LOCAL_LABEL,
            disabled: !canGoLocal,
            title: canGoLocal ? undefined : LOCAL_NEEDS_SELECTION,
          },
        ]}
        onChange={(id) => dispatch({ type: id === "local" ? "scope/local" : "scope/whole" })}
      />
      {local ? (
        <label className="graph-scope-depth">
          {DEPTH_LABEL} {scope.depth}
          <input
            type="range"
            min={MIN_DEPTH}
            max={MAX_DEPTH}
            step={1}
            value={scope.depth}
            onChange={(event) => dispatch({ type: "scope/depth", depth: Number(event.currentTarget.value) })}
          />
        </label>
      ) : null}
    </div>
  );
}
