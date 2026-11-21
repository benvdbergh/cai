// The named query catalog (FEAT-004): prepare it for a loaded model, then run queries by name.
import type { ModelLoadResult } from "../model/load.ts";
import { prepareQueries as prepare, type QueryCatalog, type QueryTemplate } from "./catalog.ts";
import { SEED_TEMPLATES } from "./templates.ts";

export { checkTemplate, type Expansion, MAX_BRANCHES, type ParamKind, type ParamSpec, QueryError, type QueryErrorCode, type QueryCatalog, type QueryTemplate, type Row } from "./catalog.ts";
export { SEED_TEMPLATES } from "./templates.ts";

/** Prepare the catalog for `model`, with the seed templates unless others are given. */
export function prepareQueries(model: ModelLoadResult, templates: QueryTemplate[] = SEED_TEMPLATES): QueryCatalog {
  return prepare(model, templates);
}
