---
id: FEAT-012
title: Working layer with remember, resolution and promotion
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 03, 05]
source: Phase 1 task "Working layer with remember, resolution and promotion settings; preferences as working nodes (D38)" (07 · Phase 1 — Engine)
---

# FEAT-012 · Working layer with remember, resolution and promotion

## Problem & outcome

Job 2 (Remember) puts free-form knowledge in a working layer that agents write with `remember` and that is promoted into the core when it proves to be an entity (00 · Customer needs, 01 · Remember). The store holds working nodes and edges (FEAT-003), but nothing resolves a new item against the core, gathers evidence, or promotes or merges an item.

Outcome: `POST /working` remembers an item, reusing a core node on an exact match and proposing a merge on a close one. The engine lists promotion candidates by the promotion settings, and `POST /working/{id}/promote` promotes an item to a new core node or merges it into an existing one, with its working edges following, under the autonomy levels of `working.promote` and `working.merge`.

## Scope

**In:**

- `remember` with a title, optional label, summary, evidence, writer, domain hint and free-text relations to other nodes; preferences are working nodes with the label `preference` (D38).
- Resolution against the core (01 · Remember): exact title or alias match (case-insensitive) reuses the core node; similarity at or above `resolution.merge_threshold` creates the working node with a merge proposal; otherwise a new working node.
- Promotion candidates by `promotion.min_evidence` and `promotion.min_confidence`, with a rejected candidate held back until its evidence grows by `min_evidence`.
- Promotion (create) and merge as 03 · Promotion describes, with working edges following the item.
- `POST /working` and `POST /working/{id}/promote` in caid, behind the autonomy gate; `resolution.*` and `promotion.*` read from `workspace.yaml`.

**Out:**

- The classifier (Phase 2, C5): candidates and edge mapping take a classifier function; caid has none yet, so it does not run the daily candidate pass, and promotion through caid names the type itself.
- The review queue and the digest automation (Phase 2): queued promotions and merges are recorded on the working node (`props.promotion_proposal`, `props.merge_proposal`) for the queue to list.
- Query embeddings (no embedding provider yet, 05 · Providers): caid's `remember` resolves by exact match only until one exists.
- Extraction of working items from notes (`working.extract_from_notes`, Ingestion).
- The MCP tools beyond the registry entries: `remember` and `promote` come from the operation registry (FEAT-016, FEAT-017).

## Behaviour

1. A `remember` request needs a non-empty title; unknown fields, non-string fields, empty evidence references and relations without a phrase or target are refused (`400 bad-param`).
2. **Exact match on the core.** A live core entity whose title or one of whose aliases equals the title, ignoring case, is reused: no working node is created, its `last_seen` and `use_count` are updated, and the relations attach to it as working edges.
3. **Exact match on a working node.** Otherwise a live working node with that title or alias is reused the same way, and the request's evidence is added to its evidence, so evidence for promotion grows.
4. **Similar to the core.** Otherwise, when an embedding function is available, the nearest core entity by cosine similarity is looked up; at or above `resolution.merge_threshold` the new working node records `props.merge_proposal` with the core node and the similarity.
5. **New item.** Otherwise a working node is created with a `MEM-` ID, the label as its type and type label, no domain and no state, status active, its evidence and writer, and the domain hint in `props`.
6. Relations become working edges (FEAT-010) from the item to the named nodes, at confidence 1 unless given.
7. **Candidates.** A live working entity is a candidate when it has at least `promotion.min_evidence` distinct evidence references and the classifier gives it a type with confidence at least `promotion.min_confidence`. After a rejection it returns only when its evidence has reached the count at rejection plus `min_evidence`.
8. **Promote.** A promotion below `confidence.floor` is refused: no core node is created (03 · Confidence). Otherwise a new core node of the given type is written with its type's prefix, state baseline, the item's title, summary, evidence and usage, and the working ID in `aliases`. The working node is archived with `props.promoted_to`. When an embedder is available, the new core node stores an embedding of its title and summary joined by a newline, with the document prefix. If embedding fails, the node is still created and stays full-text searchable.
9. **Merge.** The working ID is added to the core node's aliases and the item's evidence to its evidence; the working node is archived with `props.merged_into`.
10. **Edges follow.** Each current working edge of the item is closed (`valid_to`, `props.promoted_to`). When both ends are now core entities and the relation mapping names a catalog relation the catalog allows, a core edge is proposed at the mapped confidence (queued below `confidence.trusted`); otherwise the edge is re-pointed as a working edge to the new node.
11. **caid.** `POST /working` checks `working.write` for the caller the `cai-actor` header names (a user action needs no level) and answers the result. `POST /working/{id}/promote` takes `{type, confidence, props?}` or `{merge_into}` and checks `working.promote` (with the type's domain and `promotion.auto_confidence`) or `working.merge`. At the default `propose`, or below the auto threshold, it answers `queued` and records the proposal on the working node; merges always wait for a person. Queued or not, the node must be a live working node (`404` when unknown, `409 conflict` otherwise) and a merge target a live core entity (`409`).
12. Invalid `resolution.merge_threshold`, `promotion.min_confidence` (not 0 to 1) or `promotion.min_evidence` (not a whole number of 1 or more) stop caid at the workspace step.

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

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **An exact match on a working node reuses it.** 01 · Remember only names exact matches on the core; without this, the same item remembered twice would be two nodes and evidence could not grow toward `promotion.min_evidence`.
- **A reused core node gains no evidence.** Remembering touches usage only; the core node's evidence changes with ingestion and merges.
- **Edges that cannot be mapped stay working.** 03 · Promotion covers the case where the other end is still working; when both ends are core but no allowed relation fits, the edge is re-pointed as a working edge too, rather than dropped.

## Decisions

Decided by the product owner on Nov 22, 2026, after the Phase 1 review (D49): `remember`, promotion and merge each run as one store transaction (`GraphStore.atomic`), so a failure part-way leaves the item, the new core node and the edges as they were; a promotion below `confidence.floor` is refused; a queued promote or merge is refused for a node that is not a live working item.

## Implementation notes

Built in `engine/working/` and `engine/caid/graph-routes.ts` alongside this proposal, for review together (Nov 21, 2026); tests in `engine/working/working.test.ts` and `engine/caid/graph-routes.test.ts` name their `AC-012.n`. AC-012.4 needs the vector extension.
