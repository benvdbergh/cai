---
id: FEAT-067
title: Viewpoint layouts and diagram editor on the shared 2D canvas
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [02]
source: Product owner decisions, Dec 15, 2026 (chat, graph drawing workstream, D55)
---

# FEAT-067 · Viewpoint layouts and diagram editor on the shared 2D canvas

## Problem & outcome

The Viewpoints view (FEAT-037) draws its tree, graph and diagram layouts by hand:

- The graph layout is an SVG of fixed size (640 by 320).
- The diagram places one column per domain with fixed box sizes, and draws its lines as hand-made SVG.
- The elements do not use the cards of other views, the lines carry no relation label, and a selection highlights nothing.

**Decisions served.**

- Viewpoint: "Does this view answer the stakeholder's question?"
- Diagram editor: "Is this the change to the model that I want to stage and apply?"

**Outcome.** The tree, graph and diagram layouts draw on the 2D canvas of FEAT-062, with node and edge cards and ELK.js layouts:

- The tree uses mrtree.
- The graph uses the layered layout.
- The diagram uses the layered layout with one partition per domain, which gives one column per domain (02).

The diagram editor uses the canvas's move and connect features. Every FEAT-037 criterion holds:

- Only moved positions are saved.
- Relations come from the catalog.
- A target element has a dashed outline.
- A write shows its diff first.

A selected element opens the shared detail panel (FEAT-063). The list, matrix and heatmap layouts do not change.

**Depends on:** FEAT-062 and FEAT-063. Changes FEAT-037.

## Data audit

| Read | Fields | Mark |
| --- | --- | --- |
| Viewpoint run nodes | ID, name, type name, domain ID, parent, state, layer, status, numeric properties | Name, type, domain and state are meaningful. Type label and domain title come from `GET /model`. The ID is the fallback |
| Viewpoint run edges | from, to, relation, state | Meaningful. No confidence. The viewpoint does not need it, so the card does not show it |
| Catalog | from type, to type, relation, term | Meaningful for connect (AC-037.16) |
| Viewpoint `positions` | One x, y pair for each moved node | Meaningful. Stored in the coordinates of today's editor |

## Scope

**In:**

- Tree, graph and diagram layouts on the 2D canvas with FEAT-062 node and edge cards, fitted to the view.
- ELK.js layouts: mrtree for the tree, layered for the graph, and layered with one partition per domain for the diagram, in the model's domain order.
- A position that the user set by hand wins over the automatic layout (02).
- The diagram editor on the canvas: select and move, add, connect by a drag from one card to another, rename, retire, auto layout and save.
- A staged add, rename or retire carries its FEAT-062 change tone until it is applied.
- Keyboard moves: an arrow key moves the selected diagram element and counts as a moved position.
- FEAT-062 hover and selection, and the shared detail panel for a selected element, with Open in Graph explorer.
- Positions that the earlier editor saved keep the element in the same place relative to the others.

**Out:**

- The list, matrix and heatmap layouts (FEAT-068 may move them to ECharts).
- Nesting by grouping (a parent box around its children). That is a FEAT-068 view kind.
- Image export of a diagram (07 · Q12).
- Drawing by agents.
- New viewpoint fields (03).

## Acceptance criteria

- AC-067.1: Given a viewpoint with the tree layout, when it renders, then node cards show on the 2D canvas with parents above children, laid out by ELK.js.
- AC-067.2: Given a viewpoint with the graph layout, when it renders, then node and edge cards show the whole scope fitted to the view, at any scope size.
- AC-067.3: Given a viewpoint with the diagram layout and no moved positions, when it renders, then each domain's elements share one column, in the model's domain order.
- AC-067.4: Given one diagram element moved by drag, when the user saves the diagram, then the diff lists only that position (AC-037.19).
- AC-067.5: Given moved positions, when the user chooses Auto layout, then the positions clear and ELK.js lays out the diagram again (AC-037.20).
- AC-067.6: Given two elements whose types have a catalog relation, when the user drags a connection from one card to the other, then the view offers that relation and its term (AC-037.16). With no catalog relation, it offers Propose model change (AC-037.17).
- AC-067.7: Given a staged add, rename or retire, when the diagram renders, then the element has its FEAT-062 change tone and text badge until it is applied.
- AC-067.8: Given a staged diagram edit, when the user chooses Apply to model, then the pending diff shows first and stays open until the user confirms (AC-037.18).
- AC-067.9: Given a target element, when the diagram renders, then it has a dashed outline (AC-037.15).
- AC-067.10: Given a diagram element, when it renders, then it shows the type label, the name and the domain as text, and sets no domain color (AC-037.13, AC-037.14).
- AC-067.11: Given a stored position for a missing node, when the diagram renders, then the view lists that node's ID and draws no card for it (AC-037.30, AC-037.31).
- AC-067.12: Given an element, when the user clicks it, then the FEAT-062 selection highlight applies and the shared detail panel shows it. A staged element with no ID yet shows its staged values.
- AC-067.13: Given the tree or graph layout, when the user drags an element, then nothing moves and nothing is staged.
- AC-067.14: Given a selected diagram element, when the user presses an arrow key, then the element moves, and a save lists its new position.
- AC-067.15: Given positions that the earlier editor saved, when the diagram opens, then each element keeps the same place relative to the other elements.
- AC-067.16: Given the list, matrix or heatmap layout, when it renders, then it shows the same content as before this feature.
- AC-067.17: Given caid is down, when the view loads, then the fixture viewpoint shows and no viewpoint route is called (AC-037.21, AC-037.22).

## Open questions

Default accepted by the product owner, Dec 16, 2026, for each item below that has a default.

- **Position coordinates.** Keep today's coordinates in the file, or change to the canvas's coordinates with a one-time conversion? Default: keep today's coordinates, so that saved files do not change.
- **Edge routing in the diagram.** Default: orthogonal routing from ELK.js, with the relation name on the line.
- **Rename of a saved viewpoint.** This stays the FEAT-037 open question.

## Implementation note

- **Changed:** `studio/src/views/viewpoints/View.tsx` (the `Tree`, `Graph` and diagram parts move to new files under `studio/src/views/viewpoints/layouts/` on `studio/src/graph/flow/`), `viewpoints/model.ts` (position mapping), `viewpoints/types.ts` (fixed box sizes removed), `viewpoints/viewpoints.css`, and the viewpoints tests.
- **Added to the 2D canvas, backward-compatible:** host positions that win over the layout, one column per partition (ELK.js layered partitions, laid out without the edges so that each domain stays in one column), connect handles, orthogonal edge paths, and arrow-key moves on a draggable canvas.
- **Edge routing as built:** the diagram draws orthogonal paths from React Flow, because the column layout leaves the edges out of ELK.js.
- **Not touched:** `studio/src/views/graph-explorer/save/`, `studio/src/views/domains/`, `studio/src/views/review/`, the engine.
