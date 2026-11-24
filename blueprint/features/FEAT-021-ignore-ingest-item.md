---
id: FEAT-021
title: Ignore one ingest item
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 03, 05]
source: Phase 2 task "Ingest items and batches with revert" (07 · Phase 2 — Model and ingest); ignore only
---

# FEAT-021 · Ignore one ingest item

## Problem & outcome

01 · Items, batches and undo says a person can ignore a note. The mark is `props.ignored` on that note. This slice stores that one mark. Confirm, reject, merge and reassign stay out.

A user ignore sets one generic mark. That note stays off the unlinked list. An agent ignore is queued.

## Scope

**In:** `POST /ingest/items/{id}/decide` with decision `ignore`. One generic `props.ignored` value of true. A typed read reports the mark.

**Out:** confirm, reject, merge and reassign. A review queue store. A new autonomy class. An `ignored` column on the Note table. Catalog relations.

## Behaviour

1. A user call sets `ignored` to true on the generic note row. The Note table has no `ignored` column. A typed read reports the mark. A second call keeps that one mark.
2. The call passes the note domain to the gate with class `review.decide`. That class decides edges. Its default executes.
3. A blocked domain refuses an agent call. Any other agent result is queued. The mark stays unchanged.
4. 01 names no class for an agent ignore. The agent call waits until 01 names one.
5. A later ingest keeps the one mark. An ignored note stays off the unlinked list (FEAT-013, AC-013.7).

## Acceptance criteria

- AC-021.1: Given a note, when the user ignores it twice, then generic props hold one `ignored` mark and a typed read reports it.
- AC-021.2: Given the default autonomy levels, when an agent ignores a note, then the answer is queued and the mark stays unset.
- AC-021.3: Given `review.decide` blocked for a domain, when an agent ignores a note there, then the call is refused and the mark stays unset.

## Open questions

- **Which class an agent ignore uses.** 01 · Autonomy levels has no row for this decision. `review.decide` is for edges in the review queue. Until 01 names a class, an agent ignore is queued.
