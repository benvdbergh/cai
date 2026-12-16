---
id: FEAT-053
title: Graph explorer node detail panel
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-11
docs: [02]
source: Graph explorer design review, Dec 11, 2026 (design/studio/CAI Studio.html)
---

# FEAT-053 · Graph explorer node detail panel

## Problem & outcome

A node in the graph shows little by itself. A side panel answers what it is, what it connects to and where its detail lives.
Builds on FEAT-045.

## Scope

**In:**

- A side panel for the selected node: ID, title, type, domain, layer, state, status, evidence.
- Its edges grouped by direction and relation, each with the linked node and the confidence.
- Its notes and sources.
- Moving to a linked node, and back.
- Open note, copy ID, and the entry points for local view (FEAT-055), path and impact (FEAT-056).

**Out:**

- Editing the node or its edges.
- Showing note bodies; the note opens in the editor.

## Acceptance criteria

- AC-053.1: Given a selected node, when the panel shows, then it lists the node's properties, edges, notes and sources.
- AC-053.2: Given an edge in the panel, when the user activates it, then the linked node becomes the selection.
- AC-053.3: Given an edge in the panel, when the user hovers it, then the linked node stands out in the graph.
- AC-053.4: Given a move to a linked node, when the user goes back, then the previous node is selected.
- AC-053.5: Given a selected node, when the user copies the ID, then the view reports that ID.
- AC-053.6: Given a node with a note, when the user opens it, then the note opens in the editor.
- AC-053.7: Given a node with no note or no source, when the panel shows, then it says so.
- AC-053.8: Given an open panel, when the user closes it, then nothing is selected and the graph takes the space.

> **Changed by FEAT-063.** A shared detail panel replaces this explorer-only panel. FEAT-063 hosts it in the Graph explorer and in Completeness. The node ID is no longer a shown field: Copy ID reports it, and the panel shows it only when the node has no title or caid does not find it. All criteria above still hold in the explorer. AC-053.3 and AC-053.8 stay with the explorer. FEAT-063 lists where each criterion now lives.

## Open questions

- **Filtered edges.** Does the panel list edges the filters hide? Default: no, it follows the filters.
