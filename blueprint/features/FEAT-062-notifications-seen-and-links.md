---
id: FEAT-062
title: Notifications seen state and links
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [02, 05, 07]
source: Product owner request, Dec 16, 2026 (project thread "Redesign Studio notifications panel")
---

# FEAT-062 · Notifications seen state and links

## Problem & outcome

The live Notifications list (FEAT-039) drifted from the Studio design. Each row showed a machine id (`action:2026-12-16T09:39:58.926Z:2446`), a title built from the log summary (`confirm edge:EDG-44bd9aff-ffce`), a detail made of the action class and the gate's reason (`review.decide (user): A user action needs no autonomy level.`), and one full-width grey button per file. Edges had no link at all. The sidebar badge counted every notification ever logged, so it never went down.

Outcome: the list looks like the design (one bordered card, a short reference, a plain title with its kind, a muted detail, the time), its links are compact chips named the way the user knows the thing, each link leads to the screen for that kind of thing, and the user can mark notifications seen so the sidebar counts only what is new.

## Designing a view (02)

1. **Decision.** What happened since I last looked, and do I need to follow any of it up?
2. **Audit.** caid returned `id` (internal, unique), `title` (the log summary), `detail` (class, actor, gate reason), `kind`, `at`, and `targets` with ids or paths only. Edges were dropped from targets. Nothing said whether the user had seen the item.
3. **What the user needs.** What happened in words, who did it, when, the things it touched by name, and whether it is new.
4. **Show the change.** A notification is already done, so the row states the outcome ("Edge confirmed") and links to where it can be looked at.
5. **Consequences.** Mark as seen changes only the seen state and the badge. Opening a link changes nothing in the graph.
6. **Drop the rest.** The action class, the gate reason and the long internal id leave the row. The short reference stays, as in the design.
7. **Gaps closed here.** caid adds `ref`, `seen`, the unseen count, target names, edge targets and a seen operation.
8. **Fallbacks.** A target with no name shows its id. An edge the graph no longer holds opens the Graph explorer with nothing selected.

## Scope

**In:**

- caid: plain-language titles and details for action-log notifications; a short `ref` per item (`NT-` plus the action-log line, the batch id, or `INGEST`); edge targets; a `label` per node, note and edge target from the graph; `seen` per item; `unseen` and `total` on the list; the newest 100 items by default (`limit` up to 500).
- caid: `POST /notifications/seen` with `ids` or `all`. For the user only; it has no MCP tool. The seen state is stored in the workspace under `.state/notifications/seen.json`. Marking all records the newest item's time, so an item that arrives later is unseen.
- Studio: the design's layout; an unseen dot and bold title; a Mark as seen button per unseen row; Mark all as seen; an All and Unseen filter with the unseen count.
- Studio: target chips with kind and name, three per row and a "+N more" toggle. A node and an edge open the Graph explorer with the node, or the edge's from node, selected. A note opens in the editor. A file opens in the editor under the FEAT-039 open rule. Opening a link marks its row seen.
- Studio: the sidebar Notifications badge counts unseen items and is read again after any successful write from a view.

**Out:**

- Mark as unseen.
- Per-user seen state (v1 has one user).
- Live refresh of the list or the badge from events (FEAT-058).
- Links to Ingest batches or to Health findings.

## Acceptance criteria

- AC-062.1: Given a review decision in the action log, when the list renders, then the title is the item kind and the decision in words (for example "Edge confirmed") and the row shows neither the action class nor the gate reason.
- AC-062.2: Given a target the graph can name, when the list renders, then its chip shows the name; an edge shows "from RELATION to". Given a target the graph cannot name, then the chip shows its id.
- AC-062.3: Given an action-log notification, when the list renders, then the row shows a short reference such as NT-0003 instead of the internal id.
- AC-062.4: Given an unseen notification, when the user marks it seen, then the row loses its unseen mark, the unseen count drops by one and caid stores it.
- AC-062.5: Given unseen notifications, when the user marks all as seen, then no row is unseen, Mark all as seen is disabled and the sidebar badge shows no count after its next read.
- AC-062.6: Given every item marked seen, when a new item is logged, then that item is unseen and the earlier items stay seen.
- AC-062.7: Given a node chip, when the user activates it, then the Graph explorer opens with that node selected.
- AC-062.8: Given an edge chip, when the user activates it, then the Graph explorer opens with the edge's from node selected, whose detail panel lists the edge.
- AC-062.9: Given a note or file chip, when the user activates it, then the note or file opens in the editor.
- AC-062.10: Given an unseen row, when the user opens one of its links, then the row is marked seen.

## Open questions

- **Opening marks seen.** AC-062.10 marks a row seen when a link is opened. Keep it, or mark only on the explicit action?
- **Edge focus.** The Graph explorer selects nodes, not edges. Should it highlight the edge itself once it can select one?
- **Retention.** The list returns the newest 100 items. Should old, seen items be archived from the list?
