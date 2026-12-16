---
id: FEAT-038
title: Review queue view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-28
docs: [02, 05]
source: Phase 3 task "Review queue view (including model proposals)" (07)
---

# FEAT-038 · Review queue view

## Problem & outcome

The Studio needs a screen for the review queue. The queue is a query over the graph (FEAT-027). A person sees each waiting item and sends a decision to caid.

## Scope

**In:** The Review queue screen. One chip for each queue kind. A diff before a write. One accept label for each kind. Open the note. Bulk-accept above a chosen confidence. Fixture data when caid is down.

**Out:** A second queue store. A new caid route. A change to FEAT-027. Ignore. The Notifications list. A subscription to server-sent events.

## Acceptance criteria

- AC-038.1: Given caid is down, when the view opens, then each review kind is listed with a core id of the form XYZ-a1b2c3d4-e5f6.
- AC-038.2: Given a model proposal, when the user selects it, then the view shows a model-file diff and the label Apply.
- AC-038.3: Given an edge, when the user selects it, then the label is Accept edge.
- AC-038.4: Given that same edge, when the diff is shown, then the diff says the write goes to the graph.
- AC-038.5: Given that same edge, when the diff is shown, then the diff says front matter stays unchanged.
- AC-038.6: Given a successor edge, when the user selects it, then the label is Accept and retire old edge.
- AC-038.7: Given a promotion, a merge, and a realization, when each is selected, then the labels are Promote to core, Merge nodes, and Confirm realization.
- AC-038.8: Given an unlinked note, when the user selects it, then Open the note is shown and confirm and reject are absent.
- AC-038.9: Given an ambiguous note, when the user assigns a domain, then the view sends reassign with that domain.
- AC-038.10: Given items above and below the chosen confidence, when the user accepts all above that confidence, then bulk confirm uses that threshold and the lower item stays.
- AC-038.11: Given a model proposal id, when the user applies it, then the view calls model apply and then confirm.
- AC-038.12: Given a held model proposal, when the user applies it, then the item stays and confirm is not sent.
- AC-038.13: Given an empty queue, when the view opens, then the empty state is shown.
- AC-038.14: Given an error from caid, when the view opens, then the error state is shown and the fixture list stays hidden.
- AC-038.15: Given a list that has not returned, when the view opens, then the loading state is shown.

> **Changed by FEAT-069 (D58).** Bulk accept applies to what the filters show, after a confirmation, whatever its confidence. The fixed 0.80, 0.85 and 0.90 choices (AC-038.10) give way to a confidence filter, and the kind chips to filters and ingest batches.

> **Changed by FEAT-064 and FEAT-065.** The item panel draws each change with the shared change graph and can show the current context of its nodes in a neighborhood snippet. The labels, diffs and decisions above do not change.

## Open questions

- **Session token.** The browser preview cannot read `.state/caid.json`. caid sends no CORS headers. The preview shows fixtures until a host supplies the call. The Studio host forwards each call to the session in `.state/caid.json`. The token stays in the extension host.
- **Threshold.** GET /workspace does not return `confidence.trusted`. The Trusted band uses 0.7. The bulk control offers 0.80, 0.85, and 0.90. The screen starts at 0.85.
- **Detail fields.** GET /review does not return a domain, a type, a layer, or an author. The screen shows those facts only when the proposal carries them.
- **Edit.** No review call stores a new type, folder, or link. Edit stays inactive. FEAT-061 adds Edit for proposals, on FEAT-060's edit operation.
- **Model files.** FEAT-027 confirm applies the stored proposal. A second apply of an applied proposal keeps the version (FEAT-022). This screen calls POST /model/apply first, so it can show a held proposal before confirm.
- **Events.** GET /events is not in the operation registry. This screen does not subscribe.
- **Bulk kinds.** The engine confirms an edge, a promotion, a merge, and a realization. A note and a model proposal stay for inspection.

> **Changed by FEAT-070 (D60).** The confidence bar marks the minimum for edges and nodes, and the type score and sure score for notes (line 48). An unrated item shows "Not rated".
