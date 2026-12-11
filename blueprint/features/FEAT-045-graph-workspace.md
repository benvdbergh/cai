---
id: FEAT-045
title: Graph explorer
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-09
docs: [01, 02, 05, 06]
source: Phase 3 task "Graph explorer" (07); the workspace wizard was dropped by D50
---

# FEAT-045 · Graph explorer

## Problem and outcome

The maintainer browses the neighborhood of one node.
The Graph explorer is a neighborhood browser.
It is not a saved viewpoint.
Workspace switching is a QuickPick (FEAT-041), and the workspace wizard was dropped (D50).

## Scope

**In:**

1. Show the neighborhood of one node from fixture data.
2. Filter by type, domain, layer, relation, minimum confidence, and as-of date.
3. Show the notes and the sources of the selected node.
4. Open a note path, copy a core ID, and show a path between two nodes.
5. Use core IDs in the form `XYZ-a1b2c3d4-e5f6`.

**Out:**

1. A saved viewpoint and the diagram editor.
2. A graph export.
3. `POST /graph/traverse`.
4. A new engine route.
5. A Workspace view or wizard (D50).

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

## Open questions

1. Live neighborhood reads wait for `POST /graph/traverse`; `GET /node/{id}` returns one hop.
2. Search refuses `as_of` until that route exists.
