import { useMemo, type ReactElement } from "react";
import { Legend as ShapeLegend } from "../../../graph/index.ts";
import { ChoiceChips } from "../../../ui/kit/index.tsx";
import type { ExplorerSlotProps } from "../slots.ts";
import { COLOR_OPTIONS, coloring, LABEL_OPTIONS, tokenCss } from "./display.ts";
import { SPREAD_MAX, SPREAD_MIN, SPREAD_STEP, type ColorBy, type LabelMode } from "./state.ts";
import "./layouts.css";

export const COLOR_GROUP_LABEL = "Color by";
export const LABEL_GROUP_LABEL = "Labels";
export const SPREAD_LABEL = "Spread";
export const DISPLAY_LABEL = "Display";

/**
 * Legend and display slot (FEAT-054): the color key for the current color choice, the shared shape
 * key for what the graph shows (FEAT-062, AC-062.20), and the display settings. The color key comes
 * from the same `coloring` the canvas draws with (AC-054.5).
 */
export function Legend(props: ExplorerSlotProps): ReactElement {
  const { graph, visible, state, dispatch } = props;
  const layout = state.layout;
  const legend = useMemo(() => coloring(graph, visible, layout.colorBy).legend, [graph, visible, layout.colorBy]);
  const colorLabel = COLOR_OPTIONS.find((option) => option.id === layout.colorBy)?.label ?? layout.colorBy;

  return (
    <div className="graph-legend" aria-label="Legend" role="group">
      <ul className="graph-legend-colors" aria-label={`Colors: ${colorLabel}`}>
        {legend.map((entry) => (
          <li key={entry.key} data-legend={entry.key}>
            <span className="graph-legend-swatch" aria-hidden="true" style={{ background: tokenCss(entry.color) }} />
            {entry.label}
          </li>
        ))}
      </ul>
      <ShapeLegend nodes={visible.nodes} edges={visible.edges} />
      <details className="graph-display">
        <summary>{DISPLAY_LABEL}</summary>
        <div className="graph-display-body">
          <ChoiceChips
            label={COLOR_GROUP_LABEL}
            value={layout.colorBy}
            options={COLOR_OPTIONS}
            onChange={(id) => dispatch({ type: "layout/color-by", colorBy: id as ColorBy })}
          />
          <ChoiceChips
            label={LABEL_GROUP_LABEL}
            value={layout.labels}
            options={LABEL_OPTIONS}
            onChange={(id) => dispatch({ type: "layout/labels", labels: id as LabelMode })}
          />
          <label className="graph-display-spread">
            {SPREAD_LABEL} {layout.spread.toFixed(1)}
            <input
              type="range"
              min={SPREAD_MIN}
              max={SPREAD_MAX}
              step={SPREAD_STEP}
              value={layout.spread}
              onChange={(event) => dispatch({ type: "layout/spread", spread: Number(event.target.value) })}
            />
          </label>
        </div>
      </details>
    </div>
  );
}
