---
id: FEAT-008
title: Hybrid search with ranking and domain filter
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 03, 04, 05]
source: Phase 1 task "Hybrid search with ranking and domain filter" (07)
---

# FEAT-008 · Hybrid search with ranking and domain filter

## Problem & outcome

The store holds nodes with full-text and vector indexes (FEAT-003), but nothing searches them. `search_context`, `POST /search`, the benchmark runner and the Phase 1 exit gate all need the search that 04 describes, with the visibility rules of 01 and the ranking of 03.

Outcome: the engine has one search function and caid serves it at `POST /search`. It finds nodes by full-text and vector match, applies the default visibility and the request's filters to each list, fuses the two lists, and ranks the result by `fused_score × layer_weight × priority`.

## Scope

**In:**

- Step 1 of 04: full-text search on the Node index (title, summary, aliases) and vector search on `Node.embedding`, merged by reciprocal rank fusion (k = 60).
- Step 3: rank = `fused_score × layer_weight × priority`, with `priority` as 03 defines it.
- Default visibility (01): core baseline nodes; working items only with `include_working`; target nodes only with `include_target`; core nodes below `confidence.trusted` returned and flagged.
- Filters on kind, layer, type, domain, folder (notes under a vault folder) and minimum confidence.
- `ranking.core.*`, `ranking.working.*` and `confidence.trusted` read from `workspace.yaml`.
- `POST /search` in caid, with the request checked before anything runs.

**Out:**

- **Passages (step 2).** Not built in this task. Ingestion (FEAT-013) includes them as a second fused search over `Chunk`. This task's request and result shapes already had room for them.
- **Query embeddings.** Not built in this task. The search function takes an `embed` function. caid passes a query embedding when the provider is available (FEAT-019). Search stays full-text only when that call is absent or fails.
- Traversal from the matched nodes and the edge rules (edges below `confidence.trusted`, `as_of`): `POST /graph/traverse` and the generic edge model task.
- The `search_context` MCP tool (MCP server task) and the benchmark runner (its own task).

## Acceptance criteria

- AC-008.1: Given stored nodes, when a word of a node's title, summary or alias is searched, then that node is returned, and a domain filter returns only the matches in that domain.
- AC-008.2: Given core and working nodes that match, when the default search runs, then no working item is returned; with `include_working` they are, ranked with the working layer weight.
- AC-008.3: Given a baseline and a target node that match, when the default search runs, then only the baseline node is returned; with `include_target` both are.
- AC-008.4: Given a node found by both indexes and others found by one at the same positions, when the lists are fused, then the node found by both ranks first and its fused score is the sum of its reciprocal ranks.
- AC-008.5: Given nodes in several domains, kinds, types and folders, when the domain, kind, type, folder or minimum confidence filter is set, then only the nodes that pass it are returned, and the domain filter reaches the vector index.
- AC-008.6: Given core nodes above and below `confidence.trusted`, when they are returned, then those below are flagged.
- AC-008.7: Given two hits with equal fused scores and different priorities, when they are ranked, then the higher priority ranks first and each rank equals `fused_score × layer_weight × priority`; a node without a stored priority gets the value of 03's formula.
- AC-008.8: Given more filtered-out candidates than the first request asks for, when a matching node sits beyond them, then the engine asks for more candidates and returns it.
- AC-008.9: Given an archived node that matches, when search runs, then it is left out.
- AC-008.10: Given a request with an unknown parameter, empty text or an out-of-range limit, when it is searched or sent to `POST /search`, then it is refused (`400 bad-param`) before any index is read.
- AC-008.11: Given `ranking` and `confidence.trusted` in `workspace.yaml`, when caid starts, then search uses them; a value that is not a non-negative number stops start-up at the workspace step.
- AC-008.12: Given search text holding quotes and Cypher, when it is searched, then it is matched as words and the graph is unchanged.

> **Changed by FEAT-070 (D60).** The search flag marks core entities rated below `minimum_confidence.search_flag` or the request's `flag_below`; unrated entities are not flagged, and `min_confidence` above 0 leaves them out (AC-008.6, AC-008.11).
