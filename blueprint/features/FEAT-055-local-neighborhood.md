---
id: FEAT-055
title: Graph explorer local neighborhood
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-11
docs: [02]
source: Graph explorer design review, Dec 11, 2026 (design/studio/CAI Studio.html)
---

# FEAT-055 · Graph explorer local neighborhood

## Problem & outcome

The user often cares about one node and what is near it. The local view hides the rest.
Builds on FEAT-045.

## Scope

**In:**

- A switch between the whole graph and the local view around the selected node.
- A depth control.
- Opening the explorer on a node from another view (a note, a Completeness result) starts in the local view.

**Out:**

- Several start nodes.

## Acceptance criteria

- AC-055.1: Given a selected node, when the user switches to the local view, then only nodes within the depth show, fitted to the view.
- AC-055.2: Given the local view, when the depth changes, then the shown nodes change to match.
- AC-055.3: Given the local view, when the filters hide an edge, then nodes reachable only through it are absent.
- AC-055.4: Given another view that opens a node in the explorer, when the explorer opens, then it shows that node's local view with the node selected.
- AC-055.5: Given the local view, when the user returns to the whole graph, then the selection stays.

> **Changed by FEAT-063 and FEAT-065.** Completeness offers Open in Graph explorer through the shared detail panel. The neighborhood snippet offers it in the Review item panel and in the shared detail panel outside the explorer. Each one opens the explorer's local view (AC-055.4). The explorer keeps Local view. Other views adopt the panel in their own specs.

## Open questions

- **Depth range and default.** Default: 1 to 4, starting at 2.
