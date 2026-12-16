---
id: FEAT-012
title: Working layer with remember, resolution and promotion
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 03, 05]
source: Phase 1 task "Working layer with remember, resolution and promotion settings; preferences as working nodes (D38)" (07)
---

# FEAT-012 · Working layer with remember, resolution and promotion

## Problem & outcome

Job 2 (Remember) puts free-form knowledge in a working layer that agents write with `remember` and that is promoted into the core when it proves to be an entity (00, 01). The store holds working nodes and edges (FEAT-003), but nothing resolves a new item against the core, gathers evidence, or promotes or merges an item.

Outcome: `POST /working` remembers an item, reusing a core node on an exact match and proposing a merge on a close one. The engine lists promotion candidates by the promotion settings, and `POST /working/{id}/promote` promotes an item to a new core node or merges it into an existing one, with its working edges following, under the autonomy levels of `working.promote` and `working.merge`.

## Scope

**In:**

- `remember` with a title, optional label, summary, evidence, writer, domain hint and free-text relations to other nodes; preferences are working nodes with the label `preference` (D38).
- Resolution against the core (01): exact title or alias match (case-insensitive) reuses the core node; similarity at or above `resolution.merge_threshold` creates the working node with a merge proposal; otherwise a new working node.
- Promotion candidates by `promotion.min_evidence` and `promotion.min_confidence`, with a rejected candidate held back until its evidence grows by `min_evidence`.
- Promotion (create) and merge as 03 describes, with working edges following the item.
- `POST /working` and `POST /working/{id}/promote` in caid, behind the autonomy gate; `resolution.*` and `promotion.*` read from `workspace.yaml`.

**Out:**

- The classifier (Phase 2, C5): candidates and edge mapping take a classifier function; caid has none yet, so it does not run the daily candidate pass, and promotion through caid names the type itself.
- The review queue and the digest automation (Phase 2): queued promotions and merges are recorded on the working node (`props.promotion_proposal`, `props.merge_proposal`) for the queue to list.
- Query embeddings (no embedding provider yet, 05): caid's `remember` resolves by exact match only until one exists.
- Extraction of working items from notes (`working.extract_from_notes`, Ingestion).
- The MCP tools beyond the registry entries: `remember` and `promote` come from the operation registry (FEAT-016, FEAT-017).

## Acceptance criteria

- AC-012.1: Given an empty graph, when `remember` runs, then a working node with a `MEM-` ID, its evidence and writer exists, with no domain, no state and no typed row.
- AC-012.2: Given a core entity, when `remember` names its title or an alias in another case, then the core node is reused, the relation attaches to it, its use is counted and no working node is created.
- AC-012.3: Given a working node, when `remember` names its title again with new evidence, then it is reused and its evidence grows.
- AC-012.4: Given a core entity with an embedding, when `remember` runs with an embedding at or above `resolution.merge_threshold` similarity, then the working node is created with a merge proposal for that core node; below it, no proposal.
- AC-012.5: Given a preference, when it is remembered with the label `preference`, then it is a working node of that label.
- AC-012.6: Given working nodes with one and two evidence references and classifier confidences above and below `promotion.min_confidence`, when candidates are listed, then only the one with enough evidence and confidence is listed; after a rejection it returns only once its evidence has grown by `min_evidence`.
- AC-012.7: Given a working item with working edges, when it is promoted and the mapped relation is not allowed, then a core node of the type exists with the working ID as an alias, the working node is archived with `promoted_to`, and the edges are re-pointed to the new node as working edges.
- AC-012.8: Given a working item related to a core node, when it is promoted and the mapping names an allowed relation, then a core edge replaces the working edge, queued below `confidence.trusted`.
- AC-012.9: Given a working item and a core node, when the item is merged, then the working ID is an alias of the core node, the evidence is appended, the item is archived with `merged_into`, and merging it again is refused.
- AC-012.10: Given a `remember` body without a title or with unknown fields, when it is sent, then it is refused.
- AC-012.11: Given caid at the default levels, when an agent (`cai-actor: agent`) remembers through `POST /working` and then promotes or merges the item, then the item is created and the promotion and merge answer `queued`.
- AC-012.12: Given `working.promote: auto`, when an agent promotes below `promotion.auto_confidence`, then it is queued; at or above, the core node is created.
- AC-012.13: Given invalid `promotion.min_evidence` or `resolution.merge_threshold`, when caid starts, then it stops at the workspace step.
- AC-012.14: Given a promotion below `confidence.floor`, or one that fails part-way, when it runs, then no core node exists and the working item and its edges are unchanged; a queued promote or merge of a node that is not a live working item is refused.

## Decisions

Decided by the product owner on Nov 22, 2026, after the Phase 1 review (D49): `remember`, promotion and merge each run as one store transaction (`GraphStore.atomic`), so a failure part-way leaves the item, the new core node and the edges as they were; a promotion below `confidence.floor` is refused; a queued promote or merge is refused for a node that is not a live working item.

> **Changed by FEAT-070 (D60).** Promotion needs no confidence and refuses none; the new core node is unrated unless a value is set, and mapped core edges are proposals (AC-012.8, AC-012.12, AC-012.14). The D49 text (line 56) is replaced by D53 and D60. `promotion.min_confidence` is now `promotion.min_score`.
