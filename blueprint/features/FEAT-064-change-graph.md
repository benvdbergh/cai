---
id: FEAT-064
title: Change graph on the shared 2D canvas
status: in-progress
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [02, 05]
source: Product owner decisions, Dec 15, 2026 (chat, graph drawing workstream, D55)
---

# FEAT-064 · Change graph on the shared 2D canvas

## Problem & outcome

02 principle 2 asks that every change to the graph be drawn as before and after. Today only the Review queue does this (FEAT-059), and its drawing has limits:

- It uses CSS boxes in three fixed layouts: a pair, a fan and a row of nodes.
- A merge lists the edges that move but does not draw them.
- A model proposal draws only its first relation.
- No other view can use the drawing.

Ingest, Notifications and batch revert show lists and file diffs only.

**Decisions served.**

| Surface | Decision |
| --- | --- |
| Review queue | Do I accept, edit or reject this proposal? |
| Ingest plan | Do I apply this plan to this note? |
| Notifications | What did an agent or the platform change? |
| Model proposal | Do I apply this model change? |
| Batch revert | What does this revert undo? |

**Outcome.** One change graph component on the 2D canvas of FEAT-062 serves every surface.

- It takes a change set: nodes and edges, each with a change tone (added, changed, removed or retired, unchanged).
- It draws the change set with node cards, edge cards, the legend and one sentence that describes the change.
- The work comes in five phases. The Review queue comes first and keeps every criterion of FEAT-059, FEAT-060 and FEAT-061. Ingest, Notifications, model proposals and batch revert follow.

**Depends on:** FEAT-062. Phase 1 also uses FEAT-063 (node detail from the change graph). Phases 2 to 5 depend on phase 1.

## Data audit

| Phase | What caid returns | Gap |
| --- | --- | --- |
| 1 Review | `GET /review` items name their nodes: ID, kind, layer, type name, domain ID, state, title. They also carry the proposer, `previous_confidence`, `replaces`, `follows`, `original` and the proposal (FEAT-059, FEAT-060) | Type label and domain title come from `GET /model`, which the view already reads |
| 2 Ingest plan | `POST /ingest/plan` notes carry the path, the scored domain and type, the placement, the links (target ID, relation, role, confidence, evidence), `entity_id` and the front matter diff | A link names its target by ID only, with no title, type or domain |
| 3 Notifications | `GET /notifications` items carry a title, a detail, a kind, a time and targets (kind, ID, path) | No change set: what was added, changed or retired is not recorded |
| 4 Model proposal | Review items carry the types, relations and domains a proposal adds | None |
| 5 Batch revert | `GET /ingest/batches` returns the ID, files, commit and times | No graph changes. AC-026.10 asks for a `graph` list, but neither the record nor the registry has it |

## Scope

**In:**

- A shared change graph in `studio/src/graph/change/`, with a change set model and its drawing on the FEAT-062 canvas.
  - A pair, a fan and a row use fixed layouts.
  - A larger change set uses the ELK.js layered layout.
- One text sentence for each drawing, for screen readers, as FEAT-059 has today.
- Read-only drawing: the user cannot move nodes.
- A click on a node with an ID opens the shared detail panel (FEAT-063), and Back returns to the item.
- **Phase 1, Review queue.** The item panel draws every queue kind through the change graph:
  - A merge draws the edges that move.
  - A model proposal draws all its new types and relations.
  - The domain choice for a note (AC-059.12) and the drawing of edited values (AC-061.5) stay.
- **Phase 2, Ingest plan.** A planned note draws as the note, its link edges and the target entities by name.
  - A new entity draws as added.
  - The front matter and file diff stays available behind the drawing.
  - caid data to add: plan links name their target with title, type and domain.
- **Phase 3, Notifications.** A notification about a graph write draws what changed.
  - caid data to add: a notification about a graph write records its change set.
- **Phase 4, Model proposals.** Every place that shows a model proposal draws it with the change graph. The model-file diff stays available.
- **Phase 5, Batch revert.** Before the user confirms a revert, the change graph draws what the revert removes or restores.
  - caid data to add: the batch record keeps its graph changes with names, as AC-026.10 asks.

**Out:**

- New queue kinds, new decisions, or a change to bulk accept (FEAT-027).
- Editing a proposal in the drawing itself. Edit stays a form (FEAT-061).
- A neighborhood drawing of the current graph (FEAT-065).
- Live refresh (FEAT-058).

## Acceptance criteria

Phase 1, Review queue:

- AC-064.1: Given any review item, when it is selected, then the item panel draws its change on the 2D canvas with the shared node and edge cards, and AC-059.6 to AC-059.13, AC-059.15 and AC-059.16 still hold.
- AC-064.2: Given a proposal in Edit with unsaved values, when the person looks at the item panel, then the change graph draws the edited relation and ends, and the confidence bar shows the edited confidence (AC-061.5, 02 principle 4).
- AC-064.3: Given a merge whose working item has edges, when it is selected, then the drawing shows each edge that moves to the core node, and the panel still lists them.
- AC-064.4: Given a model proposal that adds two relations, when it is selected, then the drawing shows both relations and every new type.
- AC-064.5: Given any change graph, when it renders, then each added, changed, removed or retired, and unchanged item has its FEAT-062 tone and text badge, and the legend names only the tones in use.
- AC-064.6: Given a change graph, when a screen reader reads it, then it reads one sentence that describes the change.
- AC-064.7: Given a node with an ID in a change graph, when the user clicks it, then the shared detail panel shows that node, and Back returns to the item.
- AC-064.8: Given a node that a proposal adds and that has no ID yet, when the user clicks it, then the panel shows its proposed values and offers no Open in Graph explorer.
- AC-064.9: Given a node reference with a domain ID, when its card renders, then it shows the domain title from `GET /model`.
- AC-064.10: Given an ambiguous note, when the user picks a domain in the drawing by pointer or keyboard, then that domain is marked chosen (AC-059.12).
- AC-064.11: Given a pair, a fan or a row, when the item panel opens, then it draws without loading ELK.js.
- AC-064.12: Given a change graph, when the user drags a node, then nothing moves.

Phase 2, Ingest plan:

- AC-064.13: Given a planned note with a primary link, when the user selects it, then the drawing shows the note and the target entity by title, type and domain, joined by an added DESCRIBES edge.
- AC-064.14: Given a planned note that creates an entity, when the user selects it, then the new entity is drawn as added with its type and domain.
- AC-064.15: Given a planned note, when the drawing shows, then the front matter and file diff is still available behind it.
- AC-064.16: Given a plan, when caid returns it, then each link names its target with title, type and domain.
- AC-064.17: Given a link target that caid does not name, when it is drawn, then the card shows its ID.

Phase 3, Notifications:

- AC-064.18: Given a notification about a graph write, when the user opens it, then the drawing shows what was added, changed or retired.
- AC-064.19: Given a notification with no change set, when the user opens it, then the view shows its targets as cards and says that no drawing is available.

Phase 4, Model proposals:

- AC-064.20: Given a model proposal outside the Review queue, when it shows, then it is drawn with the change graph, and the model-file diff stays available.

Phase 5, Batch revert:

- AC-064.21: Given an applied batch with recorded graph changes, when the user chooses Revert, then before the confirmation the drawing shows by name what the revert removes or restores, and the file list stays available.
- AC-064.22: Given a batch with no recorded graph changes, when the user chooses Revert, then the view lists the files and says that the graph drawing is not available.
- AC-064.23: Given an ingest apply that writes nodes and edges, when the batch is recorded, then the record lists each graph change with its ID, title, kind and change.

## Open questions

Default accepted by the product owner, Dec 16, 2026, for each item below that has a default.

- **Chosen domain.** Decided by the product owner on Dec 16, 2026, as built: the picked domain card has the tone unchanged and the badge "chosen". Only the assign edge has the tone added (AC-064.10, AC-059.12).
- **Notification change sets.** Which notifications record a change set? Default: every notification about a graph write, in the same shape as a batch's graph changes.
- **Batches recorded before phase 5.** Default: they show their files only (AC-064.22).
- **Large change sets.** A batch can touch many nodes. Default: draw the first change set in full and group the rest by type with a count. Measure on the first real vault.
- **FEAT-026 drift.** AC-026.10 and AC-026.11 describe a `graph` list that the code does not write. Phase 5 closes it. Until then, record it as drift, not as a deviation.

## Implementation note

Each phase is its own pull request.

- **Phase 1. New:** `studio/src/graph/change/`. **Changed:** `studio/src/views/review/ChangePanel.tsx`, `review/panel.ts` (builds a change set instead of the pair, fan and nodes layouts), `review/review.css` (removes those layout styles), `review/View.tsx` (hosts the detail panel), and the review tests.
- **Phase 2. Changed:** `studio/src/views/ingest/`, `engine/ingest/plan/`, `engine/api/ops/ingest.ts`.
- **Phase 3. Changed:** `studio/src/views/notifications/`, the notification writer in `engine/`, `engine/api/ops/workspace.ts`.
- **Phase 4. Changed:** only places outside `views/review/` that show a model proposal.
- **Phase 5. Changed:** `studio/src/views/ingest/` (batch history), `engine/ingest/batch/`, `engine/ingest/plan/batch.ts`, `engine/api/ops/ingest-batch.ts`.
- Phases 2 and 5 both change `studio/src/views/ingest/` and `engine/ingest/plan/`. Run them one after the other.
- **Consumed:** `studio/src/graph/flow/` and `studio/src/graph/detail/`, with only the three additions in *Phase 1 as built*.
- **Phase 1 as built:** phase 1 is done; phases 2 to 5 are open. Phase 1 added three backward-compatible parts to the shared module. The 2D canvas writes an edge's note on its line. A node card shows a host's text badge, so the picked domain shows "chosen" (AC-064.10). The shared detail panel has a state for a proposed node with no ID, with no action that needs an ID (AC-064.8).
