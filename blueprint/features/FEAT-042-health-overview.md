---
id: FEAT-042
title: Health overview
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 02, 05]
source: Phase 3 task "Health overview" (07 · Phase 3)
---

# FEAT-042 · Health overview

## Problem & outcome

The Studio has no Health overview.
The user cannot see the check scores, the 30-day trend, or the top problems.
This view shows that picture.
The picture uses the checks in 01.

The user sees every check.
The user sees a score by node type and a score by domain.
The user sees a 30-day trend and the top 10 problems.

## Scope

**In:**

- The Health overview in the Studio.
- One fixture that lists the 21 checks in 01.
- A problem jump to a viewpoint id or a node id.
- The workspace score and the three counts from the design.

**Out:**

- A new caid route.
- A call to caid. The operation registry has no health endpoint.
- The Phase 3 exit gate. This view does not claim that gate.
- An Engine hygiene check.
- A score by folder. 02 names type and domain only.
- Edits to 01, 02, 04, or 07.

## Acceptance criteria

- AC-042.1: Given the fixture, when the view loads, then the view lists the 21 checks from 01 and lists no Engine hygiene check.
- AC-042.2: Given a check, when the view shows the row, then the band is ok, warn, or fail and the row uses that band class.
- AC-042.3: Given the score breakdown, when the view renders, then the lenses are By type and By domain.
- AC-042.4: Given the fixture, when the view shows the trend, then the trend has 30 days and shows the change since the previous day.
- AC-042.5: Given more than 10 problems, when the view shows top problems, then the view shows 10 problems.
- AC-042.6: Given a problem, when the user activates it, then the view opens a viewpoint id or a node id.
- AC-042.7: Given a problem jump, when the view opens the target, then the view does not open a Git view.
- AC-042.8: Given the Staleness check, when the view shows the row, then the label is not modified.
- AC-042.9: Given a loading, error, or empty snapshot, when the view renders, then the view shows that state.
- AC-042.10: Given the fixture, when the view is ready, then the view shows the workspace score, core nodes, confirmed edges, and working items.
- AC-042.11: Given a check with problems, when the user chooses Show problems, then the view lists those problems.

## Open questions

The design also has a folder lens.
02 does not name a folder lens.
This view omits that lens.

`GET /health` is in 05.
The operation registry does not list it.
The view waits for that entry.

D35 in 01 says 22 checks.
Section 9 lists 21 checks.
This view follows section 9.

The type score band and the domain score band come from the fixture.
01 does not set a threshold for those rows.

Live refresh needs `GET /events`.
This task does not add that call.

A fail band in the fixture does not meet the Phase 3 exit gate.

01 and 07 do not list this feature yet.
This task does not edit those documents.
