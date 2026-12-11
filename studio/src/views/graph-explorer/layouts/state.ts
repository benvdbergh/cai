/** Layout slice: layout and display settings (FEAT-054). This feature owns this file. */

/** 3D force; domain layers (one plane per shown domain); 2D, where a drag pans. */
export type LayoutMode = "force-3d" | "layers" | "flat";
export type ColorBy = "domain" | "state" | "confidence";
/** Automatic labels name the most connected nodes, or the emphasized ones once something is selected. */
export type LabelMode = "auto" | "all" | "off";

export interface LayoutState {
  mode: LayoutMode;
  colorBy: ColorBy;
  labels: LabelMode;
  /** Scales the distance between nodes. */
  spread: number;
}

export type LayoutAction =
  | { type: "layout/mode"; mode: LayoutMode }
  | { type: "layout/color-by"; colorBy: ColorBy }
  | { type: "layout/labels"; labels: LabelMode }
  | { type: "layout/spread"; spread: number };

export const SPREAD_MIN = 0.6;
export const SPREAD_MAX = 1.8;
export const SPREAD_STEP = 0.1;

export function initialLayout(): LayoutState {
  return { mode: "force-3d", colorBy: "domain", labels: "auto", spread: 1 };
}

export function clampSpread(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.min(SPREAD_MAX, Math.max(SPREAD_MIN, value));
  return Math.round(clamped * 10) / 10;
}

export function layoutReducer(state: LayoutState, action: LayoutAction | { type: string }): LayoutState {
  const a = action as LayoutAction;
  switch (a.type) {
    case "layout/mode":
      return state.mode === a.mode ? state : { ...state, mode: a.mode };
    case "layout/color-by":
      return state.colorBy === a.colorBy ? state : { ...state, colorBy: a.colorBy };
    case "layout/labels":
      return state.labels === a.labels ? state : { ...state, labels: a.labels };
    case "layout/spread": {
      const spread = clampSpread(a.spread);
      return state.spread === spread ? state : { ...state, spread };
    }
    default:
      return state;
  }
}
