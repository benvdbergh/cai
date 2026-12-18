---
id: FEAT-069
title: Review queue batches, filters and filtered bulk accept
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-17
docs: [01, 02, 05, 07]
source: Product owner request in the project thread "Redesign review queue with batches" (Dec 16, 2026); design in `design/studio/CAI Studio.html` · Review queue
---

# FEAT-069 · Review queue batches, filters and filtered bulk accept

## Problem & outcome

One ingest, such as a meeting note, usually proposes several changes that belong together. Today those changes land in one flat list. They have to be accepted one by one, and the context of the note that produced them is lost. The only bulk action is accept above 0.80, 0.85 or 0.90, which rarely matches the set a person wants to act on.

**Decisions the screen serves.**

- *Batch:* "Does the impact of this ingest on the graph look right, and which of its changes do I keep?"
- *Filtered list:* "Which group of changes can I accept at once?"

**Outcome.** The changes from one ingest arrive as a **batch**. The list shows a batch as one stacked row that can be expanded. Selecting it shows everything the batch changes as one graph, and the person accepts the changes they keep together. The list filters on any field the person needs to decide, and the person can accept everything the filters show at once. A workspace setting caps how many changes one batch holds, so each batch stays focused.

**Confidence is information, not a gate (D58).** A low confidence records a weak link, and accepting keeps it at that confidence. A person reviews every change, either one by one or as a batch or a filtered set they confirm. Bulk accept applies to that set whatever its confidence, unless the person filters on confidence.

**Data audit (Designing a view, steps 2 and 7).** Kind, confidence, the nodes with their names and domains, and the proposer are already on each `GET /review` item (FEAT-059, FEAT-060), so the filters need no new caid data. Which ingest produced a proposal is not on the item. FEAT-026 batch records list the graph ids of an applied ingest batch, but they don't cover connector syncs. That fact is in scope below.

## Scope

**In:**

- caid records, for each proposal, the batch that produced it: one batch per ingest run (an inbox file, pasted text, one folder of a bulk plan). A batch has a title from its source, a source kind, a source reference, a proposer and a creation time.
- `GET /review` returns each item's batch, and the batches that still hold open items.
- Workspace setting for the largest batch, default 15 changes, shown in VS Code's Settings editor like the other ingest settings (D50). A run that proposes more changes is split into consecutive batches no larger than the setting, titled as parts ("1 of 2").
- One caid call that accepts a chosen set of open items, and one that rejects every open item of a batch. Each item is decided as its own decision would be (FEAT-027, FEAT-060).
- Review queue list: batch rows (stacked when collapsed, expandable to their changes); a view switch between all, batches only and single changes only; sort by newest or by confidence; a search field; filters on kind, a confidence range, domain, node and proposer, shown as removable chips.
- Batch panel: the source with a short summary, one change graph of the whole batch (FEAT-064 marks), the list of its changes, *Accept all N* (or *Accept N matching* while a filter is on) and *Reject batch*, and what each does. A change opened from a batch links back to it, and each change can still be decided on its own.
- Filtered bulk accept: offered only while a filter is on, with a confirmation that counts the changes per batch.

**Out:**

- All-or-nothing writes for a batch (see open questions).
- Bulk reject of a filtered set.
- Saved or shared filters.
- Reverting a batch's Git commit. That stays in Ingest (FEAT-026).
- Splitting or merging batches by hand.
- Batches for connector syncs and the vault change check. Their proposals stay single changes until those runs are recorded.

## Acceptance criteria

- AC-069.1: Given an ingest run that proposes several changes, when the queue is listed, then each of those items names the same batch, and the batch is listed with its title, source kind, source reference, proposer and creation time.
- AC-069.2: Given the largest batch set to 15 and a run that proposes 17 changes, when the queue is listed, then the changes are in two batches of at most 15, titled as parts 1 of 2 and 2 of 2.
- AC-069.3: Given no value for the setting, when a run proposes changes, then batches hold at most 15 changes.
- AC-069.4: Given a proposal that no ingest run produced (for example a merge proposal from the resolver), when the queue is listed, then the item has no batch and shows as a single change.
- AC-069.5: Given a batch with open items, when the list shows all, then the batch is one row with its title, source kind, number of changes by kind, age and confidence range. Its items don't also appear as single rows.
- AC-069.6: Given a collapsed batch row, when the person expands it, then its open changes are listed under it. Selecting one opens that change's item panel with a link back to the batch.
- AC-069.7: Given a selected batch, when the panel opens, then it draws the batch's changes together as one change graph, with each node named by title, type and domain, and added, changed and unchanged marked as in FEAT-064. A change that is not in the graph, such as a classification, is listed under it.
- AC-069.8: Given a selected batch and a filter that matches some of its changes, when the panel opens, then the changes outside the filter are dimmed, and the accept action counts only the matching ones. *(Changed Dec 16, 2026: no per-change checkboxes; see open questions.)*
- AC-069.9: Given a batch with 6 open changes, when the person accepts it with no filter on, then all 6 are decided as their own accepts would be. With a filter that matches 4 of them, those 4 are decided and the other 2 stay open in the same batch.
- AC-069.10: Given a selected batch, when the person rejects the batch, then every open change in it is kept as rejected and leaves the queue (FEAT-060). The batch's Git commit and its notes stay.
- AC-069.11: Given filters on kind, confidence range, domain, node and proposer, when any is set, then the list shows only matching single changes and only batches with at least one matching change. Each such batch shows how many of its changes match, and dims the rest when expanded.
- AC-069.12: Given the view set to batches only or single changes only, when the list renders, then it shows only that kind of row, and the filters still apply.
- AC-069.13: Given no filter is on, when the list renders, then no bulk accept is offered.
- AC-069.14: Given filters that match edges, nodes and a classification across two batches and one single change, when the person bulk accepts and confirms, then the confirmation lists the count per batch and for single changes. Only the edges and nodes are accepted. The classification stays open, and changes the filters hide stay open in their batches.
- AC-069.15: Given bulk accept offered, when the person cancels the confirmation, then nothing is written.
- AC-069.16: Given a batch whose source note was moved or deleted, when the panel opens, then it shows the recorded source reference, and opening it reports that the note is missing. The changes stay decidable. *(Changed Dec 16, 2026 at build time: the Studio can't tell cheaply that a note is gone, so the action stays.)*
- AC-069.17: Given a batch whose changes were all decided, when the queue is listed, then the batch no longer appears.
- AC-069.18: Given a filter that matches edges at confidence 0.45 and 0.90 and no confidence filter, when the person bulk accepts and confirms, then both edges are accepted, and each keeps its own confidence.

## Open questions

- **Decided: bulk rule (D58).** The product owner decided on Dec 16, 2026 that bulk accept applies to any filtered set the person confirms, whatever its confidence. 02 principle 4 and the Review queue entry in 02 were updated to match. FEAT-038's fixed thresholds (AC-038.10) give way to the confidence filter, and FEAT-027's bulk accept above `min_confidence` (AC-027.8) stays as an engine call next to the new call that accepts a chosen set.

- **Decided: what a batch accept covers (D59).** The product owner decided on Dec 16, 2026 that accepting a batch accepts all its open changes, or only the ones that match the filters when a filter is on. The batch panel has no per-change checkboxes; a single change is still accepted on its own from its item panel. AC-069.8 and AC-069.9 were reworded to match. caid writes the chosen set in one transaction.
- **Splitting.** When a run is split, should a new node always stay in the same part as the edges that need it? The proposal keeps them together, even if a part then ends up slightly over the limit.
- **Bulk reject.** Should a filtered set also be rejectable in one step?
- **Batch and ingest batch.** Should a review batch reuse the FEAT-026 ingest batch id where one exists, so that Ingest and the Review queue name the same thing?
- **Decided: agents and batches (D63).** Agents list batches with the batch filter of `list_review_items` and decide them with `resolve_review_item` (id `bulk` with `ids`) under `review.decide`. An agent change set is a batch too (FEAT-073).

## Implementation notes

- caid stamps each proposal an ingest run writes with the run's id (`review_run`), and groups the queue into batches when it lists it. Changing the largest batch size therefore reshapes open batches at once. A new node stays in the same part as the edge that names it.
- Runs are recorded for note ingest and for applied folder plans.
- `POST /review/bulk/decide` takes `ids` with `confirm` or `reject`. Kinds that need a decision of their own (notes, classifications, model proposals) come back as `skipped`.

> **Changed by FEAT-070 (D60).** The confidence range filter leaves unrated items out unless the person also chooses unrated, and a batch's range ignores unrated changes and counts them.
