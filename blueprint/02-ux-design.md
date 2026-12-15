---
id: "02"
title: UX & Design
status: approved
owner: UX / Product
last_reviewed: 2026-12-11
---

# 02 — UX & Design

How people work with CAI through the Studio, the VS Code extension. Visual designs live in `design/`.

## Principles

1. **Thin front end.** The Studio holds no vault logic. Each view calls caid, so switching agents never changes it.
2. **Show the diff before writing.** Ingest plans, model changes, settings and diagram edits show a diff and apply only on confirmation. Applied batches can be reverted.
3. **Ask, don't call.** The Studio never calls a model. When it offers to build something from a question, it hands the question to the IDE's agent through MCP (D35).
4. **Confidence is visible.** Proposals show confidence and evidence; the user applies what is sure in bulk and inspects the rest.
5. **Domain first.** Navigation and health are organized by domain.
6. **Hand-edited views are the agents' blueprint.** Domain dashboards and domain skills read the same data.
7. **Files stay files.** Model files and domain overlays are edited in the editor, with diagnostics.
8. **Native look.** The Studio follows the VS Code theme (light, dark, high contrast) with one accent setting, `studio.highlight_color` (D34). Health is shown as ok, warn and fail everywhere. Studio text uses American spelling.

## Navigation

| Group | Entries |
| --- | --- |
| Workflow | Ingest, Review queue, Notifications, Working memory |
| Domains | One dashboard per domain, plus Relation vocabulary |
| Explore | Graph explorer, Completeness, Front matter, Connectors |
| Viewpoints | The user's and agents' viewpoints |
| Operate | Health overview, Automations |

Each domain and each viewpoint opens as its own editor tab. Domain dashboards are not viewpoints (D33), the Graph explorer is for looking around the graph rather than a saved view, and the Completeness *Matrix* lens is a health measure rather than a viewpoint layout.

## Views

- **Ingest.** Inbox mode lists arriving files and pasted text with the proposed domain, type, folder, link, confidence and evidence. Bulk mode walks scan, plan, apply, review and graduate, with coverage per folder. Both show batch history with revert and the current autonomy level.
- **Domain dashboards.** The default shows the domain's hierarchy (with folder drift marked), its entities by type and its cross-domain links. Organization gets an org chart and Strategy a wiki-style browser. The user can add, move and retire entities and add cross-domain edges, offered only from the relations the catalog allows.
- **Relation vocabulary.** Read-only: the catalog by vocabulary term and domain pair, unmapped relations, and an impact query.
- **Viewpoints.** Create, edit with a live preview, duplicate, delete, open as YAML, hand a question to an agent, run the question-driven pipeline.
- **Review queue.** Every kind of proposal, each drawn as a small graph of its change (added, removed or retired, changed, unchanged) with what accept and reject do, its confidence and its evidence (FEAT-059); edit a proposed edge's relation, ends, state and confidence, or a proposed node's values, before accepting it (FEAT-061); confirm, reject, merge, reassign, bulk accept above a confidence, open the note. Model proposals also open as a diff of the model files.
- **Notifications.** What agents and the platform did after a decision, and notify-level actions.
- **Working memory.** Working items by priority with evidence and use; promote, merge, archive, add.
- **Health overview.** Score per type and domain, trend, top problems that jump to the offending nodes.
- **Front matter.** Validity by tier and type, errors with field and rule, quick fixes.
- **Completeness.** Measures the model against its own expectations, through lenses: by type, grouped, a domain-by-domain *Matrix* (breadth), a *Slice* that traces one node or one question through the domains and shows where it breaks, and a baseline-versus-target *Gap*. Cells jump to failing nodes and can create stubs.
- **Graph explorer.** The graph itself in 3D, as the main surface (FEAT-045). The user filters and searches it, picks a node to read its details, edges and linked nodes in a side panel, switches between a force layout, one layer per domain and 2D, narrows to a local neighborhood, and highlights a path or the impact of a change. The current filters can be saved as a viewpoint. It edits nothing in the graph.
- **Connectors, Automations.** See connector status and trigger syncs; run and dry-run automations.

Settings and workspace switching are not Studio views. Settings live in VS Code's own Settings editor; the Studio shows each change as a diff and saves it to `workspace.yaml` on confirmation. A QuickPick switches between workspaces (D50).

## Viewpoint layouts and the diagram editor

A viewpoint renders as a tree, list, graph, diagram, matrix or heatmap. A diagram is laid out automatically (a column per domain), keeps the positions the user sets by hand, tints elements by domain and draws target elements dashed. It is also an editor: the user adds, renames or retires elements and draws relations, picked from the catalog so every line is a valid typed relation. Edits are staged and applied together after a diff. Agents do not draw.

## Editor integration

- Front matter and model problems appear in the Problems panel and inline.
- A status bar item shows the active workspace and whether caid is reachable, and offers start, stop and restart.
- Command palette entries cover running a check, switching workspace and opening a domain.
- The extension registers the MCP server in the IDE it runs in.

## States

Validation errors show as diagnostics with field and rule. Live refresh from server-sent events comes later. A view that shows fixture rows labels them as sample data. A workspace with no model is valid and starts empty. Empty, error, loading and accessibility states beyond these are still open (G4).
