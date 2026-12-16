---
id: FEAT-063
title: Shared detail panel for nodes and edges
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [02, 05]
source: Product owner decisions, Dec 15, 2026 (chat, graph drawing workstream, D55)
---

# FEAT-063 · Shared detail panel for nodes and edges

## Problem & outcome

Only the Graph explorer has a node detail panel (FEAT-053), and it reads only the explorer's state. Other views use other panels:

- The org chart has its own unit panel.
- The Review queue shows each named node as a box with no way to read more.
- The viewpoint editor has a selection side panel.
- Completeness jumps straight to the Graph explorer.

The user must learn four panels. Outside the explorer, they cannot follow a linked node, and no view shows the detail of an edge.

**Decision served.** "What is this element, what does it connect to, where does its detail live, and where do I look next?"

**Outcome.** One detail panel for a node and for an edge. The Graph explorer, domain dashboards, viewpoints, the Review queue and Completeness all use it. It replaces the explorer-only panel.

- The move to a linked node, and Back, stay as in FEAT-053.
- Every node offers Open in Graph explorer, which opens the local view (AC-055.4), and Open note.

**Depends on:** FEAT-062. This feature adopts the panel in the Graph explorer and in Completeness. Domain dashboards (FEAT-066), viewpoints (FEAT-067) and the Review queue (FEAT-064) adopt it in their own specs.

## Data audit

`GET /node/{id}` today:

| Field | Mark | In the panel |
| --- | --- | --- |
| `node.title`, `node.type_label` | Meaningful | Heading and type label |
| `node.type` | A name, not a label | Fallback for the type label |
| `node.domain` | An ID without a name | Domain title from `GET /model`. The ID is the fallback |
| `node.summary` | Meaningful. The explorer panel does not show it today | Shown when present |
| `node.state`, `node.status` | Meaningful only for target, or when the status is not active | Text marks |
| `node.layer` | Meaningful only for working | Working mark |
| `node.confidence` | Meaningful (02 principle 4) | Shown once |
| `node.evidence` | Paths. The count is meaningful | Evidence count |
| `notes` (title, path, role) | Meaningful | Notes list, primary first |
| `sources` (title, kind, locator) | Meaningful | Sources list |
| `edges` (type, direction, state, confidence, status) | Meaningful | Edge rows, grouped by direction and relation |
| `edges.flagged` | Repeats the confidence in an internal word | Dropped. The confidence stays |
| `edges.node` (ID, kind, layer, type name, title, domain ID) | No type label and no state | Gap: caid adds both |
| Vocabulary term of an edge | Not on the edge | From `GET /model` |
| Evidence, valid from and proposer of one edge | No route returns them | Gap: caid adds evidence and valid from |
| Priority, use count, last seen, writer, aliases | Internal | Dropped |

## Scope

**In:**

- A shared panel in `studio/src/graph/detail/` with a node detail and an edge detail.
- The node detail shows:
  - title, type label, domain and summary;
  - state and status marks, confidence and an evidence count;
  - edges grouped by direction and relation, each row an edge card with the node at the other end;
  - notes and sources.
- The edge detail shows:
  - the relation name and how its vocabulary term reads, such as "is part of" (03);
  - both ends as node cards;
  - state, status, confidence, evidence and valid from.
- Actions: Open in Graph explorer, Open note, Copy ID, Back and Close.
  - Open in Graph explorer opens the local view with the node selected (AC-055.4).
  - Open note opens the primary note. With several notes and no primary, the user picks one.
  - In the explorer, the host entries Local view, Path and Impact (FEAT-055, FEAT-056) replace Open in Graph explorer.
- The data source depends on the host view:
  - In the explorer, the panel reads the explorer's graph, and the edges follow the filters (FEAT-053 default). On live data it also reads the summary from `GET /node/{id}`.
  - In every other view, the panel reads `GET /node/{id}` and `GET /model`.
- caid data to add: each edge in `GET /node/{id}` carries its evidence and `valid_from`, and the type label and state of the node at its other end.
- A keyboard and screen reader path: every edge row, linked node and action is a named button (FEAT-045 accessibility default).
- Loading and error states (FEAT-047).
- Adoption in the Graph explorer, which replaces its panel, and in Completeness: a failing node opens in the panel before the jump to the explorer.

**Out:**

- Editing the node or its edges.
- Note bodies. The note opens in the editor.
- A neighborhood drawing in the panel (FEAT-065).
- A new caid route.
- Adoption in domain dashboards, viewpoints and the Review queue (FEAT-066, FEAT-067, FEAT-064).

## Acceptance criteria

- AC-063.1: Given a selected node in any host view, when the panel shows, then it shows the title, type label, domain, summary, edges, notes and sources.
- AC-063.2: Given a target element or a node with the status deprecated or archived, when the panel shows, then it says "target" or the status in text.
- AC-063.3: Given an edge row, when the user activates the node at its other end, then the panel shows that node, and a host view that draws the node selects it.
- AC-063.4: Given a move to a linked node, when the user chooses Back, then the panel shows the previous node.
- AC-063.5: Given an edge row, when the user opens the edge's details, then the panel shows the relation, how its vocabulary term reads, both ends, state, confidence and evidence.
- AC-063.6: Given an edge whose relation has no vocabulary term, when the edge detail shows, then it shows the relation name and says that the relation is unmapped.
- AC-063.7: Given a node in a view other than the explorer, when the user chooses Open in Graph explorer, then the explorer opens in the local view with that node selected.
- AC-063.8: Given the panel inside the explorer, when it shows, then it offers Local view, Path and Impact, and not Open in Graph explorer.
- AC-063.9: Given a node with a primary note, when the user chooses Open note, then that note opens in the editor. Given several notes and no primary, the user picks the note first.
- AC-063.10: Given a node with no note or no source, when the panel shows, then it says so.
- AC-063.11: Given a node, when the user chooses Copy ID, then the view reports the copied ID.
- AC-063.12: Given a node that caid does not find, when the panel loads it, then it shows the ID and says that the node is not in the graph.
- AC-063.13: Given an edge whose other end has no type label from caid, when the row renders, then it shows the model's label for the type, or else the type name.
- AC-063.14: Given a live caid, when the edge detail shows, then it shows the evidence and the valid-from date from `GET /node/{id}`. Given a caid that sends neither, it says that the evidence is not available.
- AC-063.15: Given a node with edges, when caid answers `GET /node/{id}`, then each edge carries its evidence and `valid_from`, and the type label and state of the node at its other end.
- AC-063.16: Given only a keyboard, when the user moves through the panel, then every edge row, linked node and action is reachable and has an accessible name.
- AC-063.17: Given a load that has not finished, or that failed, when the panel renders, then it shows LoadingState, or ErrorState with a retry.
- AC-063.18: Given Completeness, when the user activates a failing node, then the panel shows that node and offers Open in Graph explorer.
- AC-063.19: Given a view with a drawing, when the user hovers an edge row, then the linked node stands out in the drawing (AC-053.3). Given a view without a drawing, nothing else changes.
- AC-063.20: Given the explorer, when it uses the shared panel, then AC-053.1 to AC-053.8 still hold.

## FEAT-053 criteria

Every FEAT-053 criterion keeps its number and still holds in the explorer.

| Criterion | Where it lives after this feature |
| --- | --- |
| AC-053.1, AC-053.2, AC-053.4, AC-053.5, AC-053.6, AC-053.7 | Moves to the shared panel. AC-063.1, AC-063.3, AC-063.4, AC-063.11, AC-063.9 and AC-063.10 make them true in every host view |
| AC-053.3 | Stays with the host view that draws the graph (AC-063.19) |
| AC-053.8 | Stays with the explorer. The panel offers Close, and the explorer clears the selection and gives the graph the space |

## Open questions

Default accepted by the product owner, Dec 16, 2026, for each item below that has a default.

- **Panel or second column.** In a view that already has a right panel (the Review item panel, the viewpoint side panel), does the node detail replace that panel or open beside it? Default: it replaces it, and Back returns to the item.
- **Edge read.** Extend `GET /node/{id}`, or add `GET /edge/{id}`? Default: extend `GET /node/{id}`, so no route is added (G5).
- **Edges outside the explorer.** Default: the panel lists what caid's default read returns: baseline and core. A host view that shows target or working items asks caid for them.
- **Entity dashboards.** FEAT-068 may add Open dashboard for a node whose type has an entity dashboard. Not in this feature.

## Implementation note

- **New:** `studio/src/graph/detail/` (node detail, edge detail, actions, data adapters, tests).
- **Changed:** `studio/src/views/graph-explorer/panel/` (the explorer's `DetailPanel` becomes a thin host of the shared panel; `entries.ts` stays), `studio/src/views/graph-explorer/View.tsx` (panel slot), `studio/src/views/completeness/View.tsx`, `engine/api/node.ts`, `engine/api/ops/graph.ts` (the `node.get` response schema) and their tests.
- **Not touched:** `studio/src/views/review/`, `studio/src/views/domains/`, `studio/src/views/viewpoints/`, `studio/src/graph/flow/`.
- **Added later (FEAT-064):** a state for a proposed node with no ID. It shows the proposed values and no Copy ID, Open note or host action.

> **Changed by FEAT-070 (D60).** Notes and sources show no confidence row; an unrated entity or edge reads "Not rated", and an edge shows `replaces` and `superseded_by` as links.
