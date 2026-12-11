---
id: FEAT-051
title: Graph read for the explorer
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-11
docs: [02, 05]
source: Graph explorer design review, Dec 11, 2026 (design/studio/CAI Studio.html)
---

# FEAT-051 · Graph read for the explorer

## Problem & outcome

caid returns one node with one hop, or the rows of a named query. Neither feeds a view of the whole graph (07 · G5).
The explorer gets the nodes and edges it shows from one read-only, bounded request.

## Scope

**In:**

- Nodes and edges with what the explorer shows: identity, kind, layer, type, domain, state, title, confidence, status and validity.
- Note and source nodes with DESCRIBES and HAS_SOURCE, when asked for.
- Selection by layer and state, and an as-of date.
- A bound on the result size, reported when it cuts the result.

**Out:**

- Any write, and free-form graph queries (05).
- Note bodies (00).
- Live updates through server-sent events.

## Acceptance criteria

- AC-051.1: Given a running caid, when the explorer loads, then it shows the live graph and no sample data label.
- AC-051.2: Given no request for working items or target elements, when the read returns, then it holds core baseline only.
- AC-051.3: Given a rejected edge or an edge that is no longer current, when the read returns for today, then the edge is absent.
- AC-051.4: Given an as-of date, when the read returns, then it holds the edges that held on that date.
- AC-051.5: Given more nodes or edges than the bound, when the read returns, then it says the result is cut and the explorer shows that.
- AC-051.6: Given the read, when it runs, then no node or edge changes.

## Open questions

Each default applies until the product owner decides.

- **Shape of the read.** A named query in the catalog or its own route? Default: a named query, so 05's rule on graph queries holds. The catalog's current row limit is too low for a whole graph and needs its own bound.
- **Agents.** Does it get an MCP tool? Default: no.
- **Use counts.** Does drawing a node count as using it (priority)? Default: no; opening its details does what `GET /node/{id}` already does.
