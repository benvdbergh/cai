---
id: FEAT-043
title: Front matter view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [02, 03]
source: Phase 3 task "Front matter view" (07 · Phase 3 — Studio v1)
---

# FEAT-043 · Front matter view

## Problem & outcome

The Studio has no Front matter view. The view shows validity by tier and by node type. The view lists each problem with its field and its rule. A quick fix shows a diff before a write.

## Scope

**In:** The Front matter screen. Tier 0 and Tier 1 counts. A band for each node type. The problem list. Quick fixes for a missing field and a bad prefix. A diff before Apply fix. A jump that opens the note.

**Out:** A write to a vault file. An engine route. A domain field. A typed edge edit. The Problems panel. The commit gate.

## Behavior

1. Show Tier 1 as the count of valid entity notes over all entity notes.
2. Report Tier 0 notes as a separate count. A Tier 0 note is never an error.
3. Do not list a hub note as an error.
4. Set each band from the Front matter validity check. A share below 85 percent is fail. A share below 95 percent is warn. Any other share is ok.
5. List each node type with its prefix, note count, valid count, and band.
6. List each problem with its level, file, field, and rule.
7. Name each enforced folder. State that Tier 1 errors block only in those folders.
8. Offer Add missing field when a required field is absent.
9. Offer Fix prefix when the entity_id prefix does not match the type.
10. Show the diff when the user chooses a quick fix. Show Apply fix only with that diff.
11. Put the old id in aliases on a prefix fix. Do not write a vault file.
12. Do not offer a quick fix for a duplicate id. Do not offer one for a dangling id.
13. Do not offer a quick fix for a legacy key. Do not offer one for an unknown key.
14. Do not offer an edge edit. An unknown key stays a warning.
15. Open the note in the view. Show title, note_kind, status, summary, entity_id, related_entity_ids, and source_refs.
16. Do not show a domain field. Do not show a typed edge.
17. Show a loading state while the report loads.
18. Show an empty state when the report has no notes.
19. Show an error state when the load fails. Offer a retry.
20. Use the fixture when the operation registry has no front matter route.
21. Show the status "No front matter problems left" when the problem list is empty.

## Acceptance criteria

- AC-043.1: Given the fixture, when the view opens, then it shows the Tier 1 count, the Tier 0 count, and the words "Never an error".
- AC-043.2: Given the fixture types, when the view opens, then the bands read ok, warn, and fail.
- AC-043.3: Given a missing summary, when the user chooses Add missing field, then the view shows a diff that adds summary before Apply fix.
- AC-043.4: Given a bad prefix, when the user chooses Fix prefix, then the diff shows a core id of the form XYZ-a1b2c3d4-e5f6 and the old id as an alias.
- AC-043.5: Given a shown diff, when the user chooses Apply fix, then the view states that nothing was written to the vault.
- AC-043.6: Given a problem with no quick fix, when the view opens, then that row offers only Open the note.
- AC-043.7: Given the fixture note, when the user opens it, then the note lists the seven front matter fields and no domain field.
- AC-043.8: Given a failed load, when the view opens, then it shows an error state and a retry action.
- AC-043.9: Given an empty report, when the view opens, then it shows an empty state.
- AC-043.10: Given a pending load, when the view opens, then it shows a loading state.
- AC-043.11: Given a hub note, when the view opens, then the view says that a hub note needs no entity link.
- AC-043.12: Given an enforced folder, when the view opens, then the view names the folder and says errors block only there.
- AC-043.13: Given notes and no problems, when the view opens, then the view shows "No front matter problems left".

## Open questions

- The operation registry has no front matter route. The view reads a fixture.
- Apply fix does not write the vault. A later route must write the file after the diff.
- The Problems panel is a separate host task. This view does not register diagnostics.
- The fixture skips a status warning and a stale last_modified warning. The list can show them when a report includes them.

## Implementation notes

Code lives in `studio/src/views/front-matter/`. Tests live in `View.test.tsx`. The spec stays proposed.
