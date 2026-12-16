---
id: FEAT-062
title: Shared graph vocabulary, cards and 2D canvas
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [02, 04]
source: Product owner decisions, Dec 15, 2026 (chat, graph drawing workstream, D55); input architecture/analysis/configurable-views-and-dashboards.md
---

# FEAT-062 · Shared graph vocabulary, cards and 2D canvas

## Problem & outcome

The Studio draws the graph in four places, and each place has its own rules:

- The Graph explorer draws a sphere, a box or an octahedron for each node kind (FEAT-045).
- The Review queue draws CSS boxes with change tones in three fixed layouts (FEAT-059).
- The org chart draws SVG boxes and gives each type a chart color (FEAT-036).
- The viewpoint diagram draws hand-made SVG with a domain label (FEAT-037).

The same element looks different on each screen, and each new drawing starts again from nothing.

**Decision served.** On every graph, the user reads in seconds what an element is, whether it is planned, whether it changes, and how sure the graph is.

**Outcome.** One shared Studio module gives one visual vocabulary to both renderers (D55):

- a node and edge view model, with mappers from each caid read;
- theme tokens, a node card, an edge card and a legend;
- the common interaction rules;
- a 2D canvas on React Flow;
- a layout service on ELK.js.

The Graph explorer keeps 3d-force-graph and applies the same rules to its 3D objects and labels. FEAT-063 to FEAT-067 adopt the module. This spec builds no view of its own.

**Depends on:** none. Changes FEAT-045 and FEAT-054 (the 3D explorer adopts the tokens and shape rules).

## Data audit

This is what caid returns for one element today, in the explorer graph (`explorer-graph`), `GET /node/{id}`, `GET /review` node references, `domain-tree` and a viewpoint run.

| Field | Returned by | Mark | In the vocabulary |
| --- | --- | --- | --- |
| Title | All reads | Meaningful | Card title. The ID is the fallback |
| Type | Type name in all reads; `type_label` only on the `GET /node` node | Meaningful as a label | Type label, from the node or from the model's type label. The name is the fallback |
| Domain | Domain ID in all reads; the title only in `GET /model` | Meaningful as a title | Domain title as text. The ID is the fallback |
| Kind | Explorer graph, `GET /node`, review references; always "entity" in `domain-tree` and viewpoint runs | Meaningful for a note, a source or a working item | Shape |
| Layer | Most reads | Meaningful only for working | Working shape and label. No "core" text |
| State | All reads (`domain-tree` since FEAT-066) | Meaningful only for target | Dashed outline, and "target" in the accessible name |
| Status | Most reads | Meaningful when proposed, rejected, superseded, deprecated or archived | Text mark |
| Confidence | Edges in most reads; nodes in some | Meaningful where a decision uses it (02 principle 4) | Not on the card by default. The edge card shows it when the host view asks for it |
| ID | All reads | Fallback (02 principle 6) | Shown only when no title is known |
| Priority, use count, writer, timestamps | Some reads | Internal | Dropped |
| Change | Review items only | Meaningful in a change graph | Change tone |

## Scope

**In:**

- One shared module for graph drawing. Both renderers and every 2D view read it.
- A node view model: title, type label, domain, kind, layer, state, status, confidence, change tone, and the ID as fallback.
- An edge view model: relation name, vocabulary term, the two ends, layer, state, status, confidence and change tone.
- Mappers from each read in the audit to the view model. They use the model's type labels and domain titles from `GET /model`.
- Theme tokens: CSS custom properties built from VS Code theme variables (D34).
  - Surface, text, muted text, outline, focus and selection.
  - Four change tones (added, changed, removed or retired, unchanged), from the editor's added, modified and deleted colors (02 principle 2).
  - The one accent setting stays `studio.highlight_color`.
- Rules that never use color alone (AC-045.17):
  - kind by shape;
  - a target element by a dashed outline;
  - a proposed or target edge by a dashed line, from the edge's status or state;
  - a retired element by a text mark;
  - a change tone by a text badge as well as a color.
- The domain shows as text. A 2D card sets no domain color (AC-037.14).
- A node card and an edge card, each in a compact size and a full size. They show what the rules give and nothing more.
- A legend that names the shapes, outlines and tones from the same rules.
- Common interaction:
  - Hover names a node: title, type label and domain.
  - A click selects a node, highlights its direct neighbors and dims the rest (AC-045.16).
  - A click on the background, or Escape, clears the selection.
  - Focus moves between nodes from the keyboard, and Enter selects.
- A 2D canvas on React Flow that draws node cards and edge cards and can pan, zoom and fit.
  - The canvas is read-only by default.
  - A host view can let the user move nodes. Only the diagram editor does (FEAT-067).
- A layout service with ELK.js layered, mrtree and box layouts.
  - ELK.js loads only when a view needs one of its layouts.
  - It runs only in a web worker. No ELK.js runs on the main thread (D57).
  - Small fixed shapes (a pair, a fan, a row) use fixed layouts without ELK.js.
- The Graph explorer applies the same rules to its 3D objects: shape by kind, a dashed ring for a target element, a dashed line for a proposed or target edge, the same tokens and the same hover text.

**Out:**

- A view of its own.
- Replacing 3d-force-graph, or the explorer's own 2D mode (FEAT-054, D55).
- ECharts, matrix and heatmap view kinds (FEAT-068).
- Domain colors in 2D. The explorer keeps its color choices and legend (FEAT-054).
- New caid data.

## Acceptance criteria

- AC-062.1: Given a node from any read in the audit, when it maps to the view model, then its card shows the title, the type label and the domain title.
- AC-062.2: Given a read that sends only the type name, when the model has a label for that type, then the card shows the label.
- AC-062.3: Given a node whose domain the model does not name, when its card renders, then it shows the domain ID. A node with no domain shows "No domain".
- AC-062.4: Given a node with no title, when its card renders, then it shows the node ID.
- AC-062.5: Given an entity, a note, a source and a working item, when each renders as a 2D card or a 3D object, then each kind has its own shape, and the 2D and 3D legends name the shapes with the same words.
- AC-062.6: Given a target element, when it renders in 2D or 3D, then it has a dashed outline and its accessible name says "target".
- AC-062.7: Given a node card on a 2D canvas, when it renders, then no color on it comes from its domain or its type.
- AC-062.8: Given items that are added, changed, removed or retired, and unchanged, when they render with a change tone, then each tone uses the editor's added, modified, deleted or muted color and also shows a text badge.
- AC-062.9: Given a light, dark or high contrast theme, when the user changes the theme, then the cards, the edges and the 3D objects take the new colors without a reload.
- AC-062.10: Given the styles of the shared module, when they are read, then every color comes from a theme variable, and a hex value is only a fallback outside VS Code.
- AC-062.11: Given a current core edge below `confidence.trusted`, when the explorer or a 2D canvas draws it, then the line is solid. Only an edge with the status `proposed` or the state `target` has a dashed line. A working edge is not dashed because it is working (D53).
- AC-062.12: Given a node on a 2D canvas, when the user hovers it, then its title, type label and domain show.
- AC-062.13: Given a node on a 2D canvas, when the user clicks it, then the node and its direct neighbors stand out and the rest is dimmed. A click on the background, or Escape, clears the selection.
- AC-062.14: Given keyboard focus on a 2D canvas, when the user moves the focus to a node and presses Enter, then that node is selected as by a click.
- AC-062.15: Given a read-only 2D canvas, when the user drags a node, then no node moves.
- AC-062.16: Given a view that uses only fixed layouts, when it opens, then the webview does not load ELK.js.
- AC-062.17: Given a view that needs an ELK.js layout, when the layout runs, then it runs in a web worker, and the canvas still answers pointer and keyboard input.
- AC-062.18: Given a webview where the worker cannot start, when a layout runs, then no ELK.js runs on the main thread, and the canvas shows the nodes in a simple grid and says that the layout failed (D57).
- AC-062.19: Given a layout that fails, when the canvas renders, then it shows the nodes in a simple grid and says that the layout failed.
- AC-062.20: Given a legend beside a drawing, when it renders, then it names only the shapes, outlines and tones that the drawing uses.

> **Changed by FEAT-064.** A click on a node in a change graph opens the shared detail panel (AC-064.7). The neighborhood highlight (AC-062.13) stays the rule for a canvas that remains on screen.

## Open questions

Default accepted by the product owner, Dec 16, 2026, for each item below that has a default.

- **Card content per size.** Default: the compact card shows title, type label and domain. The full card adds the state mark, the status mark and the change badge.
- **2D shapes.** Default: an entity has a rounded rectangle, a note and a working item have square corners with their label, and a source has a diamond mark. The explorer keeps its sphere, box and octahedron.
- **Layout size budget.** Above how many nodes does a 2D view stop laying out and send the user to the Graph explorer? Default: measure on the first real workspace.
- **Worker and content security policy.** Decided by the product owner on Dec 15, 2026: the ELK.js worker is bundled inline as a blob, and the webview policy adds only `worker-src blob:`. The script policy does not change, and no worker loads from a remote source.
- **elkjs license.** Decided by the product owner on Dec 16, 2026 (D57, closes Q17): the vsix bundles elkjs (EPL-2.0) unchanged, as its own module. Examine the license again before a vsix is published. Since D61 CAI is published openly, and `studio/THIRD-PARTY-NOTICES.md` names elkjs.
- **Dashed edges.** Decided by the product owner on Dec 16, 2026, as built: a proposed edge and a target edge have a dashed line. A working edge is not dashed because it is working (AC-062.11).

## Implementation note

Files that this feature adds or changes. Parallel work on FEAT-063 to FEAT-067 starts after this feature merges.

- **New:** `studio/src/graph/`: the view model and mappers, the token CSS, `NodeCard`, `EdgeCard`, `Legend`, the interaction state, `flow/` (the 2D canvas), `layout/` (the ELK.js worker and the fixed layouts), and tests.
- **Changed:** `studio/src/views/graph-explorer/canvas/appearance.ts`, `canvas/GraphCanvas.tsx` (theme change), `graph.ts` (shared neighbors), `layouts/Legend.tsx`, `View.tsx` (hover text), `live/read.ts` (edge status from the status column, AC-062.11); `studio/src/host/html.ts` (worker source in the policy); `studio/vite.config.ts` (worker bundle).
- **Dependencies:** `@xyflow/react` and `elkjs` in `studio/package.json`, added by this feature. `layout/elk-layout.ts` lays out React Flow's flat nodes with ELK.js, with compound parents and partitions.
- **Not touched:** `studio/src/views/graph-explorer/panel/`, `studio/src/views/review/`, `studio/src/views/domains/`, `studio/src/views/viewpoints/`.
- **As built, layout:** ELK.js runs only in the inline worker (`layout/layout-worker.ts`), and the build has no main-thread ELK.js chunk (D57). When the worker cannot start or a layout fails, the service gives a grid, and the canvas says that the layout failed (AC-062.18, AC-062.19). Tests use `elkjs/lib/elk.bundled.js` as a stand-in for the worker.
- **Added later, backward-compatible:** an edge note on the line, and a host's text badge on the node card, such as "chosen" (FEAT-064). A card that is a choice says if it is pressed. On the 2D canvas, an edge with a change tone also has the tone as text on its line (AC-062.8).

> **Changed by FEAT-070 (D60).** The explorer does not treat a missing confidence as 1; an unrated edge is drawn as unrated, and the low-confidence colour uses `minimum_confidence.explorer` (AC-062.11).

> **Changed by FEAT-071.** A source card, its hover text and its accessible name show its source kind (`Source · dashboard`) instead of a type and a domain. Other nodes with no domain still show "No domain".
