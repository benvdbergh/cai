---
id: FEAT-019
title: Local embedding provider
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05, 06]
source: Phase 1 assumption A4 for `ports.embedding` (07 · Assumptions to verify to verify), and the "embedding provider" that FEAT-008 and FEAT-013 wait for
---

# FEAT-019 · Local embedding provider

## Problem & outcome

Search (FEAT-008), ingestion (FEAT-013) and `remember` (FEAT-012) all accept an embedding function, but nothing supplies one, so caid search is full-text only and no node or chunk has a vector. Assumption A4 says port 11434 is a default that `workspace.yaml` can change, yet nothing reads `ports.embedding`, so the assumption could not be checked. No roadmap task owned "the embedding provider" that the earlier specs point to.

Outcome: caid embeds through the local Ollama-compatible runtime on `127.0.0.1:ports.embedding` (04 · Key mechanisms, 05 · Providers): notes, entities and chunks get vectors as they are ingested, queries get one when searched, and `remember` gets its similarity check. When the runtime is not running, caid still starts and works on full text, and says so.

## Scope

**In:**

- Settings read from `workspace.yaml` and checked when caid starts and by `cai check`: `embedding.provider` (`local`, or `none` to turn embedding off), `ports.embedding` (default 11434), `embedding.model` (default `nomic-embed-text`), `embedding.idle_minutes` (default 10), `embedding.dimensions` (default 768), and the prefixes `embedding.query_prefix` and `embedding.document_prefix`.
- A client for the runtime's `POST /api/embed` on `127.0.0.1` at `ports.embedding`, sending the model, the texts and `keep_alive` set from `embedding.idle_minutes`.
- caid creates the graph database with `embedding.dimensions` and wires the client into ingestion, search and `remember`.
- Behaviour when the runtime is unreachable, lacks the model, or returns vectors of the wrong size.

**Out:**

- A hosted provider (D40: v1 is local only). `embedding.provider` refuses any value but `local` and `none`.
- Starting or installing the runtime itself. caid calls a runtime that is already running; the runtime loads the model on the first request and unloads it after `keep_alive`, which is how "starts on demand, stops after 10 minutes idle" (04 · Key mechanisms) is met. Installing it belongs to `cai setup` (06 · Install and upgrade).
- Re-embedding nodes and chunks that were ingested while the runtime was down, other than by a full ingestion.
- A hybrid score in the benchmark. The runner keeps embedding off, so its record stays comparable with the full-text score of FEAT-014.

## Acceptance criteria

- AC-019.1: Given a `workspace.yaml` without embedding keys, when it is read, then the provider is `local`, the port 11434, the model `nomic-embed-text`, the idle time 10 and the size 768; given the keys, then their values are used, and `none` gives no client.
- AC-019.2: Given `embedding.provider` other than `local` or `none`, or a bad `ports.embedding`, `embedding.model` or `embedding.dimensions`, when caid starts, then it refuses at step `workspace` and names the key.
- AC-019.3: Given a runtime on `ports.embedding`, when texts are embedded, then one request goes to `/api/embed` at that port with the model, the texts (with the document prefix, or the query prefix for search text) and the idle time as `keep_alive`, and one vector per text comes back.
- AC-019.4: Given a port where nothing listens, a runtime without the model, or vectors of another size than `embedding.dimensions`, when texts are embedded, then the call fails as unavailable and says why; for the next 30 seconds calls fail without reaching the runtime.
- AC-019.5 (A4): Given a workspace with `ports.embedding` set to another port and a runtime listening there, when caid ingests the vault, then the runtime receives the requests, in batches of at most 16 texts, and the report says `embedded: true`.
- AC-019.6: Given a running runtime, when a note is ingested and a word of it is searched, then its passage is found by vector as well as by text.
- AC-019.7: Given no runtime, when caid starts and ingests, then the notes are indexed, the report says `embedded: false` with one `embedding.unavailable` warning, search answers from full text, and `remember` creates its node.
