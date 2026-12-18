---
id: "01"
title: Product
status: approved
owner: Product management
last_reviewed: 2026-12-17
---

# 01 — Product

What the product does and the business rules behind it. Each section serves one job from 00.

## Understand: search and grounded answers

**Default visibility.** Default search returns core, baseline nodes across all domains (D20). Proposals are never returned (D53). Core nodes rated below the search's minimum (`minimum_confidence.search_flag`, or the request's own) are returned but flagged; unrated nodes are not flagged. Working items and target elements are left out unless the caller asks for them. Confidence says how strong and established an item is, so a low-confidence item is kept and filtered like any other property. Callers can filter by domain, kind, layer, type, folder, confidence and a point in time.

**Ranking.** Results are ordered by relevance, layer and priority. Priority rises with use and falls with age; core items keep a floor so stable architecture does not decay, while unused working items fade without disappearing.

**Grounding.** Every agent answer cites node IDs and marks each as core or working. For a stakeholder question an agent first looks for a viewpoint that fits.

## Remember: working memory

The working layer holds short-term and unproven knowledge on top of the core.

- Agents write with `remember`; the user can add items in the Studio. Every item keeps its evidence and writer.
- Preferences are working items with the label `preference`. They rank like any other item and are never deleted (D38).
- **Resolve before creating.** An exact title or alias match reuses the existing node. A near match creates the item and queues a merge proposal.
- **Promotion.** An agent or the user proposes promoting a working item into the core. The proposal waits in the review queue for the user. The new core node starts unrated unless a person or an agent sets a value; the classifier score shows on the proposal. Automated promotion comes with automations (Phase 4). Merges into a core node are never automatic. A rejected candidate comes back only once its evidence has grown. A daily pass that finds candidates by evidence and classifier score comes later.

## Connect: sources and platforms

Every entity can link to where its detail lives. v1 connectors only read.

| Platform | What the user gets in v1 |
| --- | --- |
| Vault (local file system) | Notes are the primary source; changes are picked up when caid starts and on `cai ingest run` (Git hooks later) |
| Confluence | Links only. Agents may search linked spaces and cite pages as evidence; nothing is copied into the vault |
| Jira | Work items in configured projects become lightweight, read-only nodes; Jira stays the system of record |
| Org chart | Manual import from a CSV or JSON export |

## Model: building the company model

**First model.** Proposed from existing content (folders, front matter, headings, existing IDs) using the modeling method, then reviewed and applied by the user (D13). Order: domains, then types per domain, then relations (each domain's hierarchy relation and the cross-domain relations), then expectations.

**Evolution.** Model changes follow propose, review, apply, with a version bump. When several notes fit no type or no domain in a similar way, ingest queues a model proposal. Removing or retyping a type shows the affected nodes first.

**Working rules** (from enterprise-architecture practice). The methods teach these to agents; views and automations support them.

1. Start from a stakeholder question and model only what it needs.
2. Describe today first; add target elements only where the question is about change.
3. Breadth before depth: populate every domain roughly before deepening one.
4. One thin slice first: trace one strategy or product through all domains before adding detail.
5. Traceability is the value: a cross-domain link is worth more than another attribute.
6. Iterate in short cycles: question, ingest, check completeness, review, adjust the model.

**Methods shipped with the engine** (`methods/`, agent-neutral, no company facts): modeling enterprise entities, from input to model, one generic method per reference domain plus a template, and the cross-reference procedure.

**Notes are nodes too.** Hub notes, meetings, decks and documents are note nodes linked by DESCRIBES to the entity they describe, not entities themselves. A note, and a source such as a dashboard or a web page, can also have typed catalog relations to entities where the catalog lists `Note` or `Source` (FEAT-071); these live only in the graph.

## Ingest: cold start and everyday sorting

One workflow serves two situations: fitting a large existing pile into a new workspace (bulk adoption), and sorting whatever arrives afterwards (inbox). The question is always the same: which domain does this belong to, where in that domain, and what does it say? The platform writes what it is sure about and queues the rest. Nothing is dropped, and nothing is written without a diff the user could have seen.

**Inputs.** Existing vault folders, files dropped in a watched inbox folder, pasted text, meeting notes and saved emails, session context from the session recorder, and connector pulls. Non-text files are listed as "needs text" and not classified in v1.

**Classification is top-down.** Domain first, then a type within that domain, then the entity the note belongs to, each with a classifier score and the evidence used.

- Ambiguous notes go to the review queue and nothing is written to the file.
- A note that spans domains is filed under what it mainly defines and linked to the others.
- Content about something planned is proposed as a target element and never replaces a baseline element.
- Below the classifier's type score (`classifier.min_type_score`) no type is proposed; the note is queued as unclassified.

**Bulk adoption:** scan, plan (a dry-run diff per folder), apply by folder, review the queue, then graduate the folder to enforced validation once its coverage target is met.

**Everyday sorting:** a file arrives, it is classified, the user (or autonomy) applies, edits or ignores it. *Apply all sure* applies everything at or above the classifier's sure score (`classifier.sure_score`) in one step, after the person confirms the list. A note is *resolved* once it is linked, queued for review, or ignored by decision.

**Batches and undo.** An applied batch is one Git commit in the workspace, so it can be reverted; the change check then ingests the difference. An ignored item is recorded so it is not proposed again.

**Where extracted content goes.**

| Found | Destination |
| --- | --- |
| The note belongs to an existing entity | Linked; `entity_id` written; file placed under the entity's domain root |
| A new entity or relation that fits the model | Core, always as a proposal in the review queue when a pipeline writes it |
| A cross-domain relation | A core edge with its strength, or unrated; never a folder move |
| Something planned or desired | A target element in the core |
| A free-form fact, action, question or idea | Working layer (or updates a matching working item) |
| Ambiguous, duplicate, or fits no type or domain | Review queue (unlinked note, merge proposal or model proposal) |

## Review queue

The review queue is a query over the graph, not a separate store. It holds proposed nodes and edges (D53): a suggested new item, or a proposed copy of a current item with the full new set of values. A person can edit a proposal before accepting it. Accepting applies its values, whatever its confidence. A change to a node, or to an edge whose relation and ends stay the same, is written onto the original, which keeps its ID; a new relation or end closes the original edge. The version it replaced is kept as superseded. A proposal can also retire an edge: accepting it closes the edge with no successor. A note link's role changes by proposal too (FEAT-072). Rejecting keeps the proposal as rejected, and automation does not propose it again. Default reads leave out rejected and superseded items. The queue also holds unlinked and unclassified notes, ambiguous classifications, promotion and merge proposals, model proposals and realization candidates (evidence that a target element now exists). Decisions are confirm, reject, merge or reassign, written to the graph. Bulk accept applies to a set the person filtered or a batch they reviewed, whatever its confidence, after a confirmation (D58, FEAT-069). A rejected classification, promotion or merge is never revived by automated classification.

The changes from one ingest run, or from one agent change set (FEAT-073), arrive as a batch, capped at a workspace setting (default 15 changes), that a person reviews and accepts together (FEAT-069). The list filters on kind, confidence, domain, node and proposer, and a person can accept everything the filters show at once, whatever its confidence (D58). Agents list the queue by node, proposer and batch, and decide a batch or a list of items under `review.decide` (D63).

## Keep quality visible: health checks

Each check returns a score from 0 to 100 and the offending nodes, can be cut per domain, and shows one of three bands: ok, warn, fail. Thresholds and weights are workspace settings. Checks cover the core layer and baseline unless a view says otherwise. Each check is one file in `checks/` (engine built-ins or workspace additions). A failing check never blocks agents from reading.

The built-in checks cover:

- **Coverage and placement:** notes linked to an entity, notes under the right domain root, folders that drift from the domain hierarchy, inbox age.
- **Validity:** front matter, dangling references, cardinality conflicts, viewpoints that name things that no longer exist, generic projections out of step with the typed tables.
- **Model quality:** expectations met, question readiness per viewpoint, orphan nodes, edges without evidence, relations without a vocabulary term, types without an element kind, relations whose vocabulary term the element kinds of their end types do not allow, core edges below the health check's minimum (`minimum_confidence.health`), with unrated edges counted.
- **Freshness and duplicates:** stale notes, connector sync age, broken source links, duplicate entities, working items that duplicate core, promotion backlog.

The overall score is a weighted mean of the checks.

## Browse and ask: viewpoints and domain dashboards

**Viewpoints.** A viewpoint is a saved view of the graph that answers one stakeholder question. It selects and arranges; it never stores nodes, and it runs as a named query, so no free-form write queries exist. A viewpoint that names its question can drive a question-driven pipeline and is measured by Question readiness. Changing a viewpoint changes no node, edge or type. A diagram viewpoint is also an editor in the Studio; agents do not draw, they change the model through the normal tools.

**Domain dashboards.** Each domain gets a dashboard generated from the model: its hierarchy and its cross-domain links. Dashboards are not viewpoints. The engine ships generic view kinds (an org chart, a wiki-style browser) that render workspace data. What the user edits in a dashboard is what agents sort new content by.

**Graph explorer.** The whole graph can also be walked freely in 3D, to look around before there is a question. It selects nothing for a stakeholder; what is worth keeping is saved as a viewpoint.

## Automations

An automation is a versioned workflow with a trigger, steps and an output. Automations rely on graph relations, never on folder shape; write only through caid; support dry-run; ship with a fixture-based test; and run on the OS scheduler. Everyday inbox sorting is part of ingest, not an automation.

**Question-driven pipelines** work the other way round from everyday ingest: they start from a viewpoint's question, measure which expectations fail, turn the gaps into targeted lookups, pull just enough to fill them (never a whole source), apply through the normal ingest safeguards, measure again and write a report note. Confluence is searched by the agent, never pulled.

The starter catalog includes vault scan and front matter repair, session sync, question-driven ingestion, weekly vault and improvement reviews, domain tree review, working memory digest, completeness and source link reports, and an ownership sweep after an org chart import.

## Agent work

### Contract

Agents use one contract, `cai-mcp`, so the same skills work in any agent that speaks MCP.

- **Orient** by loading the domain's skill before working in a domain.
- **Read** through search and traversal tools instead of grepping the vault.
- **Answer** a stakeholder question from a viewpoint; if none fits, create one so the next person reuses it.
- **Write notes** as plain files, except the link keys `entity_id` and `related_entity_ids`. **Write structure** (nodes, edges, note links, model changes) only through MCP tools.
- **Propose by default.** File changes to the core as proposals, and related changes as one change set. Use a tool that writes directly only when the user asks (D64).
- **Validate** notes after editing. A pre-commit hook that blocks schema errors in enforced folders comes later.
- **Cite** node IDs, marked core or working.
- Work without a running caid: the MCP server starts it on demand.

### Domain skills

Each domain has one top-down skill, assembled by `cai sync-agents` from three parts: the engine's generic **method** for that kind of domain, the workspace's **overlay** (how this company works in it) and a **header** generated from the model (root, hierarchy, types, cross-domain relations, expectations). An intent-router skill picks the domain first, loads its skill and looks for a fitting viewpoint. Skills guide agents but grant no permissions.

### Cross-reference procedure

When linking across domains: confirm the link is real and has evidence; use a catalog relation between the two types; reference both ends by node ID: an entity, or a note or a source where the catalog lists `Note` or `Source` (a note's DESCRIBES link too, with its role; caid writes the note's front matter when it applies); set confidence to how strong and established the relation is from the evidence, from a passing mention in a note to an organization-wide practice, or leave it out; file the link as a proposal, in one change set with related links (D64); to change an existing item, propose the full new values with evidence; to end a link that no longer holds, propose to retire it; store one edge per fact in the catalog's direction. Add a source for a URL first; an existing source with the same locator is reused. If no relation fits, propose a model change or `remember` a working edge. Never invent a core edge type, copy content into another domain's folders or nest folders across domains.

### Autonomy levels

This table is the single authority on what happens automatically (D4). Every action is logged with the level that allowed it. Agents cannot change settings. A level can be overridden per agent profile, domain, input type and target type. v1 ships one general profile (D37). The user's own actions in the Studio need no level.

| Level | Behavior |
| --- | --- |
| auto | The agent acts; logged and reversible |
| notify | The agent acts and the action is reported in notifications |
| propose | Queued until the user approves |
| blocked | Not available to agents |

| Action class | Default |
| --- | --- |
| Edit notes, except their link keys; create, rename or move nodes and notes (up to the bulk limit) | auto |
| Write to the core through MCP | propose: the write is stored as a proposal in the review queue |
| Write working items; classify and queue proposals | auto |
| Apply ingest items without a person deciding | propose |
| Re-read vault notes as an agent; a direct run when the user asks | propose: the run's note link changes and new entities wait in review as one batch; a direct run needs notify or auto (FEAT-075, product owner, Dec 17, 2026) |
| Decide queued edges; retire a node; edit a viewpoint | notify |
| Supersede a core edge | propose |
| Promote a working item; realize a target element; model changes; hard delete; bulk changes above the limit | propose |
| Merge a working node into a core node | propose, never auto |
| External writes of any kind | blocked in v1 |

No level depends on confidence (D60). At `auto` or `notify`, an agent's own core write applies at any confidence. Applying ingest items at `auto` applies only placement and classification at or above `classifier.auto_apply_score`; a core edge it writes is still a proposal. An agent changes a note link through the graph, never in the file: the change follows the levels above, and caid writes the front matter when it applies (D62). Agents propose by default. They call a tool that writes directly only when the user asks. Only the user raises a level, in the settings or for a profile (D64).

## Workspace lifecycle

A job change is a repeatable sequence, run from the CLI (the Studio only switches workspaces, D50): **create** the workspace (its own Git repository with an ignored `.state/`), **connect** platforms (credentials in the OS keychain), **model** (propose and approve a first model, add the first stakeholder questions as viewpoints), **ingest** the existing content, **work** in short question-driven cycles, and **retire** (archive with a graph backup, or wipe). Workspaces are isolated from each other; cross-company learnings enter the engine only as generic methods.
