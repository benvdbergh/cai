---
id: "02"
title: UX & Design
status: approved
owner: UX / Product
last_reviewed: 2026-11-28
---

# 02 — UX & Design

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This document defines how users interact with and experience the product through the Studio, the VS Code extension. It ensures a consistent experience across views. What each view's data means is owned elsewhere and pointed to; this document owns presentation and interaction.

## 1. UX principles and interaction philosophy

1. **Thin front end.** The Studio holds no vault logic. Each view is a webview that calls caid and subscribes to its event stream, so switching agents never changes it (architecture → 04 · Frontend architecture).
2. **Show the diff before writing.** Anything that writes (ingest plans, model changes, settings, diagram edits) shows a diff first and applies only on the user's confirmation.
3. **Ask, don't call.** The Studio never calls a model. Where it offers to build or change something from a question (a viewpoint, an ingest), it hands the question to the agent session of the IDE through MCP (D35).
4. **Confidence is visible.** Proposals show their confidence and evidence; the user can apply what is sure in bulk and inspect the rest (levels → 03 · Confidence).
5. **The user's own actions are not agent actions.** Edits made in the Studio need no autonomy level (→ 01 · Autonomy levels).
6. **Hand-edited views are the agents' blueprint.** The Domains group and the agents' domain skills read the same data, so what the user edits by hand is what agents sort by.
7. **Domain first.** Navigation and health are organized by domain; the Graph explorer is a quick neighborhood browser.
8. **Files stay files.** Model files (`model/*.yaml`) and domain overlays (`model/domains/*.md`) are edited as files in the editor, with diagnostics. Model proposals arrive in the Review queue.

## 2. Information architecture and navigation

The side panel has these groups:

| Group | Entries |
| --- | --- |
| Workflow | Ingest, Review queue, Notifications, Working memory |
| **Domains** | One entry per domain, plus Relation vocabulary |
| Explore | Graph explorer, Completeness, Front matter, Connectors |
| Viewpoints | The user's and agents' viewpoints |
| Operate | Health overview, Automations |
| Configure | Settings, Workspace |

Each domain and each viewpoint opens as its own editor tab. The Domains group hosts the domain dashboards; the Viewpoints view lists only user and agent viewpoints.

**Easily confused pairs.**

- The Completeness *Matrix* lens is a health measure, distinct from the viewpoint *matrix* layout.
- The Graph explorer is a quick neighborhood browser, distinct from a saved *graph* viewpoint.
- Domain dashboards are not viewpoints (they can be duplicated into one).

## 3. Visual language and appearance

The Studio follows the configured VS Code theme through the editor's theme variables, so it matches light, dark and high-contrast themes (D34).

- One setting, `studio.highlight_color`, chooses the accent used for selection, focus rings and primary buttons. Default `theme` follows the theme's focus color; a hex value overrides it.
- **Health and score bands** are shown as ok, warn and fail everywhere, with the thresholds owned by 01 · Health checks.
- **Domain tint.** Elements are tinted by their domain in diagrams (section 6) and legends.
- **Target state** is drawn with dashed outlines (section 6).
- American spelling is used in all Studio text (D23).

## 4. Common interaction patterns

- **Apply and diff.** Bulk adoption, model changes, settings and diagram edits show the resulting diff before writing. Note changes appear as an ordinary Git diff afterwards.
- **Apply all trusted.** One action applies every proposal at or above `confidence.trusted`; the rest stays for inspection.
- **Edit before applying.** Domain, type, folder and link of a proposal are editable before it is applied.
- **Batch history.** Applied batches are listed with their files and graph changes, and can be reverted.
- **Offer, don't invent.** When a user draws or adds a cross-domain edge, the allowed relations between the two types are offered from the catalog with their vocabulary term. If no relation fits, the Studio offers *Propose model change*.
- **Hosted provider indicator.** The Studio shows an indicator when the active workspace uses a hosted embedding or model provider.
- **Jump links.** Failing cells, problems and review items open the offending nodes, notes or files.

## 5. Screens

### 5.1 Ingest

Two modes.

- **Inbox:** files waiting in watched folders and pasted text. Each item shows the proposed domain, type, folder and link, confidence, the front matter that would be written, extracted items with destinations, and evidence.
- **Bulk adoption:** the five steps (scan, plan, apply, review, graduate) and a per-folder table of notes, linked, planned, in review and coverage, groupable by domain.

Interactions. Inbox: apply one, apply selected, apply all trusted, edit placement, leave, ignore, add files or paste text. Bulk: run scan, preview the plan as a diff, apply a folder plan, graduate a folder. Both: open batch history and revert a batch. The header shows the autonomy level of *Apply ingest items* (from the Studio design canvas, → 07 · Design status, C3). Behavior → 01 · Ingest.

### 5.2 Domains

A **domain dashboard** is the generated view of one domain in the Studio's Domains group; it is not a viewpoint. Each domain opens as its own editor tab with the dashboard suited to it.

- **Default dashboard.** The domain's hierarchy as a tree (graph hierarchy beside the folder tree, with drift marked), its entities grouped by type with their labels, and a panel of cross-domain links in and out, grouped by the other domain.
- **Organization.** An org chart explorer: the hierarchy as a chart; select a box for the unit's details and what other domains assign to it; collapse and expand branches.
- **Strategy.** A wiki-style browser of its pages: search, a page list by type, a reader with breadcrumbs, child pages and cross-domain links.
- **Other domains.** A workspace may add a specific dashboard for any domain. Which domains get one next (for example a process map for Processes, a product tree for Portfolio) is open (→ 07); until then they use the default dashboard.

Interactions:

- Add an entity (creates the node and a note from the type's template, placed in the tree).
- Move an entity under another parent (edits the hierarchy edge, then offers to move the folder).
- Retire an entity (status deprecated, edges superseded). Hard delete exists only as an explicit action at autonomy level `propose` (D2, → 03 · Retire versus delete).
- Add a cross-domain edge (section 4).
- Open the domain overlay, the hub note or the assembled domain skill.
- Jump to the Completeness view filtered to the domain.

### 5.3 Relation vocabulary

A read-only entry in the Domains group: the relation catalog grouped by vocabulary term and domain pair, unmapped relations, and an impact query for a chosen node (semantics → 03 · Relations and vocabulary).

### 5.4 Viewpoints

The user's own and agent-made viewpoints appear under a **Create new viewpoint** button. A viewpoint opens in its layout (section 6). An **Edit** button opens a query panel above it with the viewpoint's fields; changes preview live.

Interactions: create, edit, duplicate, rename, delete; save writes the viewpoint file; revert; open as YAML; ask an agent to build or change a viewpoint from a question; run the question-driven pipeline for a viewpoint that names a question. Diagram interactions are in section 6. Viewpoint format → 03; behavior → 01 · Viewpoints.

### 5.5 Review queue

Shows unclassified notes, ambiguous classifications (domain or type), edges waiting for a decision including cross-domain ones, promotion candidates, merge proposals, realization candidates and model proposals, with confidence and evidence.

Interactions: confirm, reject, merge or reassign (accept labels are specific to each kind, from the Studio design canvas); bulk-accept above a chosen confidence; open the note. A model proposal opens a diff of the model files with *Apply*, which bumps the model version. Queue semantics → 01 · Review queue.

### 5.6 Notifications

A list distinct from the Review queue. It shows the result of work the agent or platform does after a decision, and where a notify-level action is reported.

### 5.7 Working memory

Working nodes and edges by priority, with evidence, last seen and use count. The header shows the autonomy level of promotion (from the Studio design canvas, → 07 · Design status, C3). Interactions: promote, merge into a core node, archive, add an item. Rules → 01 · Remember.

### 5.8 Health overview

Score per node type and per domain, a 30-day trend and the top 10 problems. Click a problem to open the offending nodes. Checks → 01 · Health checks.

### 5.9 Front matter

Validity by tier and node type, an error list with field and rule. Quick fixes: add a missing field, fix a prefix. Rules → 03 · Front matter, Validation tiers.

### 5.10 Completeness

Measures the model against its own expectations (→ 03 · Expectations). Four headline numbers: expectations met, nodes failing at least one expectation, expectations below target, types with no expectation. Cells use the ok, warn and fail bands of the Expectations check (→ 01 · Health checks), and are empty when no nodes exist.

| Lens | Shows |
| --- | --- |
| *By type* | A row per type (grouped by domain), a column per expectation; each cell shows satisfied over total |
| *Grouped* | For an expectation with `group_by`, nodes grouped by the reached node, with a last row for nodes that reach none |
| *Matrix* | Domains as rows and columns. The diagonal shows how populated a domain is: the share of its nodes that sit under a hierarchy parent (or are roots of a flat domain). Other cells show the share of nodes in the row domain linking to at least one node in the column domain |
| *Slice* | Two modes. *From a node*: pick one starting node and trace it through the domains by cross-domain links, showing where the trace breaks. *From a question*: pick a stakeholder question (a viewpoint that names one) and see a funnel of the types it touches, with the weakest link marked and a button that queues the question-driven pipeline |
| *Gap* | Baseline against target: to be built, retirement candidates, and unchanged elements (semantics → 03 · Baseline and target) |

Interactions: click a cell to list the failing nodes and the missing path; create stubs (a note from the type's template plus a proposed core node); open nodes in the Graph explorer; open `expectations.yaml`. Without declared expectations the view falls back to model-agnostic facts.

### 5.11 Graph explorer

Neighborhood of a node, filtered by type, domain, layer, relation, minimum confidence and as-of date; its notes and sources. Interactions: open note, copy node ID, show path between two nodes.

### 5.12 Connectors

Per connector (including the vault): configuration, status, last sync, error counts, skipped items, source link integrity. Interactions: trigger sync, view skipped items, link a node to a source, edit the vault root and mappings. Connector behavior → 05.

### 5.13 Automations

Catalog, last output, pending proposals. Interactions: run, dry-run, view diff, approve a proposal. Catalog → 01 · Automations.

### 5.14 Settings

All settings with the effective default beside each value, including the **autonomy matrix** (one level per action class, with optional overrides per agent profile, domain, input type and target type) and the Studio appearance (highlight color). Editing a value shows the diff before writing `workspace.yaml`. The settings index is in 06 · Environment configuration.

### 5.15 Workspace

Active workspace, switch, create, archive, wipe, with the new-workspace wizard (lifecycle → 01 · Workspace lifecycle).

## 6. Viewpoint layouts and the diagram editor

**Layouts.** A viewpoint opens in one of six layouts (declared in the file, → 03 · Viewpoint definition):

| Layout | Rendering |
| --- | --- |
| tree | The hierarchy |
| list | A flat list |
| graph | A read-only neighborhood |
| diagram | An editable canvas (below) |
| matrix | Rows by columns; cells count or show links |
| heatmap | Rows colored by a measure |

**Diagram rendering.** Each element is a box showing its type and name, tinted by its domain. Each relation is a line with an arrowhead and the relation's name. Target elements and relations are drawn with dashed outlines. The engine lays the diagram out automatically (one column per domain, elements ordered by type and name), so any viewpoint can be shown as a diagram without drawing anything. Positions the user sets by hand persist; everything not moved stays auto-laid-out. A diagram needs at least one relation to follow. Free-form shapes that are not model elements are not supported, so the canvas cannot disagree with the model.

**Editing from the canvas.** A diagram is also an editor. The user can add an element of one of the viewpoint's types, rename or remove an element, and draw a relation between two elements. The allowed relations between the two types are offered from the catalog with their vocabulary term, so a drawn line is always a valid, typed relation.

- Edits are staged as pending changes and applied together with **Apply to model**, which shows the diff first.
- A new element becomes a note created from the type's template in the right place in its domain's tree, plus a core node (or a target node, if the user chooses `target`).
- A drawn relation is written to the graph through caid as an edge.
- A removal retires the node (→ 03 · Lifecycle).

Controls: select and move, add an element, connect two elements, rename, retire, auto layout, save. A side panel shows the selection, the diff to apply and a legend by domain. Agents do not draw (→ 01 · Viewpoints). Positions for nodes that no longer exist are ignored and listed by the Viewpoint validity check.

Image export of a diagram is not in v1 (open, → 07).

## 7. Editor integration

- Front matter and model diagnostics appear in the Problems panel and inline.
- A status bar item shows the active workspace and whether caid is reachable (FEAT-048).
- The item says `CAI: <name> · caid running` or `CAI: <name> · caid unreachable`. It appends ` · hosted provider` when a provider is hosted.
- When another workspace holds the caid port, the item names that workspace.
- A click opens Start, Stop, Restart, and Problems. Problems focuses the Problems panel.
- Use this folder stops the other caid and starts this workspace.
- Command palette: `CAI: Run check`, `CAI: Switch workspace`, `CAI: Open domain`.
- The extension registers the MCP server in the IDE it runs in (→ 05 · Agent adapters).

## 8. States, feedback, errors and empty states

Specified:

- **Validation errors** show as diagnostics with the field and rule (rules → 03 · Validation tiers).
- **Viewpoint errors** are reported inline on save.
- **Empty:** a Completeness cell is empty when no nodes exist; Completeness without expectations falls back to model-agnostic facts; a workspace with no domains and no types is valid and starts that way (→ 03 · Model files).
- **Progress and refresh:** views subscribe to server-sent events for ingest, health, review and run status.
- **Fixture data:** a view that shows fixture rows labels them as sample data.

The status item shows caid reachability and can start caid (FEAT-048). caid still refuses to start on an invalid model (FEAT-005). Some view states are not specified in v4.1. The open items are empty states, error states, loading feedback, and long-running-task feedback. Copy for common errors is also open. These remain gap G4 (→ 07 · Open questions and gaps).

## 9. Responsive behavior and accessibility

The Studio inherits the VS Code theme variables, including high-contrast themes, and the editor's keyboard and command palette conventions. No further responsive or accessibility requirements are specified in v4.1: focus rings follow `studio.highlight_color`, and views are webviews in editor tabs and the side panel. Explicit accessibility criteria (keyboard paths, screen reader labels, contrast of tints) are part of gap G4 (→ 07 · Open questions and gaps).

## 10. Settings owned by this document

| Key | Default | Meaning |
| --- | --- | --- |
| `studio.highlight_color` | `theme` | Accent color for selection, focus and primary buttons: `theme` (follow the VS Code theme) or a hex value |
| `cai.autoStart` | true | Start caid when a trusted window activates. Set false to start caid from the status item. This key is not in `workspace.yaml`. |

## 11. Decisions owned by this document

| # | Decision |
| --- | --- |
| D33 | The default domain views become domain dashboards in a Domains group of the side panel; they are not viewpoints. |
| D34 | The Studio follows the VS Code theme; `studio.highlight_color` sets the accent. |
| D35 (part) | Slice has a node mode and a question mode. The Studio hands questions to the IDE's agent and never calls a model itself. Model proposals and entity retirement get Studio surfaces. (Phase placement → 07; health checks → 01.) |
