---
id: FEAT-035
title: Ingest view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 02, 05]
source: Phase 3 task "Ingest view (inbox and bulk adoption)" (07 · Phase 3 — Studio v1)
---

# FEAT-035 · Ingest view

## Problem & outcome

Cold start and everyday sorting share one Studio screen (01 · Ingest, 02 · Views).

Outcome: a person reviews inbox files and folder plans. The view shows a diff before a write. The view can revert a batch.

## Scope

**In:**

- Two modes: Inbox, and Bulk adoption.
- Inbox fields from 02 · Views. The fields are domain, type, folder, link, confidence, front matter, extracted items, and evidence.
- Inbox actions: apply one, apply selected, apply all trusted, edit placement, leave, ignore, add files, and paste text.
- Bulk steps: scan, plan, apply, review, and graduate.
- A folder table with notes, linked, planned, in review, and coverage.
- A folder grouping and a domain grouping.
- A diff before apply, and revert for a batch.
- Fixture data when caid is down.
- Empty, error, and loading states.
- American spelling in the Studio text.

**Out:**

- A new engine route.
- A write before a visible diff.
- Review decisions. The review queue view owns them.
- A graduate route. FEAT-030 has no HTTP path.
- An event subscription. The operation list has no event route.
- Prototype colors. The accent is the highlight variable.

## Acceptance criteria

- AC-035.1: Given a failed item request, when the Inbox opens, then the fixture file shows domain, type, folder, link, confidence, front matter, extracted items, and evidence.
- AC-035.2: Given the Inbox, when the person opens Bulk adoption, then the view shows Scan, Plan, Apply, Review, Graduate, and the folder table.
- AC-035.3: Given a live folder plan, when the person chooses Apply plan, then the diff is visible and `dry_run` false waits for Confirm apply.
- AC-035.4: Given a live batch list, when batch history is open, then Revert is offered only for a batch with no `revertedAt`.
- AC-035.5: Given a live inbox with no files, when the Inbox opens, then the view shows EmptyState.
- AC-035.6: Given a load in progress, when the view opens, then the view shows LoadingState.
- AC-035.7: Given a failed apply, when the person confirms, then the view shows ErrorState and keeps the diff.
- AC-035.8: Given live caid, when the person pastes text, then the view calls `POST /ingest/items` with that text.
- AC-035.9: Given a live file with a note id, when the person ignores it, then the view calls `POST /ingest/items/{id}/decide` with decision ignore.
- AC-035.10: Given live caid, when the person runs Scan, then the view calls `POST /ingest/scan` and reports that the scan wrote nothing.
- AC-035.11: Given the folder table, when the person groups by domain, then each domain title heads its rows.
- AC-035.12: Given mixed confidence, when the person applies all trusted, then the diff lists files at or above 0.70 and omits a file below 0.70.
- AC-035.13: Given an inbox file, when the person edits placement, then domain, type, folder, and link change on screen before apply.
- AC-035.14: Given an inbox file, when the person leaves it, then the file stays listed and decide is not called.
- AC-035.15: Given a folder at the coverage target, when the person graduates it, then the view names no HTTP path and calls no graduate route.
- AC-035.16: Given the fixture screen, when its text is read, then the copy uses American spelling.
- AC-035.17: Given live caid, when the person builds a plan, then the view calls `POST /ingest/plan` and reports that the plan wrote nothing.
- AC-035.18: Given a folder preview, when the person previews the diff, then the view shows that folder diff and does not confirm a write.
- AC-035.19: Given the Inbox, when the view opens, then the header shows Apply ingest items at propose.

## Open questions

- The apply body accepts a folder and `dry_run`. A single-file write needs a product decision.
- The inbox payload has no front matter and no extracted items. The plan supplies front matter lines. Extracted items are fixture data.
- No operation returns the autonomy level. The view shows the default propose.
- No operation graduates a folder. FEAT-030 keeps graduation in the engine.
- No operation stores Leave. The mark stays on screen.
- The inbox payload has no note id. Ignore runs when a note id is present.
- Q9 stays open. Revert is offered for every batch with no `revertedAt`.
- No event route is registered. Refresh uses the load in step 1.
- 01 and 07 stay unchanged in this change.
