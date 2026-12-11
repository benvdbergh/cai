// The named query catalog (FEAT-004): prepare it for a loaded model, then run queries by name.
import type { ModelLoadResult } from "../model/load.ts";
import { prepareQueries as prepare, type QueryCatalog, type QueryTemplate } from "./catalog.ts";
import { IMPACT_TEMPLATES } from "./impact.ts";
import { SEED_TEMPLATES } from "./templates.ts";

export { checkTemplate, type Expansion, MAX_BRANCHES, type ParamKind, type ParamSpec, QueryError, type QueryErrorCode, type QueryCatalog, type QueryTemplate, type Row } from "./catalog.ts";
export { SEED_TEMPLATES } from "./templates.ts";
export {
  IMPACT_TEMPLATES,
  IMPACT_TRAVEL,
  impact,
  impactRows,
  type ImpactNode,
  type ImpactRequest,
  type ImpactResult,
  MAX_IMPACT_DEPTH,
  OPTIONAL_TRAVEL,
  parseImpactRequest,
  READS_AS,
  relationVocabulary,
  type Travel,
  type VocabularyEntry,
} from "./impact.ts";

/** The templates caid prepares: the seed templates (FEAT-004) and the impact hops (FEAT-011). */
export const DEFAULT_TEMPLATES: QueryTemplate[] = [...SEED_TEMPLATES, ...IMPACT_TEMPLATES];

/** Prepare the catalog for `model`, with the default templates unless others are given. */
export function prepareQueries(model: ModelLoadResult, templates: QueryTemplate[] = DEFAULT_TEMPLATES): QueryCatalog {
  return prepare(model, templates);
}
export { gap, GapError, type GapKind, type GapRequest, type GapRow, parseGapRequest } from "./gap.ts";
export {
  EXPLORER_EDGE_BOUND,
  EXPLORER_NODE_BOUND,
  EXPLORER_QUERY,
  ExplorerError,
  explorerGraph,
  type ExplorerEdgeRow,
  type ExplorerNodeRow,
  type ExplorerRequest,
  type ExplorerResult,
  type ExplorerRow,
  parseExplorerRequest,
} from "./explorer.ts";
