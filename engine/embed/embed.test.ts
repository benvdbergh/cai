// FEAT-019: the embedding provider settings and the local runtime client.
import { createServer } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_DIMENSIONS } from "../store/schema.ts";
import { startFakeRuntime, type FakeRuntime } from "./fake-runtime.ts";
import { DEFAULT_EMBEDDING_MODEL, DEFAULT_EMBEDDING_PORT, EmbeddingConfigError, EmbeddingUnavailableError, localEmbedder, readEmbeddingSettings } from "./index.ts";

const runtimes: FakeRuntime[] = [];
afterEach(async () => {
  for (const r of runtimes.splice(0)) await r.close();
});

const closedPort = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => ok(port));
    });
  });

describe("embedding settings", () => {
  it("AC-019.1: defaults to the local provider on port 11434 with 768 dimensions", () => {
    expect(readEmbeddingSettings({})).toEqual({ provider: "local", port: 11434, model: DEFAULT_EMBEDDING_MODEL, idleMinutes: 10, dimensions: DEFAULT_DIMENSIONS, queryPrefix: "search_query: ", documentPrefix: "search_document: " });
    expect(DEFAULT_EMBEDDING_PORT).toBe(11434);
  });

  it("AC-019.1: reads ports.embedding and the embedding keys from workspace.yaml", () => {
    const s = readEmbeddingSettings({ ports: { embedding: 12000 }, embedding: { provider: "none", model: "mxbai-embed-large", idle_minutes: 3, dimensions: 1024 } });
    expect(s).toEqual({ provider: "none", port: 12000, model: "mxbai-embed-large", idleMinutes: 3, dimensions: 1024, queryPrefix: "", documentPrefix: "" });
  });

  it("AC-019.2: refuses a hosted provider, a bad port and a bad model name", () => {
    expect(() => readEmbeddingSettings({ embedding: { provider: "openai" } })).toThrow(/embedding.provider must be "local" or "none".*D40/);
    expect(() => readEmbeddingSettings({ ports: { embedding: "eleven" } })).toThrow(EmbeddingConfigError);
    expect(() => readEmbeddingSettings({ ports: { embedding: 70000 } })).toThrow(/ports.embedding must be a whole number from 1 to 65535/);
    expect(() => readEmbeddingSettings({ embedding: { model: "" } })).toThrow(/embedding.model/);
    expect(() => readEmbeddingSettings({ embedding: { dimensions: 0 } })).toThrow(/embedding.dimensions/);
  });
});

describe("the local embedder", () => {
  it("AC-019.3: sends the texts, the model and the idle time to /api/embed on ports.embedding", async () => {
    const rt = await startFakeRuntime({ dimensions: 4 });
    runtimes.push(rt);
    const e = localEmbedder(readEmbeddingSettings({ ports: { embedding: rt.port }, embedding: { dimensions: 4, idle_minutes: 7 } }))!;
    expect(e.url).toBe(`http://127.0.0.1:${rt.port}`);
    const vectors = await e.embed(["ferry timetable", "berth plan"]);
    expect(vectors).toHaveLength(2);
    expect(vectors.every((v) => v.length === 4)).toBe(true);
    // The default model, nomic-embed-text, is trained with a prefix for stored text.
    expect(rt.requests).toEqual([{ model: DEFAULT_EMBEDDING_MODEL, input: ["search_document: ferry timetable", "search_document: berth plan"], keep_alive: "7m" }]);
    expect(await e.embed([])).toEqual([]);
    expect(rt.requests).toHaveLength(1);
  });

  it("AC-019.3: puts the query prefix on search text, takes workspace overrides, and none for an unlisted model", async () => {
    const rt = await startFakeRuntime({ dimensions: 4 });
    runtimes.push(rt);
    const e = localEmbedder(readEmbeddingSettings({ ports: { embedding: rt.port }, embedding: { dimensions: 4 } }))!;
    await e.embed(["where is the ramp"], "query");
    expect(rt.requests[0]!.input).toEqual(["search_query: where is the ramp"]);

    const own = readEmbeddingSettings({ embedding: { model: "mxbai-embed-large", query_prefix: "Represent this sentence for searching relevant passages: " } });
    expect(own.queryPrefix).toBe("Represent this sentence for searching relevant passages: ");
    expect(own.documentPrefix).toBe("");
    expect(() => readEmbeddingSettings({ embedding: { document_prefix: 3 } })).toThrow(/embedding.document_prefix/);
  });

  it("AC-019.4: reports an unreachable runtime, a missing model and the wrong vector size as unavailable", async () => {
    const port = await closedPort();
    const off = localEmbedder(readEmbeddingSettings({ ports: { embedding: port } }))!;
    await expect(off.embed(["x"])).rejects.toThrow(EmbeddingUnavailableError);
    await expect(off.embed(["x"])).rejects.toThrow(new RegExp(`127.0.0.1:${port}.*cannot be reached`));

    const rt = await startFakeRuntime({ dimensions: 4, model: "other-model" });
    runtimes.push(rt);
    const missing = localEmbedder(readEmbeddingSettings({ ports: { embedding: rt.port }, embedding: { dimensions: 4 } }))!;
    await expect(missing.embed(["x"])).rejects.toThrow(/answered 404.*not found/);

    const wrong = localEmbedder(readEmbeddingSettings({ ports: { embedding: rt.port }, embedding: { model: "other-model", dimensions: 8 } }))!;
    await expect(wrong.embed(["x"])).rejects.toThrow(/vectors of 4 values; embedding.dimensions is 8/);
  });

  it("AC-019.1: makes no embedder for embedding.provider: none", () => {
    expect(localEmbedder(readEmbeddingSettings({ embedding: { provider: "none" } }))).toBeUndefined();
  });
});

describe("the local embedder after a failure", () => {
  it("AC-019.4: fails at once for the retry period, then reaches for the runtime again", async () => {
    let t = 0;
    const rt = await startFakeRuntime({ dimensions: 4, model: "only-this" });
    runtimes.push(rt);
    const e = localEmbedder(readEmbeddingSettings({ ports: { embedding: rt.port }, embedding: { dimensions: 4 } }), { retryMs: 1000, now: () => t })!;
    await expect(e.embed(["x"])).rejects.toThrow(/answered 404/);
    await expect(e.embed(["x"])).rejects.toThrow(/answered 404/);
    expect(rt.requests).toHaveLength(1);
    t = 1000;
    await expect(e.embed(["x"])).rejects.toThrow(/answered 404/);
    expect(rt.requests).toHaveLength(2);
  });

  it("AC-019.4: a failed query call does not stop a document call; each purpose has its own window", async () => {
    const rt = await startFakeRuntime({ dimensions: 4, model: "only-this" });
    runtimes.push(rt);
    const e = localEmbedder(readEmbeddingSettings({ ports: { embedding: rt.port }, embedding: { dimensions: 4 } }), { retryMs: 1000, now: () => 0 })!;
    await expect(e.embed(["x"], "query")).rejects.toThrow(/answered 404/);
    await expect(e.embed(["x"], "query")).rejects.toThrow(/answered 404/);
    expect(rt.requests).toHaveLength(1);
    await expect(e.embed(["x"], "document")).rejects.toThrow(/answered 404/);
    expect(rt.requests).toHaveLength(2);
    expect(rt.requests[1]!.input).toEqual(["search_document: x"]);
  });
});
