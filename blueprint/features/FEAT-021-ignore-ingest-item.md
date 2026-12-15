---
id: FEAT-021
title: Ignore one ingest item
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-15
docs: [01, 03, 05]
source: Phase 2 task "Ingest items and batches with revert" (07); ignore only
---

# FEAT-021 · Ignore one ingest item

## Problem & outcome

01 says a person can ignore a note. The mark is `props.ignored` on that note. This slice stores that one mark. Confirm, reject, merge and reassign stay out.

A user ignore sets one generic mark. That note stays off the unlinked list. An agent ignore is queued.

## Scope

**In:** `POST /ingest/items/{id}/decide` with decision `ignore`. One generic `props.ignored` value of true. A typed read reports the mark. The front matter tag `cai/vault-only` has the same effect as the mark, set by the note itself.

**Out:** confirm, reject, merge and reassign. A review queue store. A new autonomy class. An `ignored` column on the Note table. Catalog relations.

## Acceptance criteria

- AC-021.1: Given a note, when the user ignores it twice, then generic props hold one `ignored` mark and a typed read reports it.
- AC-021.2: Given the default autonomy levels, when an agent ignores a note, then the answer is queued and the mark stays unset.
- AC-021.3: Given `review.decide` blocked for a domain, when an agent ignores a note there, then the call is refused and the mark stays unset.
- AC-021.4: Given a note whose front matter `tags` hold `cai/vault-only`, when the vault is ingested, planned, applied or reviewed, then the note counts as ignored: it is not on the unlinked list or in the review queue, coverage counts it as resolved, the plan marks it `ignored` without classifying it, and apply leaves the file unchanged. The note stays indexed for search. When the tag is removed, the note is unlinked again.

## Open questions

- **Which class an agent ignore uses.** 01 has no row for this decision. `review.decide` is for edges in the review queue. Until 01 names a class, an agent ignore is queued.
