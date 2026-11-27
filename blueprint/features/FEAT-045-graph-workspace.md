---
id: FEAT-045
title: Graph explorer and Workspace wizard
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 02, 05, 06]
source: Phase 3 task "Graph explorer and Workspace wizard" (07 · Phase 3)
---

# FEAT-045 · Graph explorer and Workspace wizard

## Problem and outcome

The maintainer browses the neighborhood of one node.
The Graph explorer is a neighborhood browser.
It is not a saved viewpoint.
The same person walks workspace setup in the Studio.
The wizard shows a diff before a write.
This task does not write a workspace.
Recovery is backup and restore.
The wizard does not export the graph.

## Scope

**In:**

1. Show the neighborhood of one node from fixture data.
2. Filter by type, domain, layer, relation, minimum confidence, and as-of date.
3. Show the notes and the sources of the selected node.
4. Open a note path, copy a core ID, and show a path between two nodes.
5. Use core IDs in the form `XYZ-a1b2c3d4-e5f6`.
6. Show the active workspace and the actions switch, create, archive, and wipe.
7. Walk Create, Connect, Model, Ingest, Build, and Work.
8. Show the restore prompt.
9. Show a diff before a write and leave the workspace list unchanged.

**Out:**

1. A saved viewpoint and the diagram editor.
2. A write of a workspace folder, `workspace.yaml`, or a Git repository.
3. A graph export.
4. A restore run.
5. `POST /graph/traverse` and `POST /workspace/activate`.
6. A new engine route.

## Behavior

1. Open the Graph explorer on one fixture node.
2. Show the node, its edges, its notes, and its sources.
3. State that this view is not a saved viewpoint.
4. Filter the neighborhood by type, domain, layer, relation, minimum confidence, and as-of date.
5. Copy the core ID.
6. Show the note path when the user opens the note.
7. Show the edges on a path between two nodes.
8. Say that no path matches when the filters block the path.
9. Show an empty state when no edge matches.
10. Show a loading state while the neighborhood waits.
11. Show an error state with a retry when the load fails.
12. Do not call caid for this neighborhood. `POST /graph/traverse` does not exist.
13. Open the Workspace view on the fixture list.
14. Mark one workspace active.
15. Offer switch, create, archive, and wipe.
16. Ask for a name before the wizard advances.
17. Walk the six setup steps in order.
18. Do not export the graph.
19. Do not run a restore.
20. Show the restore prompt. Name `cai restore`.
21. Do not write the workspace.
22. Show a diff before create, switch, archive, or wipe.
23. Leave the workspace list unchanged after the diff.

## Acceptance criteria

- AC-045.1: Given the Graph explorer, when the load finishes, then it shows one neighborhood and says it is not a saved viewpoint.
- AC-045.2: Given the neighborhood, when the user filters by type, domain, layer, relation, confidence, or date, then only matching edges remain.
- AC-045.3: Given a selected node, when the neighborhood is shown, then the view lists its notes and its sources.
- AC-045.4: Given a selected node, when the user copies the node ID, then the view reports that core ID.
- AC-045.5: Given two linked nodes, when the user asks for a path, then the view lists the edges on that path.
- AC-045.6: Given a blocked path, when the user asks for it, then the view says that no path matches.
- AC-045.7: Given a core node, when the explorer shows it, then the ID has a prefix, eight hex digits, and four hex digits.
- AC-045.8: Given filters that match no edge, when the list renders, then the view shows an empty state.
- AC-045.9: Given a neighborhood load, when the load is not finished, then the view shows a loading state.
- AC-045.10: Given a failed neighborhood load, when the error shows, then the view offers a retry.
- AC-045.11: Given a node with a note, when the user opens the note, then the view shows the note path.
- AC-045.12: Given the Workspace view, when the load finishes, then it shows the active workspace, switch, create, archive, and wipe.
- AC-045.13: Given an empty name, when the user chooses Next, then the wizard asks for a name and stays put.
- AC-045.14: Given a workspace name, when the user advances, then the steps are Create, Connect, Model, Ingest, Build, and Work.
- AC-045.15: Given the Workspace view, when it is shown, then it shows the restore prompt and no graph export.
- AC-045.16: Given a create, switch, archive, or wipe, when the user requests it, then a diff shows and the list stays.
- AC-045.17: Given a workspace load, when the load is not finished, then the view shows a loading state.
- AC-045.18: Given a failed workspace load, when the error shows, then the view offers a retry.

## Open questions

1. Live neighborhood reads wait for `POST /graph/traverse`.
2. Search refuses `as_of` until that route exists.
3. This task uses a fixture.
4. `GET /node/{id}` returns one hop.
5. A path can use more than one hop.
6. This task does not call that route.
7. `GET /workspace` returns only the active workspace.
8. The API has no list, switch, create, archive, or wipe route.
9. The `cai workspace` command is still planned.
10. Retire is archive and wipe on this view.
11. Retire is not a wizard step.
12. Open note shows the note path.
13. This view does not open an editor tab.
14. Documents 01 and 07 do not list this feature yet.
15. This task does not change those documents.
