---
id: "02"
title: UX & Design
status: approved
owner: UX / Product
last_reviewed: 2026-12-18
---

# 02 — UX & Design

How people work with CAI through the Studio, the VS Code extension. Visual designs live in `design/`.

## Who the Studio is designed for

The person at the screen is the user from 00, at the moment they use a view:

- **They decide, the platform proposes.** Most screens put a proposal in front of them (a classification, an edge, a promotion, a model change) or answer a question. Each screen exists to help them decide or understand something.
- **They think in their company's terms.** They read a change as "this application now serves that capability", by name, type and domain. Layers, node IDs, edge kinds, raw scores and storage targets are CAI's internals, not theirs.
- **They are the only maintainer and have little time.** A view gets seconds, not minutes, per item. What they need must be visible without reading every field.
- **They own the outcome.** They want to know what a decision writes, what it leaves alone and whether it can be undone.

Agents read the graph through MCP, not through the Studio, so no view is designed for an agent.

## Principles

1. **Thin front end.** The Studio holds no vault logic. Each view calls caid, so switching agents never changes it.
2. **Show the change before writing, in the user's terms.** Ingest plans, model changes, settings and diagram edits show what changes and apply only on confirmation. Applied batches can be reverted. A change to the graph is drawn as before and after: the nodes by name, type and domain (a source card shows its source kind, such as `Source · dashboard`, instead of a type and a domain), with what is added, changed and retired or removed marked apart from what stays. Change marks use the editor's added, modified and deleted colors. A file diff stays available where files change, behind the drawing, not instead of it.
3. **Ask, don't call.** The Studio never calls a model. When it offers to build something from a question, it hands the question to the IDE's agent through MCP (D35).
4. **Confidence is visible.** Proposals show confidence and evidence. Confidence is information, not a gate: a low confidence records a weak link, and accepting keeps it (D58). The user reviews every change, one by one or as a set (an ingest batch, or what the filters show) that they confirm in bulk, whatever its confidence. Show confidence once, where it informs the decision, including where a decision takes it.
5. **Say what each action does.** Every decision button comes with a plain statement of what it writes and what it leaves as it is, for accept and for reject alike.
6. **Every field earns its place.** A field is shown only if it helps the user decide or understand. Drop fields that are the same on every item, that are unknown, or that only CAI uses. Show names, not IDs; an ID is the fallback when caid cannot name a node.
7. **Name data gaps; don't design around them.** When a view needs facts caid does not return, the feature spec names the gap and closes it in caid, or records it as an open question. A view does not invent, guess or hide the missing fact.
8. **Domain first.** Navigation and health are organized by domain.
9. **Hand-edited views are the agents' blueprint.** Domain dashboards and the agent skill read the same data.
10. **Files stay files.** Model files and domain overlays are edited in the editor, with diagnostics.
11. **Native look.** The Studio follows the VS Code theme (light, dark, high contrast) with one accent setting, `studio.highlight_color` (D34). Health is shown as ok, warn and fail everywhere. Studio text uses American spelling.

## Designing a view

Every new view and every redesign goes through these steps, and its feature spec records the outcome (see the define-feature workflow). The Review queue item panel (FEAT-059) is the worked example.

1. **Name the decision or question.** One sentence: what does the user decide or learn on this screen?
2. **Audit the data.** For each item the view shows, list what caid actually returns, field by field, with real or realistic values. Mark each field: always the same, often unknown, an ID without a name, or meaningful.
3. **Choose what the user needs.** From the decision, work out what the user must see to make it: usually the entities involved by name, type and domain, the change, the evidence and the confidence. Check that against the audit.
4. **Show the change.** Draw it as before and after (principle 2), not as a list of attributes or a storage diff.
5. **State the consequences.** Write what each action does and what it leaves as it is (principle 5).
6. **Drop the rest.** Remove what the audit marked as constant, unknown or internal (principle 6). Keep IDs only as a fallback.
7. **Close or record the gaps.** Each fact from step 3 that the audit did not find goes into the spec: in scope as caid data to add, or as an open question (principle 7).
8. **Check the fallbacks.** Decide what the view shows when a name, a node or a value is missing, and write it as an acceptance criterion.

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
- **Review queue.** Every kind of proposal, each drawn as a small graph of its change (added, removed or retired, changed, unchanged) with what accept and reject do, its confidence and its evidence (FEAT-059); edit a proposed edge's relation, ends, state and confidence, or a proposed node's values, before accepting it (FEAT-061); confirm, reject, merge, reassign, review the changes of one ingest together as a batch, filter the queue on kind, confidence, domain, node and proposer, and bulk accept what the filters show after a confirmation (FEAT-069), open the note. Model proposals also open as a diff of the model files.
- **Notifications.** What agents and the platform did after a decision, and notify-level actions, named in the user's terms. Each links to what it touched: nodes and edges in the Graph explorer, notes and files in the editor. The user marks them seen, and the sidebar counts only unseen ones (FEAT-062).
- **Working memory.** Working items by priority with evidence and use; promote, merge, archive, add.
- **Health overview.** Score per type and domain, trend, top problems that jump to the offending nodes.
- **Front matter.** Validity by tier and type, errors with field and rule, quick fixes.
- **Completeness.** Measures the model against its own expectations, through lenses: by type, grouped, a domain-by-domain *Matrix* (breadth), a *Slice* that traces one node or one question through the domains and shows where it breaks, and a baseline-versus-target *Gap*. Cells jump to failing nodes and can create stubs.
- **Graph explorer.** The graph itself in 3D, as the main surface (FEAT-045). The user filters and searches it, picks a node to read its details, edges and linked nodes in a side panel, switches between a force layout, one layer per domain and 2D, narrows to a local neighborhood, and highlights a path or the impact of a change. The current filters can be saved as a viewpoint. It edits nothing in the graph.
- **Connectors, Automations.** See connector status and trigger syncs; run and dry-run automations.

Settings and workspace switching are not Studio views. Settings live in VS Code's own Settings editor; the Studio shows each change as a diff and saves it to `workspace.yaml` on confirmation. A QuickPick switches between workspaces (D50).

## Graph drawing

The Studio draws the graph on three surfaces, one for each job (D55):

| Surface | Job | Where |
| --- | --- | --- |
| Look around | Explore the whole graph before there is a question | Graph explorer |
| Decide | See one change or one element in its direct context, then decide | Change graphs and neighborhood snippets in the Review queue, Ingest, Notifications and detail panels |
| Keep and share | Answer a stakeholder question in a generated or saved view | Domain dashboards and viewpoints |

- **One visual vocabulary.** Every drawing shows an element by its name, type label and domain. Shape shows the kind, a dashed outline shows a target element, and a dashed line shows a proposed or target edge, never color alone. The domain is text. Change marks follow principle 2 and add a text mark.
- **Shared cards and one detail panel.** A node card and an edge card show an element the same way in every drawing and list. One detail panel shows a node or an edge with its links, notes and sources in every view, and the user can move to a linked node and back.
- **Same interaction.** Hover names a node. A click selects it, highlights its direct neighbors and dims the rest. On a change graph, that click opens the shared detail panel. The panel replaces the drawing, and Back returns to the change. A canvas that stays on screen still highlights the node and its neighbors.
- **Handoffs.** Every element offers Open in Graph explorer, which opens the explorer around it. The explorer saves its scope as a viewpoint (Save as viewpoint). No snippet appears beside the explorer canvas, because the canvas already shows the neighborhood.

## Viewpoint layouts and the diagram editor

A viewpoint renders as a tree, list, graph, diagram, matrix or heatmap. A diagram is laid out automatically (a column per domain), keeps the positions the user sets by hand, tints elements by domain and draws target elements dashed. It is also an editor: the user adds, renames or retires elements and draws relations, picked from the catalog so every line is a valid typed relation. Edits are staged and applied together after a diff. Agents do not draw.

## Editor integration

- Front matter and model problems appear in the Problems panel and inline.
- A status bar item shows the active workspace and whether caid is reachable, and offers start, stop and restart.
- Command palette entries cover running a check, switching workspace and opening a domain.
- The extension registers the MCP server in the IDE it runs in.

## States

Validation errors show as diagnostics with field and rule. Live refresh from server-sent events comes later. A view that shows fixture rows labels them as sample data. A workspace with no model is valid and starts empty. Empty, error, loading and accessibility states beyond these are still open (G4).
