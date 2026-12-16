---
id: FEAT-059
title: Review item change graph
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-14
docs: [02, 05]
source: Product owner request and approved design, Dec 14, 2026 (design canvas "Review queue panel redesign")
---

# FEAT-059 · Review item change graph

## Problem & outcome

The Review queue item panel (FEAT-038) showed many facts (confidence, evidence count, layer, proposer, a sentence, a diff block and a long footer) but not the change itself. A person could not see at a glance what accepting writes. The panel now draws the change as a small graph: what is added, removed or retired, and changed, against what stays as it is, followed by what accept and reject do, one confidence bar and the evidence.

GET /review sent only IDs for the nodes an item names, so the panel could not name them. The queue now sends the detail the panel draws.

## Scope

**In:** The item panel of the Review queue screen for every queue kind. A change mark on each list row. Extra fields on each `GET /review` item: the nodes it names, who proposed it and when, the confidence before an automated raise, the edge a successor retires, the working edges a merge moves, and a model proposal's stored changes. The engine keeps an edge's confidence before an automated raise.

**Out:** Editing a proposal (no review call stores an edit, so the panel shows no Edit button). A new caid route. A change to the queue's kinds, decisions or bulk accept (FEAT-027). Live refresh (FEAT-058).

## Acceptance criteria

Engine (`GET /review`):

- AC-059.1: Given a queued edge, when the queue is listed, then the item names both end nodes with title, type and domain, and who proposed the edge.
- AC-059.2: Given a queued edge whose confidence an automated proposal raised, when the queue is listed, then the item carries the confidence before the raise.
- AC-059.3: Given a queued successor edge, when the queue is listed, then the item names the edge it retires and that edge's end nodes.
- AC-059.4: Given a merge proposal for a working item with working edges, when the queue is listed, then the item lists those edges and names the merge target.
- AC-059.5: Given a stored model proposal, when the queue is listed, then the item carries the types, relations and domains it adds.

Studio (item panel):

- AC-059.6: Given a new edge, when it is selected, then the panel draws its two nodes by name joined by an added edge, and the confidence bar shows where accept takes it.
- AC-059.7: Given an edge whose confidence was raised, when it is selected, then the panel draws the existing edge with the change in confidence.
- AC-059.8: Given a successor edge, when it is selected, then the panel draws the retired edge and the new edge from the same node.
- AC-059.9: Given a promotion, when it is selected, then the panel draws the working item and the new core node with its type and domain.
- AC-059.10: Given a merge, when it is selected, then the panel draws the working item merging into the core node and lists the edges that move.
- AC-059.11: Given a realization, when it is selected, then the panel draws the element going from target to baseline.
- AC-059.12: Given an ambiguous or unclassified note, when the user picks a candidate domain in the graph, then that domain is marked chosen and accept sends reassign with it.
- AC-059.13: Given any item, when it is selected, then the panel lists what accept does and what reject does.
- AC-059.14: Given an item that is not a proposed edge or a proposed node, when it is selected, then no Edit button is shown.
- AC-059.15: Given a model proposal, when it is selected, then the panel draws its new types and relation, and the model-file diff stays available.
- AC-059.16: Given an item whose nodes caid does not name, when it is selected, then the panel shows the node IDs.

> **Changed by FEAT-060 (D53).** `previous_confidence` is now the current item's confidence beside a proposed change, and the new `original` field holds the item as it is (AC-059.2, AC-059.7). Accept takes the edge to its proposed confidence, not 1 (AC-059.6).

> **Changed by FEAT-061.** A proposed edge and a proposed node show Edit in the item panel. FEAT-061 lifts the "no Edit button" of this feature for those items. AC-059.14 has the wording that the product owner approved on 16 December 2026.

> **Changed by FEAT-064 (D55).** A shared change graph on the 2D canvas replaces the pair, fan and nodes layouts. AC-059.6 to AC-059.13, AC-059.15 and AC-059.16 still hold. The drawing also shows the edges that a merge moves and every relation of a model proposal. A click on a named node opens the shared detail panel.
>
> **Decided, Dec 16, 2026 (product owner).** For AC-059.12, the picked domain card stays unchanged and shows "chosen". Only the assign edge is added (FEAT-064).

## Open questions

- **Evidence minimum.** Only a promotion has a minimum (`promotion.min_evidence`, default 2). GET /workspace does not return it, so the panel uses the default.
- **Model version.** The panel shows the version a model proposal would write. The current version is not on the item.
