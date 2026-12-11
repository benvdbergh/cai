---
id: FEAT-052
title: Graph explorer filters and search
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-11
docs: [02]
source: Graph explorer design review, Dec 11, 2026 (design/studio/CAI Studio.html)
---

# FEAT-052 · Graph explorer filters and search

## Problem & outcome

The whole graph is too busy to read. The user narrows it to what matters and jumps to a node by name or ID.
Builds on FEAT-045. The as-of filter on live data needs FEAT-051.

## Scope

**In:**

- A collapsible panel over the graph.
- Filters: domain, entity type, relation vocabulary term, minimum confidence, as-of date.
- Switches: target state, working layer, notes, sources, orphans.
- Search by title or ID that selects the node.
- A count of shown and hidden nodes, and a reset.

**Out:**

- A query language.
- Saving filters (FEAT-057).

## Acceptance criteria

- AC-052.1: Given the graph, when the user turns off a domain, a type or a relation term, then the matching nodes or edges leave the view.
- AC-052.2: Given a minimum confidence, when it is raised, then only edges at or above it remain.
- AC-052.3: Given an as-of date, when it is picked, then only edges that held on that date remain.
- AC-052.4: Given a first load, when the filters are untouched, then target elements, notes and sources are hidden.
- AC-052.5: Given a node, when the user searches its title or ID and picks it, then it is selected, also when a filter had hidden it.
- AC-052.6: Given filters that hide every node, when the view renders, then it shows an empty state with a reset.
- AC-052.7: Given any filter, when it changes, then the shown and hidden counts update.

## Open questions

- **Relation names.** The list explorer filtered by relation name; this one filters by vocabulary term, which stays short as the catalog grows. Default: terms only. Unmapped relations show under one "unmapped" entry.
- **Remembering filters.** Default: kept while the tab is open, not after.
