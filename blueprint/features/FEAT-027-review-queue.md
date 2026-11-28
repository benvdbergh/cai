---
id: FEAT-027
title: Review queue
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 03, 05]
source: Phase 2 task "Review queue" (07 · Phase 2 — Model and ingest)
---

# FEAT-027 · Review queue

## Problem & outcome

01 · Review queue holds items that wait for a person. The queue is a query over the graph. This slice lists the stored items. Confirm, reject, merge and reassign write to the graph.

## Scope

**In:** `GET /review`. `POST /review/{id}/decide` with confirm, reject, merge, or reassign. Bulk-accept above a chosen confidence. Tools `list_review_items` and `resolve_review_item`.

**Out:** A second queue store. Ignore. A change to FEAT-021. A classifier. An item that is not stored.

## Behaviour

1. The list reads the graph. It does not read a side file.
2. An edge item is a current core edge. Its confidence is below `confidence.trusted`. A rejected edge is left out. A closed edge is left out. A working edge is left out.
3. The list marks an edge cross-domain when both entity ends have different domains.
4. An unlinked note is a core note with no current DESCRIBES edge. A hub is left out. A note with `props.ignored` set to true is left out. An archived note is left out. This is the rule the ingest report uses for `unlinked`. The list reads the note nodes. It does not read the last report.
5. A promotion item is a live working node with `props.promotion_proposal`. After a rejection the item returns only when its evidence has grown by `promotion.min_evidence`.
6. A merge item is a live working node whose `props.merge_proposal` is an object with `into`.
7. A `set_edges` call or a `remember` call held at level propose is not stored. The list does not show it.
8. An ambiguous classification is a note with `props.ambiguous_classification`. The list shows it. The file is not written.
9. A model proposal is a working node with `props.model_proposal`. The list shows it.
10. A realization candidate is a target node with `props.realization_candidate`. Confirm calls `realize`. The target element flips to baseline.
11. Confirm of an edge calls `acceptEdge`. The confidence becomes 1. The edge leaves the queue. A queued successor also closes the edge it replaces.
12. Reject of an edge calls `rejectEdge`. The edge stays rejected. A later automated `proposeEdge` does not revive it.
13. Confirm of a promotion calls `promote` with the stored type and confidence. Reject of a promotion calls `rejectPromotion`.
14. Confirm or merge of a merge proposal calls `mergeWorking` with the stored `into`. Reject sets `props.merge_rejected` to true and sets `props.merge_proposal` to null. This slice does not write `props.merge_proposal` again.
15. Reassign writes the domain on an unclassified, ambiguous, or unlinked note. Confirm of an unlinked note is refused. Reject of an unlinked note is refused. Ignore is not this endpoint.
16. Bulk-accept uses id `bulk` and decision confirm. It confirms each listed item whose confidence is a number at or above `min_confidence`. A note has no confidence. A note is left out. One transaction writes the confirms.
17. The call uses class `review.decide`. A user call executes. A blocked agent call is refused. An agent call at level propose is answered queued. Nothing is written.
18. Confirm of a promotion also uses `working.promote`. Confirm or merge of a merge proposal also uses `working.merge`. Confirm of a realization also uses `target.realize`. Confirm of a model proposal also uses `model.change`. A queued class does not write.
19. Confirm of a model proposal applies the stored proposal. A proposal that names affected nodes stays held. The model files stay unchanged.
20. The queue id is `edge:<id>`, `note:<id>`, `unclassified:<id>`, `ambiguous:<id>`, `promotion:<id>`, `merge:<id>`, `model:<id>`, or `realization:<id>`.
21. A working node has one queue item. A merge item hides the promotion item of the same node.
22. Reject of an ambiguous or unclassified note keeps the note in the queue as an unlinked note.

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

## Open questions

- **Reassign.** 01 names reassign. The call writes the chosen domain on the note. It does not link the note.
- **Unlinked note.** No operation links the note. Confirm and reject are refused. Ignore stays on FEAT-021.
- **Held writes.** A propose-level `set_edges` or `remember` answer is not stored. The list cannot show it.
- **Promotion edges.** Confirm calls `promote` with no relation map. Working edges stay working. A catalog map is not stored on the proposal.

## Implementation notes

Code: `engine/review/`, `engine/api/feat-027.ts`, `engine/caid/routes-027.ts`, `mcp/tools-027.ts`. Tests: `engine/review/review.test.ts`.

The integrator registers `feat027Operations` and `reviewHandlers`. 05 lists these operations. The spec stays proposed.

## Review notes

- **Deep C4 review (Nov 28, 2026).** Behaviours 21 and 22 follow point 30 of `architecture/analysis/28112026_deep-C4-analysis.md`. The code can still list both items for one node, and a rejected classification still leaves the queue.
