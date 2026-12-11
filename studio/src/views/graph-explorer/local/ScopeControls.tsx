import type { ReactElement } from "react";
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
      <div className="cai-segmented" role="group" aria-label={SCOPE_LABEL}>
        <button
          type="button"
          className={local ? "cai-button" : "cai-button-primary"}
          aria-pressed={!local}
          onClick={() => dispatch({ type: "scope/whole" })}
        >
          {WHOLE_LABEL}
        </button>
        <button
          type="button"
          className={local ? "cai-button-primary" : "cai-button"}
          aria-pressed={local}
          disabled={!canGoLocal}
          title={canGoLocal ? undefined : LOCAL_NEEDS_SELECTION}
          onClick={() => dispatch({ type: "scope/local" })}
        >
          {LOCAL_LABEL}
        </button>
      </div>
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
