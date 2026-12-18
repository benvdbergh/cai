---
id: FEAT-010
title: Generic edge model with confidence and reconciliation
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-17
docs: [01, 03, 04, 05]
source: Phase 1 task "Generic edge model with confidence and reconciliation" (07)
---

# FEAT-010 · Generic edge model with confidence and reconciliation

## Problem & outcome

The store can create an edge (FEAT-003) but nothing decides whether it should be created, nor what happens when the graph already holds it. 03 and 03 describe those rules, and the ingestion pipeline in 04 relies on them. Ingestion, `set_edges`, promotion and realization all need the same rules, so they belong in one place.

Outcome: every engine write of an edge goes through one function. It applies the confidence floor and the catalog checks, compares the edge with the current edges in the graph, and applies exactly one outcome: add, update, supersede or ignore. caid serves it to agents as `PUT /nodes/{id}/edges`.

## Scope

**In:**

- The confidence floor and trusted threshold of 03 for core edges (`confidence.floor`, `confidence.trusted` in `workspace.yaml`).
- The catalog checks of 03: known relation, allowed endpoint types, both endpoints core for a core edge. A mismatch is a warning below `confidence.trusted` and an error at or above it.
- The four reconciliation outcomes of 03, with cardinality evaluated within one state.
- Rejected edges stay and block automated revival; a person writing the edge again revives it (03).
- Superseding a review-queue successor once a person accepts it, rejecting an edge, closing an edge.
- Store support: `GraphStore.updateNode`, `updateEdge`, `findNodes` and `findEdges`, each keeping the typed and generic rows in step.
- `PUT /nodes/{id}/edges` in caid, checked against the autonomy level of `core.write` (or `working.write` for a working edge).

**Out:**

- The review queue itself (Phase 2): an edge stored below `confidence.trusted` is the queue entry, as 03 says, but listing and deciding entries comes with the review queue.
- Ambiguity (`confidence.ambiguity_margin`): it concerns the classifier's choice between candidates, under Ingestion.
- Removing edges that a `set_edges` call leaves out. `set_edges` proposes each edge it names; retiring an edge is a separate action (FEAT-072).
- `as_of` queries. The `set_edges` MCP tool comes from the operation registry (FEAT-016, FEAT-017).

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

> **Changed by FEAT-060 (D53).** AC-010.2 (floor drops an edge), AC-010.3 (keep the higher confidence) AC-010.11 (a supersede at the default level runs at notify) and AC-010.12 (accept sets confidence 1) no longer hold: at the default level an agent's supersede is stored as a proposal and the current edge stays (notify runs it, blocked refuses it); weak edges are kept, a different confidence on a current edge is a proposed change, and accept applies the proposal's values. A rejected proposal is kept as rejected, and an accepted change keeps the replaced version as superseded. Tests cover the new behaviour under AC-060.n.

## Decisions

Decided by the product owner on Nov 22, 2026, after the Phase 1 review (D49): accepting a queued edge raises its confidence to 1, every multi-write graph operation runs in one transaction, a `not-core` finding follows the warning/error rule, and a user's `PUT /nodes/{id}/edges` counts as a person's write.

> **Changed by FEAT-070 (D60).** Confidence can be left out: the edge is unrated. A catalog finding is always an error, a pipeline's edge is always a proposal whatever its score, and a replacing edge names the old edge in `replaces` (D60).
