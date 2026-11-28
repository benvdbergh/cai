---
id: FEAT-008
title: Hybrid search with ranking and domain filter
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 03, 04, 05]
source: Phase 1 task "Hybrid search with ranking and domain filter" (07 · Phase 1 — Engine)
---

# FEAT-008 · Hybrid search with ranking and domain filter

## Problem & outcome

The store holds nodes with full-text and vector indexes (FEAT-003), but nothing searches them. `search_context`, `POST /search`, the benchmark runner and the Phase 1 exit gate all need the search that 04 · Search and retrieval describes, with the visibility rules of 01 · Understand and the ranking of 03 · Priority.

Outcome: the engine has one search function and caid serves it at `POST /search`. It finds nodes by full-text and vector match, applies the default visibility and the request's filters to each list, fuses the two lists, and ranks the result by `fused_score × layer_weight × priority`.

## Scope

**In:**

- Step 1 of 04 · Search and retrieval: full-text search on the Node index (title, summary, aliases) and vector search on `Node.embedding`, merged by reciprocal rank fusion (k = 60).
- Step 3: rank = `fused_score × layer_weight × priority`, with `priority` as 03 · Priority defines it.
- Default visibility (01 · Understand): core baseline nodes; working items only with `include_working`; target nodes only with `include_target`; core nodes below `confidence.trusted` returned and flagged.
- Filters on kind, layer, type, domain, folder (notes under a vault folder) and minimum confidence.
- `ranking.core.*`, `ranking.working.*` and `confidence.trusted` read from `workspace.yaml`.
- `POST /search` in caid, with the request checked before anything runs.

**Out:**

- **Passages (step 2).** Not built in this task. Ingestion (FEAT-013) includes them as a second fused search over `Chunk`. This task's request and result shapes already had room for them.
- **Query embeddings.** Not built in this task. The search function takes an `embed` function. caid passes a query embedding when the provider is available (FEAT-019). Search stays full-text only when that call is absent or fails.
- Traversal from the matched nodes and the edge rules (edges below `confidence.trusted`, `as_of`): `POST /graph/traverse` and the generic edge model task.
- The `search_context` MCP tool (MCP server task) and the benchmark runner (its own task).

## Behaviour

1. A request has `text` and optional `kind`, `layer`, `type`, `domain`, `folder`, `min_confidence`, `include_working`, `include_target` and `limit` (default 10, at most 100). An unknown parameter, empty text or a value of the wrong kind is refused before any index is read.
2. **Find.** The engine asks the full-text index, and the vector index when the query can be embedded, for their top 200 candidates. The vector index applies the kind, layer and domain filters itself (FEAT-003 filtered vector search). The engine applies every other filter to each candidate list before the fusion.
3. **Fuse.** Each list adds `1 / (60 + rank)` to the nodes it holds, rank counted from 1. A node in both lists scores the sum. Each hit names the indexes that matched it.
4. **Filter.** Default search returns core nodes in state baseline (and notes and sources, which have no state). `include_working` adds working items; an explicit `layer` returns that layer only. `include_target` adds target nodes. Archived nodes are left out. `domain`, `kind` and `type` match exactly; `folder` keeps notes whose vault path is under it; `min_confidence` drops nodes with a confidence below it.
5. **More candidates.** When fewer than `limit` candidates survive the filters and an index returned all it was asked for, the engine asks both for four times as many, never more than 25,600 (the last step is capped, not skipped). Passages (FEAT-013) are found the same way; `type` on passages matches the entity types the note describes (or `Note`), and the other filters apply through the note.
6. **Rank.** `rank = fused_score × layer_weight × priority`. `priority` is the stored value when the node has one; otherwise it is computed from `last_seen`, `last_modified` and `use_count` with 03 · Priority's formula. Hits are sorted by rank, highest first, then by ID.
   A returned node, and the note of a returned passage, counts as a use: its `last_seen`, `use_count` and stored `priority` are updated (03 · Columns). This response ranks with the priority from before that count. Increase `use_count` in one database statement. Two searches at the same time do not lose a count. `recomputePriorities` runs after ingest and once a day.
7. **Flag.** A core node whose confidence is below `confidence.trusted` is returned with `flagged: true`.
8. Search text reaches the full-text index as words only: punctuation and quotes are word breaks, so text cannot change the statement.
9. `POST /search` takes the request as its JSON body and answers `{nodes, chunks}`; a refused request is `400` with error code `bad-param`. Each node carries its ID, kind, layer, type, type label, domain, state, title, summary, confidence, `flagged`, the note's `path`, `matched_by`, `fused_score`, `priority` and `rank`.

## Acceptance criteria

- AC-008.1: Given stored nodes, when a word of a node's title, summary or alias is searched, then that node is returned, and a domain filter returns only the matches in that domain.
- AC-008.2: Given core and working nodes that match, when the default search runs, then no working item is returned; with `include_working` they are, ranked with the working layer weight.
- AC-008.3: Given a baseline and a target node that match, when the default search runs, then only the baseline node is returned; with `include_target` both are.
- AC-008.4: Given a node found by both indexes and others found by one at the same positions, when the lists are fused, then the node found by both ranks first and its fused score is the sum of its reciprocal ranks.
- AC-008.5: Given nodes in several domains, kinds, types and folders, when the domain, kind, type, folder or minimum confidence filter is set, then only the nodes that pass it are returned, and the domain filter reaches the vector index.
- AC-008.6: Given core nodes above and below `confidence.trusted`, when they are returned, then those below are flagged.
- AC-008.7: Given two hits with equal fused scores and different priorities, when they are ranked, then the higher priority ranks first and each rank equals `fused_score × layer_weight × priority`; a node without a stored priority gets the value of 03 · Priority's formula.
- AC-008.8: Given more filtered-out candidates than the first request asks for, when a matching node sits beyond them, then the engine asks for more candidates and returns it.
- AC-008.9: Given an archived node that matches, when search runs, then it is left out.
- AC-008.10: Given a request with an unknown parameter, empty text or an out-of-range limit, when it is searched or sent to `POST /search`, then it is refused (`400 bad-param`) before any index is read.
- AC-008.11: Given `ranking` and `confidence.trusted` in `workspace.yaml`, when caid starts, then search uses them; a value that is not a non-negative number stops start-up at the workspace step.
- AC-008.12: Given search text holding quotes and Cypher, when it is searched, then it is matched as words and the graph is unchanged.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Settings layout.** The ranking settings are `ranking.core.<key>` and `ranking.working.<key>`, with the keys of 03 · Priority's table (`layer_weight`, `half_life_days`, `floor`, `use_bonus`, `max_bonus`).
- **Archived nodes are not searchable.** 01 · Understand does not say; promoted and merged working items are archived (03 · Promotion) and would otherwise show up twice. Deprecated nodes are still returned.
- **An explicit layer filter is a request for that layer.** `layer: "working"` returns working items without `include_working`; core purity is about default search.

## Implementation notes

Built in `engine/search/` alongside this proposal, for review together (Nov 21, 2026); tests in `engine/search/search.test.ts` name their `AC-008.n`.

- The store gains `VectorStore.textNodes` (BM25 matches on the `node_text` index) and `GraphStore.getNodes` (generic rows for several IDs).
- `searchSettingsFrom(workspace)` reads the settings; `search(store, request, options)` runs a search; `parseSearchRequest` checks an untrusted body.
- The database tests need the LadybugDB extensions; the fusion, filter and ranking tests use an in-memory stand-in for the store and run anywhere.

## Review notes

- **Deep C4 review (Nov 28, 2026).** The filter order in behaviour 2 and the single-statement count in behaviour 6 follow point 32 of `architecture/analysis/28112026_deep-C4-analysis.md`. The code does not do either yet. Rerun `npm run benchmark:caid` after the fix. 04 § 9 holds the same rule (proposal P6, accepted). The Outcome paragraph follows the same filter order.
