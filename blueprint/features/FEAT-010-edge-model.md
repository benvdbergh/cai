---
id: FEAT-010
title: Generic edge model with confidence and reconciliation
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 03, 04, 05]
source: Phase 1 task "Generic edge model with confidence and reconciliation" (07 · Phase 1 — Engine)
---

# FEAT-010 · Generic edge model with confidence and reconciliation

## Problem & outcome

The store can create an edge (FEAT-003) but nothing decides whether it should be created, nor what happens when the graph already holds it. 03 · Confidence, Edge confidence and validity and Reconciliation outcomes describe those rules, and 04 · Ingestion pipeline step 5 relies on them. Ingestion, `set_edges`, promotion and realization all need the same rules, so they belong in one place.

Outcome: every engine write of an edge goes through one function. It applies the confidence floor and the catalog checks, compares the edge with the current edges in the graph, and applies exactly one outcome: add, update, supersede or ignore. caid serves it to agents as `PUT /nodes/{id}/edges`.

## Scope

**In:**

- The confidence floor and trusted threshold of 03 · Confidence for core edges (`confidence.floor`, `confidence.trusted` in `workspace.yaml`).
- The catalog checks of 03 · Relations and Layers: known relation, allowed endpoint types, both endpoints core for a core edge. A mismatch is a warning below `confidence.trusted` and an error at or above it.
- The four reconciliation outcomes of 03 · Reconciliation outcomes, with cardinality evaluated within one state.
- Rejected edges stay and block automated revival; a person writing the edge again revives it (03 · Front matter).
- Superseding a review-queue successor once a person accepts it, rejecting an edge, closing an edge.
- Store support: `GraphStore.updateNode`, `updateEdge`, `findNodes` and `findEdges`, each keeping the typed and generic rows in step.
- `PUT /nodes/{id}/edges` in caid, checked against the autonomy level of `core.write` (or `working.write` for a working edge).

**Out:**

- The review queue itself (Phase 2): an edge stored below `confidence.trusted` is the queue entry, as 03 · Edge confidence says, but listing and deciding entries comes with the review queue.
- Ambiguity (`confidence.ambiguity_margin`): it concerns the classifier's choice between candidates, under Ingestion.
- Removing edges that a `set_edges` call leaves out. `set_edges` proposes each edge it names; retiring an edge is a separate action.
- `as_of` queries. The `set_edges` MCP tool comes from the operation registry (FEAT-016, FEAT-017).

## Behaviour

1. A proposal names a type, from and to node IDs, a confidence from 0 to 1, and optionally the layer (default core), the state (core only, default baseline), evidence, the writer, `valid_from` and whether a person wrote it. A malformed proposal is refused before the graph is read.
2. **Floor.** A core edge below `confidence.floor` is dropped: nothing is written.
3. **Catalog.** A core edge must use a catalog relation (or DESCRIBES from a note to an entity, HAS_SOURCE from an entity to a source) between endpoint types the catalog allows, and both endpoints must be core. Otherwise it is refused with a finding: severity warning below `confidence.trusted`, error at or above it (a core endpoint that is working included). A working edge may connect any two nodes.
4. **Update or ignore.** When a current edge of the same type, endpoints, layer and state exists, the proposal updates it: its evidence becomes the union of both, its confidence the higher of the two. When the proposal adds no evidence and its confidence is not higher, the outcome is ignore.
5. **Rejected.** When that edge is rejected, an automated proposal is ignored. A proposal a person wrote clears the rejection and updates it.
6. **Supersede.** When the relation has cardinality `one` and a different current, non-rejected edge leaves the same node in the same state: at or above `confidence.trusted` the new edge is added and the old one gets a `valid_to` equal to the new edge's `valid_from` and `props.superseded_by`; below it the new edge is added with `props.supersedes` and waits in the review queue, and the old one stays current. Accepting it later closes the old edge the same way.
7. **Add.** Otherwise the edge is added with an `EDG-` ID, `recorded_at` now and `valid_from` as given or equal to `recorded_at`.
8. Every result names its outcome, the edge, whether it is queued (stored below `confidence.trusted`), the edges it superseded or would supersede, and any catalog finding.
9. `PUT /nodes/{id}/edges` takes `{edges: [{type, to, confidence, state?, evidence?, layer?}]}` and answers one result per edge. Each edge is checked against the autonomy gate first, for the caller the `cai-actor` header names, and logged; a user's call (no `cai-actor: agent`) is a person's write, so it revives an edge a person rejected (behaviour 5); a refused class is `403 blocked`, an edge at a configured `propose` level is answered `queued` and not written. An edge that would supersede a current core edge (behaviour 6) is also checked as `edge.supersede` (01 · Autonomy levels): refused there is `403 blocked`; held back at or above `confidence.trusted` it is answered `queued` and not written; below it, it is stored as in behaviour 6, since the stored successor is the review-queue entry. An unknown node is `404`.
10. **Accept.** A person accepting a queued edge sets its confidence to 1 and records `props.accepted_at`, so it is no longer stored below `confidence.trusted` and leaves the review queue. When it is a queued successor (`props.supersedes`), the edge it replaces is closed as in behaviour 6 (`supersedeEdge` does both). Accepting an edge that is closed or rejected is refused (`not-current`).
11. **One transaction.** Each proposal, supersede and acceptance runs as one store transaction (`GraphStore.atomic`): a new edge and the edge it closes are written together or not at all, and no other store call, a backup included, runs in between.

## Acceptance criteria

- AC-010.1: Given two core nodes, when a new allowed edge is proposed, then it is added with an `EDG-` ID, current, with `valid_from` equal to `recorded_at`, in the typed and generic tables.
- AC-010.2: Given a core edge below `confidence.floor`, when it is proposed, then nothing is written; between the floor and `confidence.trusted` it is stored at its confidence and reported as queued.
- AC-010.3: Given a current edge, when the same edge is proposed with new evidence, then its evidence and confidence are updated in both tables; with nothing new, the outcome is ignore.
- AC-010.4: Given a current edge of a cardinality-one relation, when a different edge from the same node is proposed at or above `confidence.trusted`, then the old edge gets a `valid_to` equal to the new edge's `valid_from`, and both edges stay.
- AC-010.5: Given the same case below `confidence.trusted`, when it is proposed, then the new edge is stored as queued with the edge it would supersede, the old edge stays current, and accepting it closes the old edge.
- AC-010.6: Given an edge the catalog does not allow, when it is proposed, then it is refused with a warning below `confidence.trusted` and an error at or above it, and nothing is written.
- AC-010.7: Given a rejected edge, when automation proposes it again, then it is ignored and stays rejected; when a person proposes it, it is current again.
- AC-010.8: Given a working node, when a working edge to a core node is proposed, then it is added; a core edge to the working node is refused.
- AC-010.9: Given `confidence.floor` or `confidence.trusted` that is not a number from 0 to 1, or a floor above trusted, when the settings are read, then they are refused, and missing keys take their defaults.
- AC-010.10: Given caid on a workspace, when an agent sends `PUT /nodes/{id}/edges`, then each edge is reconciled and logged in the action log, an unknown node is `404` and an unknown field is `400 bad-param`.
- AC-010.11: Given caid at the default levels, when an agent's edge supersedes a core edge at or above `confidence.trusted`, then it runs and is logged as `edge.supersede` at `notify`; given `edge.supersede: propose`, then it is answered `queued` and the old edge stays current; given `blocked`, then it is `403 blocked`.
- AC-010.12: Given a queued edge or a queued successor, when a person accepts it, then its confidence is 1 in both tables, it is no longer queued, and the edge a successor replaces is closed; accepting a closed edge is refused.
- AC-010.13: Given a graph operation that fails part-way, when it ends, then none of its writes are kept; calls from outside see it whole or not at all.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Update keeps the higher confidence.** 03 says "evidence and confidence are updated"; a weaker restatement with new evidence does not lower a stronger edge.
- **A supersede successor below trusted is stored.** 03 says it "waits in the review queue" and the review queue is a query over the graph (04 · Responsibilities of caid), so it is stored with `props.supersedes` while the old edge stays current.
- **Who is calling.** caid checks a write as an agent action when the `cai-actor: agent` header says so (cai-mcp sends it, FEAT-016), with the profile from `cai-agent-profile`; otherwise it is a user action, which needs no level.

## Decisions

Decided by the product owner on Nov 22, 2026, after the Phase 1 review (D49): accepting a queued edge raises its confidence to 1 (behaviour 10), every multi-write graph operation runs in one transaction (behaviour 11), a `not-core` finding follows the warning/error rule of behaviour 3, and a user's `PUT /nodes/{id}/edges` counts as a person's write.

## Implementation notes

Built in `engine/graph/edges.ts` and `engine/caid/graph-routes.ts` alongside this proposal, for review together (Nov 21, 2026); tests in `engine/graph/graph.test.ts` and `engine/caid/graph-routes.test.ts` name their `AC-010.n`. The store gains `updateNode`, `updateEdge`, `findNodes` and `findEdges` (`engine/store/ladybug.ts`).
