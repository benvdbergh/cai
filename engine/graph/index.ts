// Graph write rules (FEAT-010, FEAT-011): edges with confidence and reconciliation, and realization.
export { ACCEPTED_CONFIDENCE, acceptEdge, type CatalogFinding, checkCoreEdge, closeEdge, EdgeError, type EdgeOutcome, type EdgeProposal, type EdgeResult, proposeEdge, rejectEdge, supersedeEdge, wouldSupersede } from "./edges.ts";
export { mintId, union } from "./ids.ts";
export { DEFAULT_GRAPH_SETTINGS, GraphConfigError, type GraphSettings, readGraphSettings } from "./settings.ts";
export { realize, type RealizeResult } from "./state.ts";
export { createEntity, type CreateEntityRequest, retireNode, type RetireResult, type RetireStatus } from "./lifecycle.ts";
