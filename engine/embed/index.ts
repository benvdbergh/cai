// The embedding provider (FEAT-019).
export { EMBED_HOST, EMBED_RETRY_MS, EMBED_TIMEOUT_MS, type EmbedPurpose, type Embedder, EmbeddingUnavailableError, localEmbedder } from "./provider.ts";
export {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_EMBEDDING_PORT,
  DEFAULT_IDLE_MINUTES,
  EmbeddingConfigError,
  type EmbeddingProviderName,
  type EmbeddingSettings,
  PROVIDERS,
  readEmbeddingSettings,
} from "./settings.ts";
