---
id: FEAT-037
title: Viewpoints view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 02, 03, 05]
source: Phase 3 task "Viewpoints (create, edit, agent tools, editable diagram layout)" (07 · Phase 3 — Studio v1)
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
- The view uses fixture data when the registry has no viewpoint route.
- Target state uses a dashed outline.
- Domain tint is a text label.
- The view uses LoadingState, EmptyState, and ErrorState.

**Out:**

- A new caid route.
- A model call from the extension.
- A domain dashboard in this list.
- Image export of a diagram.
- A draw action for an agent.
- Edits to blueprint documents 00, 01, 02, 04, and 07.

## Behavior

1. The view loads the viewpoint list. It keeps each user viewpoint and each agent viewpoint. It drops each default viewpoint.
2. Create new viewpoint adds a draft. The edit panel opens above the layout. The preview uses the draft fields.
3. An edit changes one field. The open layout updates before save.
4. Save validates the viewpoint. The view reports a validation error inline. A valid save shows the YAML diff. Confirm stores the viewpoint in the view. Cancel writes nothing.
5. The file path is `model/viewpoints/<id>.yaml`. Confirm gives a draft an id from the title. A saved viewpoint keeps its id when the title changes.
6. Revert restores the last confirmed fields. Open as YAML shows the file text.
7. Duplicate adds a user draft with a new id. Delete shows the removal diff. Confirm removes that viewpoint from the list.
8. Draft viewpoint sends the question to the IDE agent. The hand-off names the five viewpoint tools. The view calls no model.
9. Run question pipeline is shown when the question is set. The view shows a dry-run diff for `ingest-for-question`. Confirm sends the run to the IDE agent. The view calls no caid route.
10. The user can select each of the six layouts. The graph layout is read-only. Heatmap cells use the ok, warn, and fail bands.
11. A diagram box shows the type, the name, and the domain label. The domain label is text. The view sets no domain color.
12. A target element uses a dashed outline. A target relation uses a dashed line. A pending element uses a dashed outline.
13. Auto layout puts one domain in each column. A column sorts by type, then by name. The file stores a position only after a move. Auto layout clears moved positions.
14. Connect offers each catalog relation for the two types. The offer shows the vocabulary term. No catalog relation offers Propose model change. That hand-off names `propose_model_change`.
15. Add, rename, connect, and retire stay pending. Apply to model shows the diff. Confirm applies the edits in the view. Do not call caid from that confirm.
16. Save diagram shows the position diff. Confirm stores only a position the user moved. The view ignores a position for a missing node. The view lists that node id.
17. The operation registry has no viewpoint route. The view renders the fixture. The view requests no viewpoint path.
18. The view shows LoadingState during the load. The view shows ErrorState when the load fails. The view shows EmptyState when no user or agent viewpoint remains. The view shows EmptyState when the scope matches no node.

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
- AC-037.21: Given no viewpoint route, when the view loads, then the fixture viewpoint shows.
- AC-037.22: Given no viewpoint route, when the view loads, then the view calls no viewpoint route.
- AC-037.23: Given a load that has not finished, when the view renders, then LoadingState shows.
- AC-037.24: Given a failed load, when the view renders, then ErrorState shows.
- AC-037.25: Given no user or agent viewpoint, when the list renders, then EmptyState shows.
- AC-037.26: Given a viewpoint, when the user duplicates it, then the list gains a user draft copy.
- AC-037.27: Given a viewpoint, when the user deletes it, then the removal diff shows before the row leaves.
- AC-037.28: Given an empty title, when the user chooses Save, then the view shows a validation error.
- AC-037.29: Given that validation error, when save was refused, then no diff is open.
- AC-037.30: Given a position for a missing node, when the diagram renders, then the view lists that node id.
- AC-037.31: Given a position for a missing node, when the diagram renders, then the view draws no box for it.

## Open questions

Rename of a saved viewpoint keeps the file id. The product owner decides whether rename also moves the file.

Apply to model does not call `edges.set`. The registry has no `create_node` route. The product owner decides which route applies a diagram later.

The hand-off dispatches `cai-agent-handoff` in the preview. The shell does not forward that event to the IDE yet.

Image export of a diagram stays out of v1.
