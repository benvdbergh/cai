---
id: FEAT-074
title: get_node reads current links
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-17
docs: [05]
source: "Product owner, Dec 17, 2026: CAI MCP gap analysis"
---

# FEAT-074 · get_node reads current links

## Problem & outcome

`get_node` returns every edge of a node, also an edge that an accepted change closed. The row of a closed edge has no `valid_to`, so it looks the same as a current edge. An agent then reads a link that no longer holds as a fact. A note row has no edge ID, so an agent needs more calls to find the link it wants to change. A node with many links returns all of them in one answer.

**Outcome.** `get_node` shows the node as it is now. It shows history only when the caller asks for it. A note row gives the IDs that `propose_change` needs. A caller can filter the links by relation and read each list in pages.

## Scope

**In:**

- Current links by default. An edge with a `valid_to` is left out.
- `include_history` adds the closed links. A closed link has its `valid_to`.
- Edge rows have `valid_to` and `role`. `role` is the role of a note link. It is null on other relations.
- Note rows have the `edge_id`, `role`, `confidence`, `valid_from` and `valid_to` of their DESCRIBES edge.
- A `relation` filter. DESCRIBES gives the note links, HAS_SOURCE gives the source links, and another relation gives the edges of that relation.
- `limit` and `offset` for each list (notes, sources and edges), in a stable order. `totals` gives the number of rows in each list before paging.

**Out:**

- A history view in the Studio. The shared detail panel shows current edges. It shows the ID of a replaced edge without a link, as it does for any edge that is not in the read.

## Acceptance criteria

- AC-074.1: Given a node with a current edge and an edge that an accepted change of end closed, when `get_node` is called without options, then only the current edge is returned.
- AC-074.2: Given the same node, when `get_node` is called with `include_history: true`, then both edges are returned. The closed edge has `valid_to` and `superseded_by`, and the current edge has `replaces`.
- AC-074.3: Given an entity with notes, when `get_node` is called, then each note row has its DESCRIBES edge's `edge_id`, `role`, `confidence`, `valid_from` and `valid_to`. By default only current links are listed.
- AC-074.4: Given a note, when `get_node` is called, then each DESCRIBES edge row has `role`.
- AC-074.5: Given `relation: "DESCRIBES"`, when it is called, then only note links are returned. Given a catalog relation, only edges of that relation are returned.
- AC-074.6: Given a node with 30 notes and `limit: 10, offset: 10`, when it is called, then notes 11 to 20 in the stable order are returned and `totals.notes` is 30. Without `limit`, all are returned.
- AC-074.7: Given the Studio detail panel and a node whose edge replaced a closed edge, when the panel opens, then it lists only current edges and still shows the replaced edge's ID.

## Blueprint changes (made with the build)

- 05 § Rules for the contract, the confidence bullet: `get_node` returns current edges unless asked for history.
- FEAT-070, Open questions: AC-070.21 and `include_history`.
- 07 § Phase task checklists, Phase 2.

## Open questions

None blocking. The answers taken in the build:

- **What history adds.** Does `include_history` also return proposals, rejected proposals and the superseded versions that an accept keeps? Taken: no. It adds the closed links that were in effect. The review queue shows proposals and kept versions.
- **Unknown relation.** Should the `relation` filter refuse a relation that is not in the catalog? Taken: no. A working edge has a free-text relation, so the filter takes any value, and an unknown relation gives empty lists.
- **Stable order.** Taken: by relation, then by the ID of the other end, then by the edge ID. This is the order `get_node` already used.
- **Source rows.** Should a source row also give its HAS_SOURCE edge ID? Taken: not in this feature. The relation filter and the edge rows of the source node give it.
