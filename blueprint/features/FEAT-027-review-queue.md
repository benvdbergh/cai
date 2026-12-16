---
id: FEAT-027
title: Review queue
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-09
docs: [01, 03, 05]
source: Phase 2 task "Review queue" (07)
---

# FEAT-027 · Review queue

## Problem & outcome

01 holds items that wait for a person. The queue is a query over the graph. This slice lists the stored items. Confirm, reject, merge and reassign write to the graph.

## Scope

**In:** `GET /review`. `POST /review/{id}/decide` with confirm, reject, merge, or reassign. Bulk-accept above a chosen confidence. Tools `list_review_items` and `resolve_review_item`.

**Out:** A second queue store. Ignore. A change to FEAT-021. A classifier. An item that is not stored.

## Acceptance criteria

- AC-027.1: Given a current core edge below `confidence.trusted`, and one at or above it, when the queue is listed, then only the lower edge is listed. A cross-domain edge is marked.
- AC-027.2: Given an unlinked note, a hub, an ignored note, and a linked note, when the queue is listed, then only the unlinked note is listed.
- AC-027.3: Given a working node with a promotion proposal and one with a merge proposal, when the queue is listed, then both items are listed.
- AC-027.4: Given a queued edge, when a person confirms it, then its confidence is 1 and it leaves the queue. When the edge is a queued successor, the old edge is closed.
- AC-027.5: Given a queued edge, when a person rejects it, then it leaves the queue and an automated proposal does not revive it.
- AC-027.6: Given a promotion proposal, when a person confirms it, then `promote` creates the core node. When a person rejects it, the item leaves the queue until its evidence grows by `promotion.min_evidence`.
- AC-027.7: Given a merge proposal, when a person merges it, then `mergeWorking` archives the working node. When a person rejects it, the proposal is cleared and the item leaves the queue.
- AC-027.8: Given queued edges at confidence 0.5 and 0.65, when bulk-accept runs at `min_confidence` 0.6, then only the 0.65 edge is confirmed.
- AC-027.9: Given `review.decide` at propose, when an agent confirms an edge, then the answer is queued and the edge stays. When a user confirms it, the edge leaves the queue. Given `review.decide` blocked for a domain, an agent confirm there is refused.
- AC-027.10: Given a target node without a realization candidate, when the queue is listed, then the target node is absent. Reassign of an edge is refused. Ignore is refused. Reassign of an ambiguous note writes the domain.

> **Changed by FEAT-060 (D53).** The queue lists proposals (status `proposed`), not edges below `confidence.trusted` (AC-027.1). Confirm applies the proposed confidence instead of 1 (AC-027.4), and reject keeps the proposal as rejected, out of the queue (AC-027.5). A new `node` kind lists proposed nodes.

## Open questions

- **Reassign.** 01 names reassign. The call writes the chosen domain on the note. It does not link the note.
- **Unlinked note.** No operation links the note. Confirm and reject are refused. Ignore stays on FEAT-021.
- **Held writes.** A propose-level `set_edges` or `remember` answer is not stored. The list cannot show it.
- **Promotion edges.** Confirm calls `promote` with no relation map. Working edges stay working. A catalog map is not stored on the proposal.

> **Changed by FEAT-070 (D60).** Unclassified and unlinked notes carry no confidence; a promotion item shows the classifier score next to the proposed confidence, which may be unrated (AC-027.8).
