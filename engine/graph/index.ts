// Graph write rules (FEAT-010, FEAT-011, FEAT-060): edges with confidence and reconciliation, proposals, and realization.
export { acceptEdge, checkPrimary, convertLegacyQueue, editEdgeProposal, proposeEdgeChange, type EdgeChangeValues, type EdgeProposalEdit, ProposalEditRefused, type CatalogFinding, checkCoreEdge, closeEdge, EdgeError, type EdgeOutcome, type EdgeProposal, type EdgeResult, proposeEdge, rejectEdge, supersedeEdge, wouldSupersede } from "./edges.ts";
export { mintId, union } from "./ids.ts";
export {
  type ClassifierSettings,
  type ConfidenceMinimums,
  DEFAULT_CLASSIFIER,
  DEFAULT_GRAPH_SETTINGS,
  DEFAULT_MINIMUMS,
  GraphConfigError,
  type GraphSettings,
  meetsMinimum,
  MOVED_SETTINGS,
  type MovedSetting,
  movedSettings,
  readClassifierSettings,
  readGraphSettings,
  readMinimums,
} from "./settings.ts";
export { realize, type RealizeResult } from "./state.ts";
export { createEntity, type CreateEntityRequest, createSource, type CreateSourceRequest, type CreateSourceResult, findSourceByLocator, retireNode, type RetireResult, type RetireStatus } from "./lifecycle.ts";
export { acceptNode, editNodeProposal, type NodeProposalValues, proposeNodeChange, rejectNode } from "./proposals.ts";
export { type ConfidenceMigrationOptions, type ConfidenceMigrationReport, migrateConfidence } from "./migrate-confidence.ts";
