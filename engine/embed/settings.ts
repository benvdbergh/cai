// Embedding provider settings (FEAT-019; 05 · Providers, 06 · Settings).
// v1 is local only (D40): `embedding.provider` is `local`, or `none` to switch embedding off.
import { DEFAULT_DIMENSIONS } from "../store/schema.ts";
import { ConfigError } from "../errors.ts";

export const DEFAULT_EMBEDDING_PORT = 11434;
export const DEFAULT_EMBEDDING_MODEL = "nomic-embed-text";
export const DEFAULT_IDLE_MINUTES = 10;
export const PROVIDERS = ["local", "none"] as const;
export type EmbeddingProviderName = (typeof PROVIDERS)[number];

export interface EmbeddingSettings {
  provider: EmbeddingProviderName;
  /** `ports.embedding`: the Ollama-compatible runtime listens on 127.0.0.1 at this port. */
  port: number;
  /** `embedding.model`: the model the runtime embeds with. */
  model: string;
  /** `embedding.idle_minutes`: the runtime unloads the model after this many idle minutes. */
  idleMinutes: number;
  /** `embedding.dimensions`: the size of every vector; fixed when the graph database is created. */
  dimensions: number;
  /** `embedding.query_prefix`: put in front of search text. Retrieval models such as nomic-embed-text need it to match documents. */
  queryPrefix: string;
  /** `embedding.document_prefix`: put in front of every note, entity and passage text. */
  documentPrefix: string;
}

/** Prefixes that retrieval models are trained with; a model not listed here takes none unless the workspace sets them. */
const MODEL_PREFIXES: { match: RegExp; query: string; document: string }[] = [
  { match: /^nomic-embed-text/, query: "search_query: ", document: "search_document: " },
];

export class EmbeddingConfigError extends ConfigError {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingConfigError";
  }
}

const obj = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const whole = (v: unknown, key: string, min: number, max: number, fallback: number): number => {
  const n = v ?? fallback;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) {
    throw new EmbeddingConfigError(`workspace.yaml: ${key} must be a whole number from ${min} to ${max}, not ${JSON.stringify(n)}.`);
  }
  return n;
};

/** Read and check the embedding settings from a parsed `workspace.yaml`. */
export function readEmbeddingSettings(workspace: unknown): EmbeddingSettings {
  const cfg = obj(workspace);
  const embedding = obj(cfg.embedding);
  const ports = obj(cfg.ports);
  const provider = embedding.provider ?? "local";
  if (typeof provider !== "string" || !(PROVIDERS as readonly string[]).includes(provider)) {
    throw new EmbeddingConfigError(
      `workspace.yaml: embedding.provider must be "local" or "none", not ${JSON.stringify(provider)}; v1 runs embeddings on this workstation only (D40).`,
    );
  }
  const model = embedding.model ?? DEFAULT_EMBEDDING_MODEL;
  if (typeof model !== "string" || model.trim() === "") {
    throw new EmbeddingConfigError(`workspace.yaml: embedding.model must be a model name, not ${JSON.stringify(model)}.`);
  }
  const prefix = (key: "query_prefix" | "document_prefix", fallback: string): string => {
    const v = embedding[key] ?? fallback;
    if (typeof v !== "string") throw new EmbeddingConfigError(`workspace.yaml: embedding.${key} must be text, not ${JSON.stringify(v)}.`);
    return v;
  };
  const known = MODEL_PREFIXES.find((m) => m.match.test(model));
  return {
    provider: provider as EmbeddingProviderName,
    queryPrefix: prefix("query_prefix", known?.query ?? ""),
    documentPrefix: prefix("document_prefix", known?.document ?? ""),
    port: whole(ports.embedding, "ports.embedding", 1, 65535, DEFAULT_EMBEDDING_PORT),
    model,
    idleMinutes: whole(embedding.idle_minutes, "embedding.idle_minutes", 0, 24 * 60, DEFAULT_IDLE_MINUTES),
    dimensions: whole(embedding.dimensions, "embedding.dimensions", 1, 8192, DEFAULT_DIMENSIONS),
  };
}
