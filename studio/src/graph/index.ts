// The shared graph module (FEAT-062, D55): one visual vocabulary for every drawing and
// list, the 2D canvas and the layout service. Views import from here only; this module never
// imports from a view.
export {
  domainTitle,
  EMPTY_LABELS,
  ENGINE_RELATIONS,
  NO_DOMAIN_LABEL,
  readModelLabels,
  termOf,
  toEdgeView,
  toNodeView,
  type ChangeTone,
  type EdgeView,
  type ElementState,
  type Layer,
  type ModelLabels,
  type NodeKind,
  type NodeView,
} from "./model.ts";
export {
  CHANGE_TONES,
  hoverText,
  isDashedEdge,
  isTarget,
  KIND_RULES,
  legendEntries,
  nodeAccessibleName,
  statusMark,
  type LegendEntry,
  type LegendGlyph,
  type Shape2d,
  type Shape3d,
} from "./rules.ts";
export { opaqueColor, readGraphTokens, TOKEN_NAMES, tokenVar, useThemeVersion, type GraphTokens, type TokenName } from "./tokens.ts";
export { neighborhood, useGraphSelection, type Emphasis, type GraphSelection } from "./interaction.ts";
export { CARD_SIZE, ChangeBadge, NodeCard, type CardSize, type NodeCardProps } from "./NodeCard.tsx";
export { EdgeCard, edgeAccessibleName, formatConfidence, type EdgeCardProps } from "./EdgeCard.tsx";
export { Legend, type LegendProps } from "./Legend.tsx";
export { edgeLabel, GraphCanvas, LAYING_OUT, LAYOUT_FAILED, lineText, parentsFirst, type GraphCanvasProps } from "./flow/GraphCanvas.tsx";
export type { FlatEdge, FlatNode, PlacedNode } from "./layout/elk-layout.ts";
export { fixedLayout, type FixedLayoutKind } from "./layout/fixed.ts";
export {
  createLayoutService,
  elkOptions,
  isElkLayout,
  layoutService,
  type ElkLayoutKind,
  type ElkRuntime,
  type LayoutDirection,
  type LayoutKind,
  type LayoutRequest,
  type LayoutResult,
  type LayoutService,
} from "./layout/service.ts";
