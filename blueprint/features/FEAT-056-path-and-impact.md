---
id: FEAT-056
title: Graph explorer path and impact
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-11
docs: [02, 05]
source: Graph explorer design review, Dec 11, 2026 (design/studio/CAI Studio.html)
---

# FEAT-056 · Graph explorer path and impact

## Problem & outcome

"How are these two connected?" and "what is affected if this changes?" are hard to read from a graph by eye. The explorer highlights the answer.
Builds on FEAT-045 and FEAT-053.

## Scope

**In:**

- Path: from the selected node to a second node, picked in the graph or by search. Highlighted and listed hop by hop.
- Impact: the dependents of the selected node, from caid's `impact` query, highlighted and listed.
- One highlight at a time, with a clear.

**Out:**

- All paths between two nodes.
- A new impact rule; the direction per term stays as 03 defines it (D21).

## Acceptance criteria

- AC-056.1: Given two linked nodes, when the user asks for a path, then its edges are highlighted and listed in order.
- AC-056.2: Given filters that block every path, when the user asks for one, then the view says that no path matches.
- AC-056.3: Given working edges, when a path is computed, then it uses core edges only.
- AC-056.4: Given a selected node, when the user asks for impact, then the nodes that caid's `impact` query returns are highlighted and counted.
- AC-056.5: Given a node with no dependents, when the user asks for impact, then the view says that none are affected.
- AC-056.6: Given a highlight, when the user clears it, then the normal selection highlight returns.
- AC-056.7: Given an affected or path node that a filter hides, when the result shows, then the view says how many are hidden.

> **Changed by FEAT-063.** The Path and Impact entries move into the shared detail panel as entries of the explorer host view. The criteria do not change.

## Open questions

- **Where the path is computed.** The Studio is a thin front end (02). Default: shortest path over the graph already loaded, so it matches what is on screen. Alternative: a named query in caid.
- **Dependencies.** Does impact also offer the other direction? Default: dependents only.
