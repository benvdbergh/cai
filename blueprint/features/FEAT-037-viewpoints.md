---
id: FEAT-037
title: Viewpoints view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 02, 03, 05]
source: Phase 3 task "Viewpoints (create, edit, agent tools, editable diagram layout)" (07)
---

# FEAT-037 · Viewpoints view

## Problem & outcome

The Studio has no Viewpoints screen. The user has no way to create, edit, or draw a saved viewpoint. Domain dashboards are not viewpoints. Do not show a domain dashboard in the list.

The Viewpoints view lists user viewpoints and agent viewpoints. The user creates and edits a viewpoint. A diagram layout is editable. A write shows a diff first. A question goes to the IDE agent. The view calls no model.

## Scope

**In:**

- The view lives in `studio/src/views/viewpoints/`.
- The user can create, edit, duplicate, rename, and delete a viewpoint.
- The user can save, revert, and open the viewpoint as YAML.
- The layout is tree, list, graph, diagram, matrix, or heatmap.
- Diagram controls are select and move, add, connect, rename, retire, auto layout, and save.
- A side panel shows the selection, the diff, and a legend by domain.
- Save, delete, diagram save, and Apply to model each show a diff first.
- Draft viewpoint hands the question to the IDE agent.
- The hand-off names `list_viewpoints`, `get_viewpoint`, `save_viewpoint`, `delete_viewpoint`, and `run_viewpoint`.
- A viewpoint that names a question can start the question pipeline after a dry-run diff.
- The view reads `GET /model` and `GET /viewpoints`, runs each viewpoint with `POST /viewpoints/{id}/run`, saves with `PUT /viewpoints/{id}` and deletes with `DELETE /viewpoints/{id}`. caid validates a viewpoint on save (03).
- The view uses fixture data when caid is down.
- Target state uses a dashed outline.
- Domain tint is a text label.
- The view uses LoadingState, EmptyState, and ErrorState.

**Out:**

- A model call from the extension.
- A domain dashboard in this list.
- Image export of a diagram.
- A draw action for an agent.
- Edits to blueprint documents 00, 01, 02, 04, and 07.

## Acceptance criteria

- AC-037.1: Given user, agent, and default viewpoints, when the list opens, then only the user and agent rows show.
- AC-037.2: Given the list, when the user creates a viewpoint, then a draft opens in the edit panel.
- AC-037.3: Given an open viewpoint, when the user changes the title, then the heading updates before save.
- AC-037.4: Given a title change, when the user chooses Save, then the YAML diff shows.
- AC-037.5: Given that open diff, when the user has not confirmed, then the stored title stays unchanged.
- AC-037.6: Given a confirmed title change, when the save completes, then the file id stays the same.
- AC-037.7: Given a confirmed viewpoint, when the user edits and chooses Revert, then the fields return to the confirmed copy.
- AC-037.8: Given the edit panel, when the user opens YAML, then the view shows the viewpoint file text.
- AC-037.9: Given a stakeholder question, when the user chooses Draft viewpoint, then the hand-off names the five viewpoint tools.
- AC-037.10: Given that hand-off, when it runs, then the view calls no model.
- AC-037.11: Given a viewpoint that names a question, when the user runs the question pipeline, then the dry-run diff shows before the hand-off.
- AC-037.12: Given a viewpoint, when the user selects tree, list, graph, matrix, or heatmap, then that layout region shows.
- AC-037.13: Given a diagram element, when it renders, then the element shows the type, the name, and the domain label.
- AC-037.14: Given a diagram element, when it renders, then the element sets no domain color.
- AC-037.15: Given a target element, when the diagram renders, then that element has a dashed outline.
- AC-037.16: Given two types with a catalog relation, when the user connects them, then the view offers the relation and its term.
- AC-037.17: Given two types with no catalog relation, when the user connects them, then the view offers Propose model change.
- AC-037.18: Given a staged diagram edit, when the user chooses Apply to model, then the pending diff stays open.
- AC-037.19: Given one moved element, when the user saves the diagram, then the diff lists only that position.
- AC-037.20: Given moved positions, when the user chooses Auto layout, then the view clears those positions.
- AC-037.21: Given caid is down, when the view loads, then the fixture viewpoint shows.
- AC-037.22: Given the view is offline, when it loads, then it calls no viewpoint route. Given caid is up, a confirmed save calls `PUT /viewpoints/{id}` and a confirmed delete calls `DELETE /viewpoints/{id}`.
- AC-037.23: Given a load that has not finished, when the view renders, then LoadingState shows.
- AC-037.24: Given a failed load, when the view renders, then ErrorState shows.
- AC-037.25: Given no user or agent viewpoint, when the list renders, then EmptyState shows.
- AC-037.26: Given a viewpoint, when the user duplicates it, then the list gains a user draft copy.
- AC-037.27: Given a viewpoint, when the user deletes it, then the removal diff shows before the row leaves.
- AC-037.28: Given an empty title, when the user chooses Save, then the view shows a validation error.
- AC-037.29: Given that validation error, when save was refused, then no diff is open.
- AC-037.30: Given a position for a missing node, when the diagram renders, then the view lists that node id.
- AC-037.31: Given a position for a missing node, when the diagram renders, then the view draws no box for it.

> **Changed by FEAT-067 (D55).** The tree, graph and diagram layouts and the diagram editor draw on the shared 2D canvas with ELK.js layouts. All criteria above still hold. A selected element opens the shared detail panel (FEAT-063).

## Open questions

Rename of a saved viewpoint keeps the file id. The product owner decides whether rename also moves the file.

Apply to model stays staged in the view. `create_node`, `retire_node` and `set_edges` now exist; wiring Apply to them is a follow-up the product owner can schedule.

The hand-off dispatches `cai-agent-handoff` in the preview. The shell does not forward that event to the IDE yet.

Image export of a diagram stays out of v1.
