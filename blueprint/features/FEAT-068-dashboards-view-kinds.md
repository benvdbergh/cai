---
id: FEAT-068
title: Dashboards and view kinds
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-15
docs: [01, 02, 03, 04, 05]
source: Product owner decisions, Dec 15, 2026 (chat, graph drawing workstream); input architecture/analysis/configurable-views-and-dashboards.md (sections 2 to 6, 9)
---

# FEAT-068 · Dashboards and view kinds

> **Not for implementation now.** This spec records the direction. It depends on workspace model changes and on FEAT-062 to FEAT-067. Before any build, the product owner reviews it again.

## Problem & outcome

Domain dashboards answer "how is this domain structured?". Viewpoints answer one stakeholder question with one layout. Neither answers "show me everything about this product", this team or this site on one page. Neither draws a process as boxes in boxes with an order from left to right. Each new kind of page would need new code.

**Decision served.** "What is the state of this one product, team or process, and where is it incomplete?" (00 jobs 6 and 8).

**Outcome.** A small set of generic **view kinds** renders workspace data. The relation vocabulary binds each view kind to the workspace's types and relations, never a type or domain name. A dashboard is a file with panels, a grid layout and typed variables:

- A domain dashboard stays generated, not a file (D33). It renders with the same view kinds.
- An **entity dashboard** has a `subject` variable of one type. It opens from a node of that type.
- The **process canvas** view kind draws composition as boxes in boxes and triggering or flow as order from left to right.

**Depends on:**

- FEAT-062 to FEAT-067.
- Element kinds in the model and in `GET /model` (D54, Phase 2 task).
- The workspace model changes in the research input, section 6:
  - a composition relation and a triggering relation from a process type to itself, and a `hierarchy_relation` on the processes domain;
  - a relation from a role type to a unit type with the term assignment;
  - a decision on a facility type with the element kind location.

## Data audit

Worked example from the research input, section 6, on `cai-vault`:

| Example | What caid returns today | Gap |
| --- | --- | --- |
| Product dashboard (`PRD-cd8daa22-321f`) | 30 edges to 9 types through `GET /node/{id}` and the `neighborhood` query | None. It works today |
| Team dashboard | Child units, owned products (inverse), requirements, feedback, contracts | A role has no relation. No relation assigns a unit to a process or an application |
| Process canvas | `PROCESS_REALIZES_VALUE_STREAM`, `PROCESS_ACCESSES_CONTRACT` | No process-to-process composition or triggering relation. No order property |
| Facility dashboard | None | No facility type |

## Scope

**In (when approved):**

- View kinds as Studio components with a neutral data contract: hierarchy (FEAT-066), flow canvas (process canvas), nested landscape, layered columns, table, matrix, heatmap, KPI tile and entity card. A view kind never names a domain or a type.
- Default bindings that caid proposes from the relation vocabulary:
  - composition or aggregation draws as nesting or a tree;
  - triggering or flow draws as order from left to right;
  - assignment draws as items attached to a card;
  - realization, serving and association draw as edges between columns.
- A dashboard file in the workspace model: panels in a map, a separate grid layout, typed variables, an optional `subject`, and a format version. caid validates it on save.
- A panel refers to a viewpoint or a named query template with typed parameters. It never holds query text.
- Entity dashboards. The shared detail panel offers Open dashboard for a node whose type has one.
- ECharts (Apache-2.0) for matrix, heatmap and KPI tiles, with theme tokens (D34).
- A diff before every dashboard write, as for viewpoints (00 principle 9).

**Out:**

- A dashboard platform (Grafana, Perses, NeoDash). The research input rejects each of them.
- Writes from a dashboard panel, other than the edits that domain dashboards already offer.
- Agent tools for dashboards (an open question).
- Image export.

## Acceptance criteria

- AC-068.1: Given a dashboard file with an unknown field, or a panel that refers to a missing viewpoint, template, parameter or variable, when caid validates it, then caid refuses it and names the item.
- AC-068.2: Given an entity dashboard whose subject type is the type of the selected node, when the user chooses Open dashboard in the detail panel, then every panel reads with that node as its subject.
- AC-068.3: Given a node whose type has no entity dashboard, when the detail panel shows, then it offers no Open dashboard.
- AC-068.4: Given a domain dashboard, when it renders, then it is generated from the model, not read from a dashboard file, and it uses the same view kinds (D33).
- AC-068.5: Given a model with a composition relation and a triggering relation on one process type, when caid proposes a default binding, then composition binds to nesting and triggering binds to order. The relation names do not change the result.
- AC-068.6: Given a process canvas, when it renders, then each child process is inside its parent box, and siblings are ordered from left to right by triggering or flow edges, or else by an order property, or else by title.
- AC-068.7: Given a model with no process composition relation, when the user opens a process canvas, then it groups processes by the element they realize and says which relations are missing.
- AC-068.8: Given a changed dashboard, when the user saves it, then the diff of the file shows first, and nothing is written before the confirmation.
- AC-068.9: Given a panel that refers to a viewpoint, when the dashboard renders, then the panel shows that viewpoint's layout through the matching view kind.
- AC-068.10: Given a matrix, heatmap or KPI panel, when the theme changes, then its colors follow the theme without a reload.
- AC-068.11: Given a dashboard file, when caid stores it, then no panel holds query text.

## Blueprint changes needed when approved

- 01 (Browse and ask): define view kinds, bindings and dashboards. View kinds are Studio components, and caid proposes the bindings. Today 01 says that the engine ships the view kinds.
- 03 (Viewpoint definition, Model files, Terminology): add the dashboard file, "binding" and "dashboard".
- 04 (Technology stack): add ECharts.
- 05: dashboard routes and their validation.
- 07: Q13 becomes "which default bindings caid ships".

## Open questions

- **Agent access.** Should agents read and save dashboards through MCP, as they do viewpoints? Default: read only.
- **Where the file lives.** Default: `model/dashboards/`, beside `model/viewpoints/`.
- **First entity dashboard.** Default: the product dashboard, because the data supports it today.
- **Facility type.** Does the workspace add a type with the element kind location? This is the workspace owner's decision, not the engine's.
- **Nested landscape and layered columns.** Do these replace the diagram layout of a viewpoint, or sit beside it? Default: beside it.

## Implementation note

Not scheduled. When the product owner approves this spec, split it into one pull request per view kind and one for the dashboard file and its validation. Expected areas: `studio/src/graph/` (view kinds), `studio/src/views/dashboards/` (new), `engine/model/` and `schema/model/` (dashboard file), `engine/api/ops/` (dashboard routes).
