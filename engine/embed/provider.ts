// The local embedding provider (FEAT-019; 04 · Embedding, 05 · Providers): an Ollama-compatible
// runtime on 127.0.0.1 at `ports.embedding`. The runtime loads the model on the first request and
// unloads it after `embedding.idle_minutes` (Ollama's keep_alive), so caid starts nothing itself.
import { request } from "node:http";
import type { EmbeddingSettings } from "./settings.ts";
import { EngineError } from "../errors.ts";

export const EMBED_HOST = "127.0.0.1";
/** A first request can wait for the model to load. */
export const EMBED_TIMEOUT_MS = 120_000;
/**
 * After a failure, calls fail at once for this long instead of reaching for the runtime again, so a
 * stopped runtime does not slow every search (a refused connection takes seconds on Windows).
 */
export const EMBED_RETRY_MS = 30_000;

/** Embedding failed: the runtime is not running, lacks the model, or answered with the wrong shape. */
export class EmbeddingUnavailableError extends EngineError<"embedding-unavailable"> {
  constructor(message: string) {
    super("embedding-unavailable", message);
    this.name = "EmbeddingUnavailableError";
  }
}

export type EmbedPurpose = "document" | "query";

/** A search is waiting on a query embedding, so it gives up sooner than a first model load may take. */
export const EMBED_QUERY_TIMEOUT_MS = 15_000;

export interface Embedder {
  /** Where requests go, for messages: `http://127.0.0.1:<port>`. */
  readonly url: string;
  readonly dimensions: number;
  /**
   * One vector per text, in order. `purpose` picks the model's prefix: "document" (the default) for
   * what is stored, "query" for what a person searches. Throws EmbeddingUnavailableError.
   */
  embed(texts: string[], purpose?: EmbedPurpose): Promise<number[][]>;
}

function post(port: number, path: string, body: unknown, timeoutMs: number): Promise<{ status: number; text: string }> {
  const data = Buffer.from(JSON.stringify(body));
  return new Promise((ok, fail) => {
    const req = request(
      { host: EMBED_HOST, port, method: "POST", path, headers: { "content-type": "application/json", "content-length": data.length } },
      (res) => {
        const parts: Buffer[] = [];
        res.on("data", (c: Buffer) => parts.push(c));
        res.on("end", () => ok({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString("utf8") }));
        res.on("error", fail);
      },
    );
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`no answer within ${Math.round(timeoutMs / 1000)} seconds`)));
    req.on("error", fail);
    req.end(data);
  });
}

/** The embedder for `embedding.provider: local`, or undefined for `none`. */
export function localEmbedder(settings: EmbeddingSettings, options: { timeoutMs?: number; retryMs?: number; now?: () => number } = {}): Embedder | undefined {
  if (settings.provider === "none") return undefined;
  const url = `http://${EMBED_HOST}:${settings.port}`;
  const unavailable = (why: string) => new EmbeddingUnavailableError(`The embedding runtime at ${url} (model ${settings.model}): ${why}`);
  const now = options.now ?? Date.now;
  // One failure window per purpose: a query timeout must not cost a document call its model-load time.
  const down: Partial<Record<EmbedPurpose, { until: number; error: EmbeddingUnavailableError }>> = {};
  const call = async (texts: string[], purpose: EmbedPurpose): Promise<number[][]> => {
    let res;
    const prefix = purpose === "query" ? settings.queryPrefix : settings.documentPrefix;
    const timeout = options.timeoutMs ?? (purpose === "query" ? EMBED_QUERY_TIMEOUT_MS : EMBED_TIMEOUT_MS);
    try {
      res = await post(settings.port, "/api/embed", { model: settings.model, input: prefix ? texts.map((t) => prefix + t) : texts, keep_alive: `${settings.idleMinutes}m` }, timeout);
    } catch (e) {
      throw unavailable(`cannot be reached (${(e as Error).message}).`);
    }
    if (res.status !== 200) throw unavailable(`answered ${res.status}${res.text ? `: ${res.text.slice(0, 200)}` : ""}.`);
    let vectors: unknown;
    try {
      vectors = (JSON.parse(res.text) as { embeddings?: unknown }).embeddings;
    } catch {
      throw unavailable("answered with a body that is not JSON.");
    }
    if (!Array.isArray(vectors) || vectors.length !== texts.length) throw unavailable(`returned ${Array.isArray(vectors) ? vectors.length : "no"} vectors for ${texts.length} texts.`);
    for (const v of vectors) {
      if (!Array.isArray(v) || !v.every((x) => typeof x === "number" && Number.isFinite(x))) throw unavailable("returned a vector that is not a list of numbers.");
      if (v.length !== settings.dimensions) {
        throw unavailable(`returned vectors of ${v.length} values; embedding.dimensions is ${settings.dimensions}.`);
      }
    }
    return vectors as number[][];
  };
  return {
    url,
    dimensions: settings.dimensions,
    async embed(texts, purpose = "document") {
      if (texts.length === 0) return [];
      const failed = down[purpose];
      if (failed && now() < failed.until) throw failed.error;
      try {
        const vectors = await call(texts, purpose);
        delete down[purpose];
        return vectors;
      } catch (e) {
        if (e instanceof EmbeddingUnavailableError) down[purpose] = { until: now() + (options.retryMs ?? EMBED_RETRY_MS), error: e };
        throw e;
      }
    },
  };
}
