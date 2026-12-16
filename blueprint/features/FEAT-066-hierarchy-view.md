---
id: FEAT-066
title: Hierarchy view on the shared 2D canvas; dashboard view kind from the model
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [02, 05]
source: Product owner decisions, Dec 15, 2026 (chat, graph drawing workstream, D55, D56); input architecture/analysis/configurable-views-and-dashboards.md (sections 5, 6, 8)
---

# FEAT-066 · Hierarchy view on the shared 2D canvas; dashboard view kind from the model

## Problem & outcome

The Domains view chooses a dashboard by the domain's ID, and this breaks 00 principle 1 (domains are workspace data):

- `dashboardKind` gives the org chart to the ID `organization` and the wiki to the ID `strategy`. A workspace with the domain ID `org` or `people` gets no org chart.
- `pickDomain` opens the domain `organization` first.
- The org chart lists an element as assigned when the relation is named `OWNED_BY`. That is a company relation name, not the relation vocabulary.

The org chart is also a separate drawing. It uses custom SVG with a hand-made layout, a chart color for each type and its own unit panel.

**Decision served.** "How is this domain structured, and what hangs on each element?" For an organization: which unit sits where, and what other domains assign to it.

**Outcome.** The model chooses the view kind of a domain dashboard (D56):

- A domain whose hierarchy relation has the vocabulary term composition or aggregation gets the **hierarchy view**.
- Every other domain gets the generic dashboard.
- The user can switch any domain with a hierarchy view to the generic dashboard.
- A domain name never decides the view kind.

The hierarchy view draws on the 2D canvas of FEAT-062 with node cards and an ELK.js tree layout. An element shows the items that other domains assign to it, through relations whose vocabulary term is assignment. An org chart is the hierarchy view of a domain of units. The shared detail panel (FEAT-063) replaces the unit panel.

**Depends on:** FEAT-062 and FEAT-063. Changes FEAT-036.

## Data audit

| Read | Fields | Mark |
| --- | --- | --- |
| `GET /model` domains | ID, title, root, `hierarchy_relation` | Meaningful. The hierarchy relation decides the view kind |
| `GET /model` relations | type, from, to, vocabulary term, inverse | Meaningful. The term of the hierarchy relation and the assignment term |
| `GET /model` types | name, label, domain | Meaningful. The element kind (D54) is not in the read yet. This feature does not need it |
| `domain-tree` rows | ID, title, type, parent ID, status, state | Meaningful. This feature adds the state, so a target element shows its outline before its detail loads (gap from FEAT-036, closed by AC-066.15) |
| `GET /node/{id}` | state, notes (folder), edges | Meaningful for the selected element |

Real data (`cai-vault`): the hierarchy relations `REPORTS_TO`, `PARENT_OBJECTIVE`, `CAPABILITY_PART_OF_PRODUCT` and `OPERATION_PART_OF` all have the term composition. Under this rule, the organization, strategy, portfolio and markets domains get the hierarchy view. The processes, data and systems domains have no hierarchy relation and get the generic dashboard.

## Scope

**In:**

- The rule from model to view kind, in this order:
  1. A domain whose `hierarchy_relation` names a catalog relation with the term composition or aggregation gets the hierarchy view.
  2. Every other domain gets the generic dashboard. This includes a domain with no hierarchy relation, and a hierarchy relation with another term or no term.
  3. When the hierarchy relation names no catalog relation, the domain gets the generic dashboard, and the view says that the relation is missing.
- A switch between the hierarchy view and the generic dashboard on every domain that has a hierarchy view.
- The Domains view opens the first domain in the model's order when no domain is requested.
- The hierarchy view:
  - Node cards on the 2D canvas, with children below their parents.
  - The ELK.js mrtree layout for a tree, or the layered layout when an element has two parents. Hierarchies need not be clean trees (03).
  - Elements with no hierarchy edges show in a grid.
  - Collapse and expand, pan, zoom and fit, by pointer, buttons and keyboard.
  - FEAT-062 hover and selection on the hierarchy edges.
- Assigned items: for each element, the cross-domain items whose relation to it has the term assignment. A relation's name never decides this.
- The shared detail panel for the selected element, with Open in Graph explorer. Create, move and retire stay as in FEAT-036.
- The wiki-style browser becomes a Pages tab that any domain can open. No domain ID chooses it.
- caid data to add: `domain-tree` rows carry each element's state.
- Fixture data uses the same rule, through the fixture model's hierarchy relation and its term.

**Out:**

- The element kind as an input to the rule (D54 is not built yet). FEAT-068 can use it.
- Entity dashboards, process canvases and dashboard files (FEAT-068).
- Moving an element in the hierarchy by drag. A move stays an action that sets the hierarchy edge (AC-036.17).
- A change to the generic dashboard's content, except the shared detail panel.
- A decision that closes Q13 beyond this rule.

## Acceptance criteria

- AC-066.1: Given a domain whose hierarchy relation has the term composition or aggregation, when its dashboard opens, then it shows the hierarchy view, whatever the domain ID.
- AC-066.2: Given a model whose unit domain has the ID `people` and a composition hierarchy relation, when its dashboard opens, then it shows the hierarchy view.
- AC-066.3: Given a domain with no hierarchy relation, or one whose term is neither composition nor aggregation, or one with no term, when its dashboard opens, then it shows the generic dashboard.
- AC-066.4: Given a domain whose hierarchy relation names no catalog relation, when its dashboard opens, then it shows the generic dashboard and says that the hierarchy relation is missing.
- AC-066.5: Given a domain with the hierarchy view, when the user switches to the generic dashboard and back, then each one shows in turn.
- AC-066.6: Given a model with no domain named `organization` and no requested domain, when the Domains view opens, then it shows the first domain in the model's order.
- AC-066.7: Given the hierarchy view, when it renders, then each element is a FEAT-062 node card on the 2D canvas, below its parent, laid out by ELK.js.
- AC-066.8: Given an element with two parents through the hierarchy relation, when the view renders, then both parent edges show.
- AC-066.9: Given elements with no hierarchy edges, when the view renders, then they show in a grid and not in one wide row.
- AC-066.10: Given an element that another domain links to through a relation with the term assignment, when the element is selected, then the view lists that item as assigned to it.
- AC-066.11: Given a relation named `OWNED_BY` with no vocabulary term, when it points at an element, then the view does not list it as assigned. The detail panel still lists it as an edge.
- AC-066.12: Given a branch, when the user collapses it and expands it, then the child cards hide and return, and the layout updates (AC-036.7).
- AC-066.13: Given an element, when the user clicks it, then the FEAT-062 selection highlight applies, and the shared detail panel shows the element with Open in Graph explorer.
- AC-066.14: Given a target element, when the hierarchy view renders, then the element has a dashed outline (AC-036.4).
- AC-066.15: Given a domain, when caid answers `domain-tree`, then each row carries the element's state.
- AC-066.16: Given the hierarchy view, when it renders, then no card color comes from the element's type, and the type shows as a text label.
- AC-066.17: Given the hierarchy view, when the user uses the camera buttons from the keyboard, then the view zooms, pans or fits.
- AC-066.18: Given any domain, when the user opens Pages, then the wiki-style browser shows that domain's pages with search, breadcrumbs, child pages and cross-domain links (AC-036.8, AC-036.9).
- AC-066.19: Given caid is down, when the Domains view opens, then the fixture's unit domain shows the hierarchy view through its fixture hierarchy relation, and no domain ID decides it.

## Open questions

Default accepted by the product owner, Dec 16, 2026, for each item below that has a default.

- **Wiki-style browser.** Which model fact, if any, makes Pages the default view of a domain? Default: none. Pages is a tab on every domain.
- **Other hierarchy terms.** Should a hierarchy relation with the term specialization also get the hierarchy view? Default: no. It gets the generic dashboard.
- **Assigned items through an inverse relation.** An inverse relation stores the other direction (03). Default: the view reads each relation along its term, as `readLink` does today, before it checks the assignment term.
- **Element kind.** After D54 ships, should an actor hierarchy show its assigned items more prominently than a capability hierarchy? Default: not in this feature (FEAT-068).
- **Folder path in `domain-tree`.** Drift marks in the generic dashboard still need the note path from `GET /node/{id}`. Default: unchanged.

## Implementation note

- **Changed:** `studio/src/views/domains/model.ts` (view kind from the model, `pickDomain`, assignments by term, two-parent rows), `domains/HierarchyView.tsx` (the hierarchy view on the shared 2D canvas and detail panel), `domains/hierarchy-layout.ts` (ELK.js for the tree, a grid for loose elements), `domains/hierarchy.css`, `domains/View.tsx` (view kind switch, Pages tab, detail panel host), `domains/fixture.ts` (fixture answers for the detail panel), the domains tests, and `engine/query/templates.ts` (`domain-tree` state and status) with its tests.
- **Removed:** `domains/OrgChart.tsx`, `domains/org-layout.ts` and its test, `domains/org-chart.css`.
- **Fixture.** The fixture is generic sample data and need not match `cai-vault`. Its processes domain keeps a composition hierarchy relation, so the generic dashboard can show folder drift (AC-036.3).
- **Not touched:** `studio/src/graph/` (consumed only), `studio/src/views/review/`, `studio/src/views/viewpoints/`, `studio/src/views/graph-explorer/`.
