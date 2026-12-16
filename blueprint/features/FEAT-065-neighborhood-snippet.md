---
id: FEAT-065
title: Neighborhood snippet
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [02]
source: Product owner decisions, Dec 15, 2026 (chat, graph drawing workstream, D55)
---

# FEAT-065 · Neighborhood snippet

## Problem & outcome

Outside the Graph explorer, an element shows as text: a list of edge rows in a panel, or a row in a dashboard. To see what the element connects to, the user leaves the view and opens the Graph explorer. In the Review queue, the user cannot see which edges the ends of a proposal already have, so they cannot easily tell whether a proposal repeats or conflicts with a current edge.

**Decision served.** "What is this element directly connected to, and is it worth a closer look?"

**Outcome.** A neighborhood snippet is a drawing on the 2D canvas of FEAT-062. It starts from one node or one change and shows its direct context: the start node, its direct neighbors and the edges between them. It always offers a way to the Graph explorer.

The snippet is not shown beside the Graph explorer canvas, because the canvas already shows the neighborhood (D55).

**Depends on:** FEAT-062 and FEAT-063. AC-065.8 also depends on FEAT-064 phase 1.

## Data audit

| Start | What caid returns | Gap |
| --- | --- | --- |
| One node | `GET /node/{id}`: the node and its direct edges with the other end's ID, title, kind, type name and domain ID, plus the state, confidence and status of each edge. FEAT-063 adds the other end's type label and state | None for direct neighbors |
| One change | The review item names its nodes. `GET /node/{id}` for each node gives its current edges | None. A change touches one or two current nodes |

## Scope

**In:**

- A snippet component in `studio/src/graph/snippet/`.
- Start from a node: the node, its direct neighbors and the edges between them, drawn with node and edge cards.
- Start from a change: the nodes that the change touches, with their current direct edges. The change keeps its change tone.
- Many neighbors through one relation and direction fold into one group node with a count. The user can unfold the group.
- The snippet shows in the shared detail panel of every host view except the Graph explorer. It always shows the node that the panel shows, so it follows the panel's moves and Back (FEAT-063).
- The snippet shows in the Review item panel under the change graph, as the current context of the change.
- FEAT-062 hover and selection apply. Open in Graph explorer opens the local view with the start node selected (AC-055.4).
- Visibility follows caid's default read: baseline and core. A host view that shows target or working items passes that choice on.
- A text summary as the snippet's accessible name. The panel's edge rows stay the keyboard path.

**Out:**

- A snippet beside the Graph explorer canvas. The explorer's own 2D mode stays 3d-force-graph (D55).
- Neighbors of neighbors. This is a possible later extension. Nothing in this feature prevents it. Until then, Open in Graph explorer shows more depth.
- Click-through: a click on a neighbor that makes it the new start node. This is a possible later extension. Nothing in this feature prevents it.
- Editing.

## Acceptance criteria

- AC-065.1: Given a node in the shared detail panel outside the Graph explorer, when the panel shows, then the snippet draws the node, its direct neighbors and the edges between them with node and edge cards.
- AC-065.2: Given the Graph explorer, when its detail panel shows, then no snippet shows.
- AC-065.3: Given a snippet, when the user chooses Open in Graph explorer, then the explorer opens in the local view with the start node selected.
- AC-065.4: Given a snippet, when the user hovers or clicks a neighbor, then the FEAT-062 hover and selection rules apply, and the start node does not change.
- AC-065.5: Given a panel that moves to another node, or goes Back, when the snippet renders, then it starts from the node that the panel now shows.
- AC-065.6: Given many neighbors through one relation and direction, when the snippet draws them, then they show as one group node with a count, and the user can unfold the group.
- AC-065.7: Given a node with no edges in caid's read, when the snippet renders, then it says that the node has no edges and still offers Open in Graph explorer.
- AC-065.8: Given a review item that names current nodes, when the item panel shows, then a snippet under the change graph shows the current direct edges of those nodes, and the proposed change keeps its change tone.
- AC-065.9: Given a neighbor that caid does not name, when its card renders, then it shows the neighbor's ID.
- AC-065.10: Given a host view that shows target elements, when a target neighbor is drawn, then it has a dashed outline. Otherwise, target neighbors do not show.
- AC-065.11: Given a screen reader, when it reaches the snippet, then it reads a summary that names the start node and the number of neighbors and relations.
- AC-065.12: Given a failed read, when the snippet renders, then it shows an error with a retry, and the rest of the panel still shows.
- AC-065.13: Given a start node with one neighbor, when the snippet renders, then it draws without loading ELK.js.

## Open questions

Default accepted by the product owner, Dec 16, 2026, for each item below that has a default.

- **Group size.** From how many neighbors through one relation does the snippet fold them into a group? Default: more than five.
- **Click-through.** A later extension could let a click on a neighbor make it the new start node. Default: not in this feature. The product owner decides when to add it.
- **Snippet in Review.** Shown at once, or folded until the user opens it? Default: folded, so the change graph stays the first thing the user reads.
- **Dashboard rows.** Should a dashboard row show a snippet on hover? Default: no. The detail panel shows it.

## Implementation note

- **New:** `studio/src/graph/snippet/` and its tests.
- **Changed:** `studio/src/graph/detail/` (one slot that shows the snippet unless the host view turns it off; the Graph explorer's panel fills no snippet).
- **Changed after FEAT-064 phase 1 merges:** `studio/src/views/review/` (`ChangePanel.tsx` shows the snippet under the change graph, `View.tsx` passes the caid call, AC-065.8). Do this part in its own pull request, so it does not collide with FEAT-064.
- **Not touched:** `studio/src/views/graph-explorer/`, `studio/src/views/domains/`, `studio/src/views/viewpoints/`.

> **Changed by FEAT-071.** A source shows its source kind instead of a type and a domain (line 29).
