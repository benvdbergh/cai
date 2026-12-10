---
id: FEAT-040
title: Working memory view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 02, 05]
source: Phase 3 task "Working memory view" (07)
---

# FEAT-040 · Working memory view

## Problem & outcome

The user keeps free-form knowledge in the working layer.
An agent writes that knowledge with `remember`.
The user promotes a working item when it proves to be an entity.
The Studio has no screen for this layer.
This view lists working nodes and working edges by priority.
The header shows the autonomy level for promotion.
The user can add an item, promote an item, or merge an item.

## Scope

**In:**

- The Working memory screen.
- The autonomy level for promotion in the header, from `GET /working`.
- The level is `auto`, `notify`, `propose`, or `blocked`.
- Working nodes with rank, priority, evidence, last seen, and use count.
- Working edges with a free-text relation.
- The list from `GET /working`.
- Add item with `POST /working`.
- Archive with `POST /working/{id}/archive`.
- Promote and merge with `POST /working/{id}/promote`.
- Fixture rows when caid is down.
- A preference as a working node with the label `preference`.
- An unused item stays in the list.

**Out:**

- A pinned file for preferences.
- A change to FEAT-012.
- `GET /settings`. The promotion level comes with the list.
- Automatic expiry of a working item.

## Acceptance criteria

- AC-040.1: Given caid is down, when the view opens, then fixture items show rank, priority, evidence, last seen, use count, and level propose.
- AC-040.2: Given the header, when the view shows the promotion level, then the level is auto, notify, propose, or blocked.
- AC-040.3: Given the header, when the view opens, then it does not show Off, Propose, or Auto.
- AC-040.4: Given a preference with use count 0, when the view opens, then that item stays and the view has no Delete control.
- AC-040.5: Given the fixture, when the view opens, then a working edge shows a free-text relation and core ID `APP-a1b2c3d4-e5f6`.
- AC-040.6: Given the fixture, when the user adds an item, then the list shows it and the unused preference stays.
- AC-040.7: Given caid is up, when the user adds an item, then the view calls `POST /working`.
- AC-040.8: Given a working item, when the user promotes it, then the view calls `POST /working/{id}/promote` with type and confidence.
- AC-040.9: Given a working item, when the user merges it, then the view calls `POST /working/{id}/promote` with `merge_into`.
- AC-040.10: Given a load in progress, when the view waits, then it shows LoadingState.
- AC-040.11: Given a failed call while caid is up, when the view opens, then it shows ErrorState.
- AC-040.12: Given caid is up and no items, when the view opens, then it shows EmptyState.
- AC-040.13: Given the unused preference, when the user archives another item, then the preference stays.
- AC-040.14: Given caid is up, when the user chooses Archive, then the view calls `POST /working/{id}/archive` and the item leaves the list.

## Open questions

Proposed defaults, used by the view unless the product owner decides otherwise:

- With caid down, the header shows `propose`.
- Archived items leave the list; `include_archived` brings them back. Nothing expires.
- The Studio host forwards each call to the session in `.state/caid.json`. The preview still calls `127.0.0.1:7421` when no host is present.
