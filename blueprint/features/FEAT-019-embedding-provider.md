---
id: FEAT-019
title: Local embedding provider
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05, 06]
source: Phase 1 assumption A4 for `ports.embedding` (07 · Assumptions to verify), and the "embedding provider" that FEAT-008 and FEAT-013 wait for
---

# FEAT-019 · Local embedding provider

## Problem & outcome

Search (FEAT-008), ingestion (FEAT-013) and `remember` (FEAT-012) all accept an embedding function, but nothing supplies one, so caid search is full-text only and no node or chunk has a vector. Assumption A4 says port 11434 is a default that `workspace.yaml` can change, yet nothing reads `ports.embedding`, so the assumption could not be checked. No roadmap task owned "the embedding provider" that the earlier specs point to.

Outcome: caid embeds through the local Ollama-compatible runtime on `127.0.0.1:ports.embedding` (04 · Embedding, 05 · Providers): notes, entities and chunks get vectors as they are ingested, queries get one when searched, and `remember` gets its similarity check. When the runtime is not running, caid still starts and works on full text, and says so.

## Scope

**In:**

- Settings read from `workspace.yaml` and checked when caid starts and by `cai check`: `embedding.provider` (`local`, or `none` to turn embedding off), `ports.embedding` (default 11434), `embedding.model` (default `nomic-embed-text`), `embedding.idle_minutes` (default 10), `embedding.dimensions` (default 768), and the prefixes `embedding.query_prefix` and `embedding.document_prefix`.
- A client for the runtime's `POST /api/embed` on `127.0.0.1` at `ports.embedding`, sending the model, the texts and `keep_alive` set from `embedding.idle_minutes`.
- caid creates the graph database with `embedding.dimensions` and wires the client into ingestion, search and `remember`.
- Behaviour when the runtime is unreachable, lacks the model, or returns vectors of the wrong size.

**Out:**

- A hosted provider (D40: v1 is local only). `embedding.provider` refuses any value but `local` and `none`.
- Starting or installing the runtime itself. caid calls a runtime that is already running; the runtime loads the model on the first request and unloads it after `keep_alive`, which is how "starts on demand, stops after 10 minutes idle" (04 · Embedding) is met. Installing it belongs to `cai setup` (06 · Install and upgrade).
- Re-embedding nodes and chunks that were ingested while the runtime was down, other than by a full ingestion.
- A hybrid score in the benchmark. The runner keeps embedding off, so its record stays comparable with the full-text score of FEAT-014.

## Behaviour

1. `readEmbeddingSettings` reads the five keys. An unknown provider, a port outside 1 to 65535, an empty model name, or an idle time or size that is not a whole number in range is refused with a message naming the key. caid refuses to start on it (step `workspace`).
2. With `embedding.provider: local`, caid makes a client for `http://127.0.0.1:<ports.embedding>`. It does not call the runtime at start.
3. A call sends `{"model", "input": [texts], "keep_alive": "<idle_minutes>m"}` to `/api/embed` and expects `{"embeddings": [[...], ...]}`, one vector per text, each with `embedding.dimensions` finite numbers. A refused connection, a timeout (120 seconds, for a first model load), a status other than 200, or a body of the wrong shape or size is an *unavailable* error naming the runtime's address and model.
   The texts are sent with a prefix: stored text (notes, entities, passages, `remember` titles) with `embedding.document_prefix`, search text with `embedding.query_prefix`. For `nomic-embed-text` these default to `search_document: ` and `search_query: `, which the model is trained with and retrieves poorly without; a model not known to the engine takes no prefix unless the workspace sets both keys. Search waits at most 15 seconds for its query vector (the 120 seconds are for a first model load while ingesting), then runs on full text.
4. After an unavailable error, calls fail at once for 30 seconds before the client tries the runtime again, so a stopped runtime does not slow every search. Query calls and document calls have separate failure windows. A query timeout does not stop a document call. A document call always gets the 120-second limit.
5. **Ingestion.** Entities and notes embed from title and summary, chunks from their heading path and section, chunks in batches of at most 16 (04 · Embedding). On the first unavailable error the run carries on without vectors, sets `embedded: false` and adds one warning finding, rule `embedding.unavailable`, with the reason. A later `full` ingestion fills the vectors.
6. **Search.** The query is embedded and its vector search fused with full text (FEAT-008). If embedding fails, the search runs on full text alone.
7. **`remember`.** The similarity check that proposes a merge uses the query vector; if embedding fails, only exact title and alias matches resolve (FEAT-012).
   **Promote.** The new core node is embedded like an ingested entity. A failure does not block promotion.
8. With `embedding.provider: none`, nothing calls the runtime and `embedded` is false, with no finding.
9. caid opens the store with `embedding.dimensions`; a database built with another size is refused as FEAT-003 describes.

## Acceptance criteria

- AC-019.1: Given a `workspace.yaml` without embedding keys, when it is read, then the provider is `local`, the port 11434, the model `nomic-embed-text`, the idle time 10 and the size 768; given the keys, then their values are used, and `none` gives no client.
- AC-019.2: Given `embedding.provider` other than `local` or `none`, or a bad `ports.embedding`, `embedding.model` or `embedding.dimensions`, when caid starts, then it refuses at step `workspace` and names the key.
- AC-019.3: Given a runtime on `ports.embedding`, when texts are embedded, then one request goes to `/api/embed` at that port with the model, the texts (with the document prefix, or the query prefix for search text) and the idle time as `keep_alive`, and one vector per text comes back.
- AC-019.4: Given a port where nothing listens, a runtime without the model, or vectors of another size than `embedding.dimensions`, when texts are embedded, then the call fails as unavailable and says why; for the next 30 seconds calls fail without reaching the runtime.
- AC-019.5 (A4): Given a workspace with `ports.embedding` set to another port and a runtime listening there, when caid ingests the vault, then the runtime receives the requests, in batches of at most 16 texts, and the report says `embedded: true`.
- AC-019.6: Given a running runtime, when a note is ingested and a word of it is searched, then its passage is found by vector as well as by text.
- AC-019.7: Given no runtime, when caid starts and ingests, then the notes are indexed, the report says `embedded: false` with one `embedding.unavailable` warning, search answers from full text, and `remember` creates its node.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **`embedding.model`, default `nomic-embed-text`.** 06 names no model setting, but an Ollama-compatible runtime needs a model name. `nomic-embed-text` gives 768-value vectors, matching the `embedding.dimensions` default, and runs on a laptop. The row is added to 06 · Settings.
- **`embedding.provider: none`.** 05 lists `local` as the only v1 value. `none` turns embedding off for a workspace (tests, a machine without the runtime) without a warning on every ingestion. Hosted values stay refused under D40.
- **A run without the runtime is a warning, not a failure.** Embeddings are derived (04 · Persistence), and the hooks must not block on a stopped runtime. The cost is that notes ingested meanwhile have no vectors until a full ingestion.
- **Prefixes by model.** Without them `nomic-embed-text` embeds queries and documents into the same space but retrieves worse. The engine knows the prefixes of that one default model; the two keys cover any other. Vectors made before this change carry no prefix, so a workspace that already ingested with embeddings runs one full ingestion.
- **The benchmark keeps embedding off.** The frozen score of 83 of 90 is full-text; a hybrid score would be a new record next to it, not a replacement.

## Implementation notes

Built in `engine/embed/` alongside this proposal, for review together (Nov 22, 2026); tests name their `AC-019.n` in `engine/embed/embed.test.ts`, `engine/caid/ports.test.ts` and `engine/ingest/ingest.test.ts`.

- `readEmbeddingSettings` (`engine/embed/settings.ts`) and `localEmbedder` (`engine/embed/provider.ts`), with `EmbeddingUnavailableError`. `engine/embed/fake-runtime.ts` is a stand-in runtime for tests.
- `readWorkspace` returns `embedding`; `startCaid` takes `embedder` (an `Embedder`, or `false` to turn it off for a run). A store option that overrides the vector size (tests) also sets the size the client checks.
- Ingestion catches the first embedding failure itself; search and `remember` fall back when their embed function throws.
- The one-shot `cai backup` and `cai ingest run` (FEAT-020) open the store with `embedding.dimensions` too.

## Review notes

- **Deep C4 review (Nov 28, 2026).** The separate failure windows in behaviour 4 follow point 33 of `architecture/analysis/28112026_deep-C4-analysis.md`. The client still shares one failure window.
