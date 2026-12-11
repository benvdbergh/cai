---
id: FEAT-030
title: Per-folder enforcement
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-09
docs: [01, 03, 06]
source: Phase 2 task "Per-folder enforcement" (07)
---

# FEAT-030 · Per-folder enforcement

## Problem & outcome

01 graduates a folder at `ingest.coverage_target`. A graduated folder raises an error for a new unlinked note. This feature computes that coverage and stores the graduation. Graduation writes `validation.enforced_folders`. `cai check` blocks Tier 1 errors and new unlinked notes in those folders.

## Scope

**In:** Coverage per folder. Graduation when coverage reaches the target. The file `.state/enforced-folders.json`. The setting `validation.enforced_folders`. `cai check` blocks Tier 1 errors and new unlinked notes in an enforced folder. An error for a new unlinked note in a graduated folder. A warning for every other unresolved note. `blocks` false on a warning.

**Out:** A block on a Tier 1 link during ingest. Company data in this repository.

**Added later:** `POST /ingest/folders/graduate` serves graduation to the Studio. It is a dry run by default that answers the `validation.enforced_folders` diff, writes on `dry_run: false`, and undoes a graduation with `undo: true` (00 · Principle 9). Users only.

## Acceptance criteria

- AC-030.1: Given linked, ignored, hub, unlinked, and closed-link notes, when coverage is read, then hubs are excluded and a closed link is unresolved. An ignored note is resolved. A child folder is a separate count.
- AC-030.2: Given no `ingest.coverage_target`, when the target is read, then the value is 0.95. A set value replaces 0.95. A value outside 0 to 1 is refused. 19 of 20 meets 0.95.
- AC-030.3: Given coverage below the target, when graduate runs, then the state file is absent. Given coverage at the target, when graduate runs, then the folder record is stored.
- AC-030.4: Given a graduated folder, when graduate runs again, then the first time and the note ids stay.
- AC-030.5: Given a folder that is not enforced, when an unlinked note is checked, then the finding is a warning and `blocks` is false.
- AC-030.6: Given a graduated folder and a new unlinked note, when the note is checked, then the finding is an error and `blocks` is true. A new linked note has no finding.
- AC-030.7: Given a graduated folder, when an unlinked note from the graduation set is checked, then the finding is a warning and `blocks` is false.
- AC-030.8: Given a graduated folder, when a new ignored note or a new hub is checked, then there is no error.
- AC-030.9: Given an excluded folder, when coverage is read, then its notes are not in scope, and graduate refuses that folder.
- AC-030.10: Given a missing state file, when enforced folders are read, then no folder is enforced. Given a file that is not version 1, when it is read, then the read fails.

## Open questions

Proposed defaults, used by this feature unless the product owner decides otherwise:

- **A queued note is not resolved here.** 01 counts a queued note as resolved. The review queue is not a store yet. This feature does not count a queued note as resolved.
- **An archived note is out of coverage.** Ingest archives a deleted note. 01 does not say to drop archived notes. This feature leaves them out because they are not in the folder.
- **An empty folder has coverage 1.** A folder with no in-scope notes can graduate. The next new unlinked note is then an error.
