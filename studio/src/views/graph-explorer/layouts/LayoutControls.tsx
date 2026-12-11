import type { ReactElement } from "react";
import { Segmented } from "../../../ui/kit/index.tsx";
import type { ExplorerSlotProps } from "../slots.ts";
import { LAYOUT_OPTIONS } from "./display.ts";
import type { LayoutMode } from "./state.ts";

export const LAYOUT_GROUP_LABEL = "Layout";

/** Toolbar slot: the layout choice (FEAT-054). Changing it leaves selection and filters alone (AC-054.4). */
export function LayoutControls(props: ExplorerSlotProps): ReactElement {
  return (
    <Segmented
      label={LAYOUT_GROUP_LABEL}
      value={props.state.layout.mode}
      options={LAYOUT_OPTIONS}
      onChange={(id) => props.dispatch({ type: "layout/mode", mode: id as LayoutMode })}
    />
  );
}
