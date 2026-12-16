---
id: FEAT-057
title: Save explorer filters as a viewpoint
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-11
docs: [02]
source: Graph explorer design review, Dec 11, 2026 (design/studio/CAI Studio.html)
---

# FEAT-057 · Save explorer filters as a viewpoint

## Problem & outcome

Exploring sometimes turns up a view worth keeping. The user saves the current scope as a viewpoint instead of rebuilding it.
Builds on FEAT-052 and the viewpoints of FEAT-037.

## Scope

**In:**

- A draft viewpoint with the graph layout from the current domains, types, relations, depth, state and layer.
- A diff before the write.
- Opening the saved viewpoint.

**Out:**

- Saving nodes, camera or positions (03).
- New viewpoint fields. Confidence, as-of date and the local start node have none, so they are not saved.

## Acceptance criteria

- AC-057.1: Given filters, when the user chooses Save as viewpoint, then the diff of the new viewpoint file shows.
- AC-057.2: Given that diff, when the user has not confirmed, then no file is written.
- AC-057.3: Given a confirmed diff, when the save completes, then the viewpoint is in the Viewpoints list and can be opened.
- AC-057.4: Given a setting the viewpoint cannot hold, when the diff shows, then the view says it is not saved.
- AC-057.5: Given a viewpoint caid refuses, when the save is tried, then the view shows the reason and writes nothing.

> **Changed by FEAT-067.** The saved viewpoint's graph layout now draws on the shared 2D canvas. The criteria do not change.

## Open questions

- **Title and question.** Default: the user types the title before confirming; the question is optional.
