---
id: FEAT-036
title: Domains group and Relation vocabulary
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [00, 02, 03, 05]
source: Phase 3 task "Domains group with domain dashboards and the Relation vocabulary view with impact query" (07 · Phase 3 — Studio v1)
---

# FEAT-036 · Domains group and Relation vocabulary

## Problem & outcome

The Studio has no domain dashboard. The user cannot browse one domain in the Domains group. A domain dashboard is not a viewpoint.

The Relation vocabulary view is missing. The user cannot read the catalog by term. The user cannot run an impact query.

Organization uses the org chart. Strategy uses the wiki. Every other domain uses the generic dashboard. Relation vocabulary is its own view. The view shows the impact query.

## Scope

**In:**

- The domain view lives in `studio/src/views/domains/`.
- The vocabulary view lives in `studio/src/views/relation-vocabulary/`.
- Each view exports `View`.
- Organization uses the org-chart kind.
- Strategy uses the wiki kind.
- Every other domain uses the generic dashboard.
- The org chart supports select, collapse, and expand.
- The wiki supports search, a page list by type, breadcrumbs, child pages, and cross-domain links.
- The generic dashboard shows the hierarchy beside the folder tree.
- The generic dashboard marks drift.
- The generic dashboard groups entities by type and shows the type label.
- The generic dashboard groups cross-domain links by the other domain.
- A target entity uses a dashed outline.
- A core id uses the form `XYZ-a1b2c3d4-e5f6`.
- The view calls `GET /model`, `POST /graph/query`, `GET /node/{id}`, and `PUT /nodes/{id}/edges`.
- Relation vocabulary calls `GET /model` and `POST /graph/query` with name `impact`.
- The impact call sends `node_id`, `direction`, and `include_target`.
- The view shows fixture data when caid is down.
- The view uses LoadingState, EmptyState, and ErrorState.

**Out:**

- A new caid route.
- A decision that closes Q13.
- A domain dashboard in the Viewpoints list.
- A write from Relation vocabulary.
- Edits to blueprint documents 00, 01, 02, 04, and 07.

## Behavior

1. Load `GET /model`. Keep each domain from that payload.
2. Open Organization as an org chart.
3. Open Strategy as a wiki.
4. Open every other domain as the generic dashboard.
5. Call `POST /graph/query` with name `domain-tree` when the domain has a hierarchy relation.
6. Call `GET /node/{id}` when the user selects an entity.
7. Draw a target entity with a dashed outline.
8. Show each core id in the form `XYZ-a1b2c3d4-e5f6`.
9. Show the org chart as boxes. Select a box for the unit and for assignments from other domains.
10. Collapse a branch to hide the child boxes. Expand the branch to show the boxes.
11. Show wiki search, a page list by type, breadcrumbs, child pages, and cross-domain links.
12. Show the graph hierarchy beside the folder tree. Mark drift when the two paths disagree.
13. Group entities by type. Show the type label. Group cross-domain links by the other domain.
14. Apply add, move, retire, and hard delete on fixture data.
15. Do not call a route for those four actions. The operation list has no such route.
16. Call `PUT /nodes/{id}/edges` when the user adds a cross-domain edge and caid is up.
17. Name the overlay file, the hub note, and the hierarchy relation in the skill.
18. Name the domain when the user opens Completeness.
19. Show the fixture when the network call fails.
20. Show LoadingState during the load. Show ErrorState when the load fails. Show EmptyState when no domain remains.
21. Load Relation vocabulary with `GET /model`.
22. Group the catalog by vocabulary term and by domain pair.
23. List each unmapped relation. Say that none are unmapped when the list is empty.
24. Call `POST /graph/query` with name `impact` for the chosen node.
25. Send `direction` as `dependents` or `dependencies`. Set `include_target` to true.
26. Do not call the query when the id is not a core id.
27. Draw a target impact row with a dashed outline.
28. Do not show a write control on Relation vocabulary.
29. Show the fixture catalog and the fixture impact when the network call fails.
30. Show LoadingState, ErrorState, and EmptyState for the vocabulary view.

## Acceptance criteria

- AC-036.1: Given the fixture, when the view opens, then Organization shows the org chart.
- AC-036.2: Given the fixture, when the user selects Strategy, then the wiki shows search and a type list.
- AC-036.3: Given Processes, when the generic dashboard opens, then it shows the hierarchy, the folder tree, drift, a type label, and a cross-domain group.
- AC-036.4: Given a target entity, when the org chart renders, then that entity has a dashed outline.
- AC-036.5: Given the fixture, when the view renders, then each core id has the form `XYZ-a1b2c3d4-e5f6`.
- AC-036.6: Given a selected unit, when the org chart shows it, then the view lists entities that other domains assign to it.
- AC-036.7: Given a branch, when the user collapses it and then expands it, then the child boxes hide and return.
- AC-036.8: Given the strategy wiki, when the user searches, then the page list keeps only the matching pages.
- AC-036.9: Given an open strategy page, when the reader renders, then it shows a breadcrumb, a child page, and a cross-domain link.
- AC-036.10: Given a failed network call, when the view loads, then the fixture shows and the view stops after `GET /model`.
- AC-036.11: Given a failed load, when the view renders, then ErrorState shows.
- AC-036.12: Given a load that has not finished, when the view renders, then LoadingState shows.
- AC-036.13: Given a model with no domain, when the view renders, then EmptyState shows.
- AC-036.14: Given a live caid, when the view loads, then it calls `GET /model` and `POST /graph/query` for `domain-tree`.
- AC-036.15: Given fixture data, when the user retires an entity and confirms hard delete, then the entity leaves the chart.
- AC-036.16: Given a live model, when the user retires or hard-deletes an entity, then the view calls no delete route.
- AC-036.17: Given a hierarchy move, when Move the folder is offered, then the folder path changes only after confirm.
- AC-036.18: Given Organization, when the user opens the overlay, the hub, and the skill, then those three names show.
- AC-036.19: Given fixture data, when the user creates an entity, then the new core id is shown.
- AC-036.20: Given a live model, when the user creates an entity, then the view calls no create route.
- AC-036.21: Given a live process, when the user adds a cross-domain edge, then the view calls `PUT /nodes/{id}/edges`.
- AC-036.22: Given the fixture, when Relation vocabulary opens, then the view groups relations by term and by domain pair.
- AC-036.23: Given an unmapped relation, when the catalog renders, then the view lists that relation.
- AC-036.24: Given a core id, when the user runs impact, then the view calls `POST /graph/query` with name `impact`.
- AC-036.25: Given caid is down, when the view loads, then the fixture impact shows and a target row has a dashed outline.
- AC-036.26: Given no unmapped relation, when the catalog renders, then the view says that none are unmapped.
- AC-036.27: Given a bad id, when the user runs impact, then the view calls no impact query.
- AC-036.28: Given a load that has not finished, when Relation vocabulary renders, then LoadingState shows.
- AC-036.29: Given a failed load, when Relation vocabulary renders, then ErrorState shows.
- AC-036.30: Given an empty catalog, when the view renders, then EmptyState shows.
- AC-036.31: Given direction `dependencies`, when the user runs impact, then the call sends that direction.
- AC-036.32: Given Relation vocabulary, when it renders, then the view has no write control.

## Open questions

Q13 stays open. This spec does not decide which other domains get a specific dashboard.

Add, move, retire, and hard delete have no operation in `engine/api/operations.ts`. The view applies them on fixture data. The view does not call a missing route.

`domain-tree` does not return `state` or the folder path. A live target outline waits for `GET /node`. Drift in the fixture is stored on the entity.

`GET /node` does not return the note body. Wiki page text in this view is fixture text.

The Domains group in the shell still lists only Relation vocabulary. One side-panel entry per domain is outside this spec.

The design mock uses the id `organisation`. This view uses the id `organization`.
