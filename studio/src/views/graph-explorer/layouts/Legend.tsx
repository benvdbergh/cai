import type { ReactElement } from "react";
import { SHAPE_LEGEND } from "../canvas/appearance.ts";
import type { ExplorerSlotProps } from "../slots.ts";

/** Legend and display slot. FEAT-045 shows the shape key; FEAT-054 adds colors and display settings. */
export function Legend(_props: ExplorerSlotProps): ReactElement {
  return (
    <p className="graph-legend cai-muted" aria-label="Legend">
      {SHAPE_LEGEND}
    </p>
  );
}
