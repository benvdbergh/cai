---
id: FEAT-039
title: Notifications list
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 02, 05]
source: Phase 3 task "Notifications list" (07)
---

# FEAT-039 · Notifications list

## Problem & outcome

The review queue holds work that waits for a person.
A notification reports work that already ran.
The Studio shows that report on the Notifications list.

## Scope

**In:**

- The Notifications list shows a notify row and a result row.
- A jump link opens a node, a note, or a file.
- The list shows an empty state, an error state, and a loading state.

**Out:**

- The review queue stays on its own screen.
- Do not confirm, reject, merge, or reassign an item on this list.
- Do not add a queue store.
- Do not add a caid route.

## Acceptance criteria

- AC-039.1: Given the Notifications list, when it opens, then the title is Notifications. The text says that this list is separate from the review queue.
- AC-039.2: Given the Notifications list, when it opens, then confirm, reject, merge, and reassign are absent.
- AC-039.3: Given fixture rows, when the list renders, then each row shows an id, a title, a kind, a detail, and a time.
- AC-039.4: Given a node jump link, when the user activates it, then the target is that node.
- AC-039.5: Given a note jump link, when the user activates it, then the target is that note.
- AC-039.6: Given a file jump link, when the user activates it, then the target is that file.
- AC-039.7: Given no rows, when the list renders, then the empty state is shown.
- AC-039.8: Given a failed load, when the list renders, then the error state is shown. A retry asks for the list again.
- AC-039.9: Given a load in progress, when the list renders, then the loading state is shown.
- AC-039.10: Given no `GET /notifications` operation, when the list opens, then fixture rows are shown. The list does not call caid. (Superseded: caid serves `GET /notifications`; FEAT-062 adds the seen state, links and layout.)

## Open questions

- **Record id.** 03 names node, note, source, and edge ids. It does not name a notification id. The list shows `NT-` plus the action-log line, the batch id, or `INGEST` (FEAT-062) until the owner names one.
- **Stored rows.** FEAT-006 logs a notify decision. caid builds the list from the action log, ingest batches and the last ingest run (`GET /notifications`); FEAT-062 adds the seen state.
- **Jump host.** Decided Nov 30, 2026. The extension host opens a node, a note, or a file. The real path of the file must be inside the vault root or the `model/` root, and the file must exist. A `model/` file opens read-only when VS Code allows it. Otherwise it opens for editing and the host says so. The host refuses other paths with a warning. `cai-open-view` opens another Studio view and can carry one filter. Proposal for 05 (approved): add this open rule to the Studio host section. Do not change 05 until the owner approves.
- **Copy.** 02 section 8 does not set empty or error copy for this list. The list uses short American sentences. Gap G4 stays open.
- **Refresh.** 02 section 8 names events for ingest, health, review, and run status. It does not name a notifications event. The list does not subscribe.
