// Hybrid search with ranking and domain filter (FEAT-008).
export { computePriority, DEFAULT_RANKING, DEFAULT_FLAG_BELOW, fuse, type LayerRanking, type RankingSettings, RRF_K, searchSettingsFrom } from "./rank.ts";
export {
  type ChunkHit,
  DEFAULT_LIMIT,
  FIRST_CANDIDATES,
  MAX_LIMIT,
  type MatchedBy,
  parseSearchRequest,
  recomputePriorities,
  recordUses,
  startUsageRecorder,
  type UsageRecorder,
  USAGE_FLUSH_MS,
  search,
  SearchError,
  type SearchHit,
  type SearchOptions,
  type SearchRequest,
  type SearchResult,
} from "./search.ts";
