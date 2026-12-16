---
id: FEAT-045
title: Graph explorer
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-11
docs: [01, 02]
source: Graph explorer design review, Dec 11, 2026 (design/studio/CAI Studio.html)
---

# FEAT-045 · Graph explorer

## Problem & outcome

A filtered list of one node's neighbors does not show the shape of the graph. Pre-defined, filtered views already belong to viewpoints and domain dashboards.
The Graph explorer shows the graph itself in 3D. The user moves through it and picks nodes. It is a place to look around, not a saved view.

This is the base feature: the canvas, the camera, what a node and an edge look like, and selection. The rest of the explorer is split off:

| Spec | Adds |
| --- | --- |
| FEAT-051 | The read from caid that feeds the explorer with live data |
| FEAT-052 | Filters and search |
| FEAT-053 | The node detail panel |
| FEAT-054 | Layouts (3D, domain layers, 2D) and display settings |
| FEAT-055 | The local neighborhood |
| FEAT-056 | Path and impact highlighting |
| FEAT-057 | Saving the filters as a viewpoint |

FEAT-045 comes first and works on sample data. The others build on it.

## Scope

**In:**

- The whole graph in one 3D view: by default core, baseline, entity nodes and their edges, plus working items.
- Camera: orbit, pan, zoom, fit, and an optional slow auto-orbit. Each also has a button.
- Nodes show their domain and their number of edges. Kind and state show by shape and outline, not by color alone.
- Hover names a node. A click selects it and highlights it with its direct neighbors.
- Loading, empty and error states (FEAT-047), and the sample data label (02).

**Out:**

- Editing the graph. The diagram editor stays with viewpoints (FEAT-037).
- Saved layouts or node positions, and image or graph export.
- Virtual reality.

## Acceptance criteria

- AC-045.7: Given a core node, when the explorer shows it, then the ID has a prefix, eight hex digits, and four hex digits.
- AC-045.12: Given the Graph explorer, when the load finishes, then the main area shows the graph as nodes and edges in three dimensions.
- AC-045.13: Given the graph, when the user orbits, pans or zooms with the pointer, then the view follows and no node data changes.
- AC-045.14: Given the graph, when the user uses the camera buttons from the keyboard, then the view rotates, zooms or fits.
- AC-045.15: Given a node, when the user hovers it, then its ID, title and type show.
- AC-045.16: Given a node, when the user selects it, then the node and its direct neighbors stand out and the rest is dimmed.
- AC-045.17: Given a target element or a non-entity node, when it renders, then outline or shape tells it apart without color.
- AC-045.18: Given a load that has not finished, when the view renders, then it shows a loading state.
- AC-045.19: Given a failed load, when the view renders, then it shows an error state that offers a retry.
- AC-045.20: Given a graph with no nodes, when the view renders, then it shows an empty state.
- AC-045.21: Given sample data, when the view renders, then it says so.

## Retired criteria

These described the list-based neighborhood browser. Their numbers are not reused, and no test cites them since the view was rebuilt in 3D.

| Retired | Replaced by |
| --- | --- |
| AC-045.1 | AC-045.12 |
| AC-045.2, AC-045.8 | FEAT-052 |
| AC-045.3, AC-045.4, AC-045.11 | FEAT-053 |
| AC-045.5, AC-045.6 | FEAT-056 |
| AC-045.9, AC-045.10 | AC-045.18, AC-045.19 |

> **Changed by FEAT-062 and FEAT-063 (D55).** The explorer uses the shared graph vocabulary: the same shapes, outlines, tokens and hover text as every 2D drawing. AC-045.15 to AC-045.17 still hold. The explorer draws an edge as proposed only from its status, not from a low confidence (AC-062.11). The shared detail panel replaces the explorer's own panel. D55 decides the rendering library: 3d-force-graph stays, and Q15 is closed.

## Open questions

Each default applies until the product owner decides.

- **Rendering library** (07 · Q15). Default: `3d-force-graph` (Three.js, MIT), bundled into the extension because the webview loads no remote scripts. Alternative: Reagraph. Cytoscape.js was considered and offers no 3D view.
- **Size limit.** How large a graph must stay usable? Default: measure on the first real workspace; above the limit, open in the local view (FEAT-055).
- **Accessibility.** A 3D canvas cannot be read by a screen reader. Default: search (FEAT-052) and the detail panel (FEAT-053) are the keyboard and screen reader path through the graph.
