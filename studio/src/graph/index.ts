// The shared graph module (FEAT-062, FEAT-063, D55): one visual vocabulary for every drawing and
// list, the 2D canvas, the layout service and the detail panel. Views import from here only; this
// module never imports from a view.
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
export {
  directionLabel,
  fromNodeRead,
  groupEdges,
  loadNodeDetail,
  nodeReadPath,
  noteToOpen,
  type DetailEdge,
  type DetailNote,
  type DetailSource,
  type Direction,
  type EdgeGroup,
  type NodeDetail,
  type NodeDetailLoad,
} from "./detail/data.ts";
export {
  BACK_LABEL,
  CLOSE_LABEL,
  copiedReport,
  copyFailedReport,
  COPY_ID_LABEL,
  DetailPanel,
  EDGE_PANEL_LABEL,
  edgeReading,
  ENGINE_RELATION,
  EVIDENCE_NOT_AVAILABLE,
  LOAD_FAILED,
  LOADING_LABEL,
  NO_EDGES,
  NO_ID_YET,
  NO_EVIDENCE,
  NO_NOTE,
  NO_SOURCE,
  NOT_IN_GRAPH,
  NOTE_ONLY_IN_VS_CODE,
  OPEN_IN_EXPLORER_LABEL,
  OPEN_NOTE_LABEL,
  PANEL_LABEL,
  PICK_NOTE,
  PROPOSED_PANEL_LABEL,
  UNMAPPED,
  type DetailAction,
  type DetailPanelProps,
  type DetailState,
} from "./detail/DetailPanel.tsx";
export { EXPLORER_ONLY_IN_VS_CODE, NodeDetailPanel, type NodeDetailPanelProps } from "./detail/NodeDetailPanel.tsx";
export {
  ChangeSnippet,
  NeighborhoodSnippet,
  NodeSnippet,
  OPEN_SNIPPET_IN_EXPLORER,
  SNIPPET_HEADING,
  SNIPPET_LOAD_FAILED,
  SNIPPET_LOADING,
  SNIPPET_NO_EDGES,
  SNIPPET_NOT_IN_GRAPH,
  type ChangeSnippetProps,
  type NeighborhoodSnippetProps,
  type NodeSnippetProps,
} from "./snippet/NeighborhoodSnippet.tsx";
export {
  buildNeighborhood,
  buildSnippet,
  GROUP_SIZE,
  snippetLayout,
  snippetSummary,
  withChange,
  type Neighborhood,
  type Snippet,
  type SnippetGroup,
  type SnippetOptions,
} from "./snippet/data.ts";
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
export { KEY_MOVE_STEP } from "./flow/GraphCanvas.tsx";
export { CHANGE_EDGES_LABEL, CHANGE_GRAPH_LABEL, CHOSEN_BADGE, ChangeGraph, type ChangeGraphProps } from "./change/ChangeGraph.tsx";
export { changeLayout, describeChange, type ChangeEdge, type ChangeNode, type ChangeSet, type ProposedValue } from "./change/model.ts";
