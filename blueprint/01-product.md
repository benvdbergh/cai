---
id: "01"
title: Product
status: approved
owner: Product management
last_reviewed: 2026-11-28
---

# 01 — Product

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This document defines what the product does and what users need to accomplish with it: capabilities, workflows, business rules and acceptance criteria. It does not prescribe how anything is implemented (→ 04), how it looks (→ 02), or how data is shaped (→ 03).

## 1. Scope of this document

Owns: capability overview, search visibility behavior, working memory and promotion rules, the modeling and ingest workflows, the review queue, health checks, viewpoint and dashboard behavior, automations, agent behavior and autonomy levels, the workspace lifecycle.

Points elsewhere for: data structures and thresholds on confidence (→ 03), screens (→ 02), HTTP endpoints and MCP tools (→ 05), pipeline mechanics (→ 04), schedules and processes (→ 06), phasing (→ 07).

## 2. Capability overview

| # | Capability | Serves job (→ 00) | Detail |
| --- | --- | --- | --- |
| C1 | Search and grounded answers | Understand | Section 3 |
| C2 | Working memory with promotion | Remember | Section 4 |
| C3 | Source links to company platforms | Connect | Section 5 |
| C4 | Company model: domains, types, relations, expectations | Model | Section 6 |
| C5 | Ingest: cold start, everyday sorting, meeting notes and emails | Ingest | Section 7 |
| C6 | Review queue | Ingest, Model | Section 8 |
| C7 | Health checks and completeness | Keep quality visible | Section 9 |
| C8 | Viewpoints and domain dashboards | Browse and ask | Section 10 |
| C9 | Automations, including question-driven ingestion | Ingest, Keep quality visible | Section 11 |
| C10 | Agent work: domain skills, contract, autonomy | Understand, Remember, Ingest | Section 12 |
| C11 | Workspace lifecycle | Move | Section 13 |

Feature specs (`blueprint/features/`): C4 → FEAT-002 Model loader and validation (implemented), FEAT-003 Storage adapters and generated tables (implemented), FEAT-010 Generic edge model with confidence and reconciliation (implemented), FEAT-011 Baseline and target state, the relation vocabulary and the impact query (implemented), FEAT-022 Model proposal (proposed); C1, C8 → FEAT-004 Named query catalog with vocabulary expansion (implemented); C1 → FEAT-008 Hybrid search with ranking and domain filter (implemented), FEAT-014 Benchmark runner for caid search (implemented), FEAT-032 Email replay scoring harness (proposed); C2 → FEAT-012 Working layer with remember, resolution and promotion (implemented); C3, C5 → FEAT-007 Vault connector with change detection (implemented); C5 → FEAT-013 Ingestion of vault changes, with chunking (implemented), FEAT-021 Ignore one ingest item (proposed), FEAT-023 Scan, plan and apply (proposed), FEAT-024 Domain-first classifier (proposed), FEAT-025 Meeting and email extraction (proposed), FEAT-026 Ingest batches and revert (proposed), FEAT-029 Inbox classification (proposed), FEAT-030 Per-folder enforcement (proposed); C6 → FEAT-027 Review queue (proposed); C10 → FEAT-005 caid service skeleton (implemented), FEAT-006 Autonomy-level enforcement and the action log (implemented), FEAT-028 Session recorder (proposed), FEAT-031 Domain methods and generated skills (proposed); not tied to one capability: FEAT-009 Graph backups and restore (implemented), FEAT-016 API contract (implemented), FEAT-017 MCP server (implemented), FEAT-018 Operational CLI (implemented), FEAT-019 Local embedding provider (implemented), FEAT-020 `cai ingest run` (implemented), FEAT-048 Studio caid lifecycle (implemented).

## 3. Understand: search and grounded answers

**Default visibility.** Default search returns core, baseline nodes across all domains (D20).

- Nodes below the trusted confidence score are returned and marked as flagged.
- Edges below `confidence.trusted` are excluded unless a lower minimum confidence is set.
- Working items are returned only with `include_working`, ranked by priority.
- Target elements are returned only with `include_target`.
- `as_of` returns the edges that were valid on a date.
- A `domain` filter narrows results to one domain.
- Filters also exist for kind, layer, type, folder and minimum confidence.

**Ranking.** Results are ordered by relevance, layer and priority. Priority rises with use and falls with age; core items hold a floor so stable architecture does not decay, and unused working items fade to a low but non-zero priority. The formula and parameters are in 03 · Priority; the retrieval steps are in 04 · Search and retrieval.

**Grounding.** Every agent answer cites node IDs returned by the tools and marks each as core or working. An agent answers a stakeholder question by first looking for a viewpoint that fits (section 12).

**Acceptance.** Default search returns zero working-layer items (core purity, → 00 · Success metrics). The benchmark top-5 hit rate after the engine build is at least equal to the recorded baseline (→ 07).

## 4. Remember: working memory

The working layer holds short-term and unproven knowledge and connections on top of the core (layer rules → 03 · Layers).

**Writing.** An agent calls `remember` with a title, optional label, summary and optional free-text relations. The user can add items in the Studio. Optionally, ingestion extracts working items from notes without usable front matter (`working.extract_from_notes`, default off). Every working item stores its evidence and writer.

**Preferences.** Agent and user preferences are working nodes with the label `preference`, written with `remember` like any other working item. They rank by use and age like every working item, so an unused preference sinks in priority but is never deleted (D38).

**Resolution against core.** Before a working node is created:

- An exact match on title or alias (case-insensitive) reuses the core node; the relation attaches to it.
- Embedding similarity of 0.9 or higher (`resolution.merge_threshold`) creates the working node and queues a merge proposal.
- Otherwise a new working node is created.

**Promotion rules.** Promotion is governed by these settings and by the autonomy level of *Promote a working item to core* (section 12).

```yaml
promotion:
  min_evidence: 2        # distinct evidence references before a candidate is generated
  min_confidence: 0.4    # classifier confidence below which no candidate is generated
  auto_confidence: 0.85  # at autonomy level auto, promote without review at or above this
  per_type:              # optional overrides per target type
    Competitor: { auto_confidence: 0.9 }
```

- The candidate pass starts in Phase 2, with the classifier. After each ingest run and once a day, every working entity node with at least `min_evidence` references and classifier confidence of at least `min_confidence` becomes a candidate in the review queue, unless the autonomy level is `blocked`. Until that pass exists, promotion is `POST /working/{id}/promote`.
- At level `propose` (default) the user decides each candidate. At level `auto`, candidates at or above `auto_confidence` are promoted without review. Merges into a core node are never automatic.
- A rejected candidate is not proposed again until its evidence has grown by `min_evidence`.

What promotion does to the data (create or merge, edge handling) is in 03 · Lifecycle.

**Digest.** The weekly *Working memory digest* automation reports the top working items, promotion candidates and merge proposals (section 11).

## 5. Connect: sources and platforms

Every entity can be linked to where its detail lives. v1 connectors read; none writes.

| Platform | What the user gets in v1 |
| --- | --- |
| Vault (local file system) | Notes are the primary source; changes are picked up automatically |
| Confluence | Links only. An agent may search the linked spaces and cite page links as evidence. No sync, no publish, nothing copied into the vault |
| Jira | All work items in configured projects become lightweight nodes, read-only; Jira stays the system of record |
| Org chart | Manual import from a CSV or JSON export |

Connector behavior, source link semantics and sync cadence are in 05. External writes of any kind are blocked in v1 (section 12, autonomy levels).

## 6. Model: building the company model

**Model ownership.** The model belongs to the workspace; the engine supplies the method (→ 00 · Principles). File formats and rules are in 03.

**First model.** A first model is proposed from existing content (folder structure, front matter, headings, existing IDs, and in the first migration the CAI skill) using the modeling method, reviewed and applied by the user (D13). The proposal is made in this order: domains first, then types per domain, then relations (marking each domain's hierarchy relation and listing the cross-domain relations), then expectations. Starter models per framework are out of scope for v1.

**Evolution.** Model changes follow propose, review, apply, with a version bump. When several notes fit no type in a similar way, ingest queues a model proposal for a new type; when notes fit no domain, a proposal for a new domain. Removing or retyping a type that nodes use shows the affected nodes first. Model changes are `propose` by default (section 12).

**Working rules** (from enterprise-architecture practice). The methods teach these to agents; views and automations support them.

1. **Start from a stakeholder question.** Each cycle begins with a question, usually the `question` of a viewpoint. Model and ingest only what that question needs.
2. **Describe today first.** Add target elements only where a question is about change.
3. **Breadth before depth.** Populate every domain roughly, with a few well-linked entries, before deepening any one. The Matrix lens shows where breadth is missing.
4. **One thin slice first.** Trace one strategy or one product through all domains (strategy, capability or portfolio item, process, team, system) before adding detail. The Slice lens shows the trace and where it breaks.
5. **Traceability is the value.** A cross-domain link is worth more than an extra attribute inside a domain.
6. **Iterate in short cycles:** question, ingest for it, check completeness, review the queue, adjust the model.

**Methods shipped with the engine** (`methods/`, agent-neutral, no company facts):

- *Modeling enterprise entities:* how to choose and define entity types and relations, how granular to be, how to tell similar concepts apart (what a company sells versus what exists in code), naming, ID and template conventions, human-readable labels, how to group types into domains, how to choose a domain's hierarchy relation, the reference domain set, the relation vocabulary and the working rules above.
- *From input to model:* how to go from unfiltered input (notes, emails, meeting notes, pages) to entities and relations: decide the domain, extract candidates, resolve against existing nodes, assign a type from that domain (or another when the content spans several), relate, score confidence, record evidence, and route to the core, the working layer or the review queue.
- *Domain methods* (`methods/domains/`): one generic method per reference domain, plus a template for domains the workspace invents.
- *Cross-references* (`methods/cross-references.md`): the procedure in section 12.3.

**Notes are nodes too.** Hub notes, meetings, decks, documents and similar files are note nodes, not entity nodes. Each is linked by a DESCRIBES edge to the entity it describes (hub notes excepted, → 03 · Workspace folder layout).

## 7. Ingest: cold start and everyday sorting

One workflow, shown in the Ingest view (→ 02), serves two situations: in a new workspace it fits a large pile of existing content into the model (bulk adoption); afterwards it keeps sorting whatever arrives unsorted (inbox). The question is the same: which domain does this belong to, where does it sit in that domain, and what does it say? The platform writes what it is sure about and queues the rest. Nothing is dropped, and nothing is written without a diff the user could have seen first.

### 7.1 Inputs

| Input | How it arrives | Handling in v1 |
| --- | --- | --- |
| Existing folders | Notes already in the vault | Bulk adoption: scan, plan, apply by folder |
| Inbox folder | Files in a watched folder (`ingest.watch_folders`, default `TO BE SORTED`) | Classified on arrival; listed in the Inbox |
| Meeting notes | Markdown or text file in the inbox, or pasted text | The ingestion pipeline decides the node kind; a plain note is likely to become a note node. Decisions, named entities and follow-ups are extracted |
| Emails | Saved as Markdown or text in the inbox | The ingestion pipeline decides the node kind; a plain note is the likely case. Sender, date and subject are kept as source metadata |
| Pasted text | Pasted into the Studio | Written to the inbox, then ingested like any other file |
| Session output | Session recorder touch-list | Notes a session touched are listed first |
| Connector pulls | Jira, org chart | Same items and review objects; already typed, so rarely need sorting |

Files that are not text (images, PDFs, Office files) are listed as "needs text" and are not classified in v1; they are outside the *resolved* count and tracked separately.

### 7.2 Jobs and acceptance

| Job | What it must do | Acceptance |
| --- | --- | --- |
| Bring in what the user already has | Scan existing notes and propose domain, placement and links per folder as a dry run | Counts per folder (and per domain) of linked, planned and in review; ambiguous notes go to the review queue, never written |
| Sort what arrives | Classify each new inbox file on arrival and list it, ranked by confidence | A proposal exists within one poll interval plus classification time |
| Capture a meeting or an email | Extract decisions, entities and follow-ups and route each | Each extracted item shows kind, confidence, destination and source passage |
| Decide quickly where sure, carefully where not | Apply everything at or above `confidence.trusted` in one step; inspect the rest | Each item shows its evidence; domain, type, folder and link are editable before applying |
| Place the file correctly | Write minimal front matter and `entity_id`, move the file into the right place in its domain's tree, link the note node | Existing front matter keys are never overwritten without showing the change |
| Undo and audit | Record every applied batch and allow revert | A history lists each batch's files and graph changes |
| Watch progress and graduate folders | Show coverage per folder; switch a folder to enforced validation at `ingest.coverage_target` | Graduated folders raise errors for new unlinked notes |
| Tune how much happens by itself | Set the autonomy level of *Apply ingest items* (overridable per input type, folder and domain) | Automatically applied items appear in the batch history |

### 7.3 Classification behavior

The classifier works top-down. Confidence thresholds and the ambiguity rule are in 03 · Confidence.

1. It proposes a **domain** (from the domain's root folder, template tags, content and session context), then a **type** within that domain and a target entity, each with a confidence and a method.
2. Ambiguous notes, including notes whose domain is ambiguous, go to the review queue.
3. A note whose content clearly spans several domains is filed under the domain of what it mainly defines and linked to the others as supporting.
4. Content that describes something planned or desired is proposed as a target element and never replaces a baseline element. When later evidence matches a target element, a realization candidate goes to the review queue.
5. Below the floor no type is proposed: the note goes to the review queue as *unclassified* (it stays visible in the Inbox, and only extracted free-form items are created).

The processing steps are in 04 · Ingestion pipeline.

### 7.4 Cold start (bulk adoption)

1. **Scan:** inventory every note: parseable front matter, missing keys, legacy aliases, existing `entity_id`, folder, template tags. Excluded folders are skipped.
2. **Plan:** for each note, propose a domain, minimal front matter, a type from that domain, a placement in the domain's tree and links (including cross-domain links), each with a confidence and the evidence used. The plan is a dry-run diff.
3. **Apply by folder:** create note nodes, entity nodes and links for the approved part, and write `entity_id` and minimal front matter into those notes. Ambiguous items go to the review queue.
4. **Review:** the user and agents resolve the queue in the Studio or through MCP. Decisions are written to the graph.
5. **Graduate:** when a folder reaches its coverage target, switch it from adoption to enforced validation (enforcement rules → 03 · Validation tiers).

### 7.5 Everyday sorting (inbox)

1. **Arrive:** a file lands in a watched folder, text is pasted, or a note file is changed by hand. It is picked up at the next change check.
2. **Classify:** the classifier proposes a domain, then a type from that domain, a folder, the entity the note belongs to and the items found, each with a confidence and method.
3. **Decide:** the user applies the item, edits its placement, leaves it or ignores it. *Apply all trusted* applies every item at or above `confidence.trusted`; at autonomy level `auto`, items at or above `confidence.auto` are applied without a decision.
4. **Done:** the note is resolved: linked to an entity, in the review queue, or ignored by decision.

### 7.6 Items, batches and undo

An ingest item is one file or one pasted text. Items are derived, not stored: they are the note nodes in watched folders without an entity link, plus notes in a plan, with their cached proposals in `.state/cache/`. The Inbox is a filtered view of the review queue plus cached proposals. An ignored item is marked in the note node's `props` and recorded in the graph, so it is not proposed again.

An applied batch is one Git commit with the file moves and front matter changes, with the trailer `CAI-Batch: <id>`. Reverting a batch reverts that commit; the vault change check then ingests the difference. Whether any past batch can be reverted or only the latest is an open question (→ 07).

### 7.7 What is extracted and where it goes

| What was found | Destination |
| --- | --- |
| The note belongs to an existing entity | Note node linked to that entity; `entity_id` written to the note; the file is placed under the entity's domain root |
| A new entity or relation that fits the model, with enough evidence | Core layer, in the review queue while it waits on a person; applied at autonomy level `auto` at or above `confidence.auto` |
| A relation between entities of different domains | Cross-domain edge in the core layer at its confidence; in the review queue below the trust threshold; never a folder move |
| Content describing something planned or desired | Target element (state `target`) in the core layer, in the review queue while it waits on a person; never replaces a baseline element until realized |
| A free-form fact, action, question or idea | Working layer, with `created_by` set to the ingest run |
| Matches an existing working item | Updates that item (evidence, `last_seen`) instead of duplicating |
| Ambiguous domain, type or target (two candidates within 0.1) | Review queue as an unlinked note; nothing is written to the file |
| Looks like a duplicate of an existing note | Review queue as a merge proposal |
| Several notes that fit no type in a similar way | Review queue as a model proposal for a new type or relation |
| Several notes that fit no domain in a similar way | Review queue as a model proposal for a new domain |

**Assisting features.** The session recorder feeds ingest with the notes a chat touched and the graph reads it ran, so the classifier can use that context and the Ingest view lists what the user is working on first. In bulk adoption the per-folder table shows the same coverage figure as the Note coverage check.

## 8. Review queue

The review queue is a query over the graph, not a separate store. It holds:

- edges waiting for a decision, including cross-domain ones
- unlinked and unclassified notes
- ambiguous classifications (domain or type)
- promotion candidates and merge proposals
- model proposals
- realization candidates (a baseline match for a target element; on confirmation the element flips to baseline, → 03 · Baseline and target)

Decisions are confirm, reject, merge or reassign, written to the graph. Bulk-accept above a chosen confidence is available. A rejected proposal is never revived by automated classification (→ 03 · Front matter). Screens → 02 · Review queue.

## 9. Keep quality visible: health checks

Each check runs graph or file queries and returns a score from 0 to 100 plus the offending nodes. Every result can be cut per domain. Thresholds are defaults, tunable in the Settings panel. Node and edge checks apply to the core layer and the baseline state unless a viewpoint or lens says otherwise. Results use three bands everywhere: **ok**, **warn**, **fail**. Where snapshots are stored and how they are scheduled → 06 · Monitoring.

| Check | Measures | Default warn | Default fail |
| --- | --- | --- | --- |
| Note coverage | Share of in-scope note nodes linked to at least one entity node; count unresolved (not linked, not queued, not ignored) separately. Hub notes excluded | below 90% | below 70% |
| Front matter validity | Share of Tier 1 notes passing validation (Tier 0 reported separately) | below 95% | below 85% |
| Expectations | Per expectation: share of nodes of the type that satisfy it | below 70% | below 40% |
| Question readiness | For each viewpoint that names a question: share of its in-scope nodes that satisfy the expectations covering them | below 70% | below 40% |
| Viewpoint validity | Saved viewpoints that name a missing domain, type, relation or measure, and diagram positions that name a node that no longer exists | any | above 3 |
| Domain placement | Notes under a domain root whose primary entity belongs to another domain, and notes under a root linked to no entity (hubs excluded) | below 95% placed | below 80% placed |
| Hierarchy drift | Folders whose nesting differs from the domain's hierarchy relation; informational for domains whose hierarchy is not a clean tree | any | not applicable |
| Orphan nodes | Core entity nodes with no edge to another entity | above 5% | above 15% |
| Dangling references | `entity_id`, `related_entity_ids` or connector keys pointing at nothing | any | above 10 |
| Edges missing evidence | Core edges with an empty `evidence` list | any | above 5% |
| Unmapped relations | Catalog relations with no `vocabulary` term | any | not applicable |
| Low-confidence edges | Share of core edges below `confidence.trusted`; oldest age of edges waiting in the review queue | above 20% or older than 30 days | above 40% |
| Cardinality conflicts | Nodes with two current edges of a relation whose cardinality is `one`, within one state | any | above 5 |
| Staleness | Core notes with `last_modified` older than the limit, weighted by type | above 10% | above 25% |
| Source freshness | Time since last successful sync per scheduled connector (manual connectors excluded) | above 1 day | above 7 days |
| Source link integrity | Linked sources that disappeared, where the connector can verify; content-hash changes for sources whose content is pulled | any | above 5% |
| Duplicate detection | Pairs of core entity nodes of the same type with embedding similarity of 0.95 or higher | any pair | not applied |
| Working duplicates | Working nodes with similarity of 0.9 or higher to a core node, not yet merged or archived | above 10 | above 50 |
| Promotion backlog | Candidates and merge proposals waiting in the review queue | above 50 or older than 30 days | above 200 or older than 90 days |
| Inbox age | Files in watched folders without a decision | any older than 7 days | any older than 30 days |
| Projection in sync | Generic Node and Edge rows for core entities, notes and sources match the typed tables (same IDs, types, labels, common columns and props); working items excluded | not applicable | any difference |

Twenty-one checks in total. Each check is one file in `checks/` (engine built-ins, or workspace additions; → 03 · Workspace folder layout).

**Overall score.** A weighted mean of the check scores, with weights per node type, and optionally per domain, in `workspace.yaml`. A failed check turns its card red; it does not block agents from reading the vault.

**Completeness against expectations.** Expectations (→ 03 · Expectations) feed the Expectations check and the Completeness view (→ 02). Without declared expectations the view falls back to model-agnostic facts.

## 10. Browse and ask: viewpoints and domain dashboards

**Viewpoints.** A viewpoint is a saved, named view of the graph that answers one stakeholder question. The user or an agent creates viewpoints at any time. File format, layouts and measures are in 03 · Viewpoint definition; rendering and diagram editing are in 02 · Viewpoint layouts.

- A viewpoint selects and arranges; it never stores nodes. It runs as a named query from the same catalog as the Completeness view, so no free-form write queries exist.
- The `question` field is optional but recommended. A viewpoint that names a question can drive a question-driven pipeline (section 11) and is checked by Question readiness (section 9).
- The user creates, edits and deletes viewpoints in the Studio; agents use the viewpoint tools (→ 05). A viewpoint change alters no node, edge or type, so agents act on it at autonomy level `notify` by default.
- A diagram viewpoint is also an editor in the Studio. Edits are staged and applied to the model together after a diff (→ 02). Agents do not draw: they can create a diagram viewpoint and change the model through the usual tools and autonomy levels.

**Domain dashboards.** Each domain gets a default dashboard generated from `domains.yaml`: the hierarchy tree plus the cross-domain links panel. Dashboards are not viewpoints and are not listed with them. The engine ships generic view kinds (an org-chart view, a wiki-style browser) that render domain data loaded from the workspace; company data stays in the workspace. A dashboard can be duplicated into a viewpoint, and cannot be deleted while the domain exists. Screens → 02 · Domains.

**Agents use the same views.** What the user edits by hand in a domain dashboard is the blueprint agents sort new content by (section 12).

## 11. Automations

An automation is a versioned workflow with a trigger, steps and an output contract. The workflow file format and runtime are in 04 · Automation runtime. Automations rely on graph relations, never on folder shape.

**Rules.**

- Automations write files under the vault and the graph through caid. v1 has no external writes.
- Every automation supports dry-run, producing a diff the Studio can show first.
- Each ships with a fixture-based test (→ 06 · Testing and release).
- Schedules run through the OS scheduler (→ 06).
- Review notes go to the folder configured in `workspace.yaml` (`folders.reviews`).

### 11.1 Question-driven pipelines

Everyday ingestion sorts whatever arrives. A question-driven pipeline works the other way round: it starts from a stakeholder question and pulls in just enough to answer it. The question is the `question` field of a viewpoint, so one file tells the pipeline the scope (domains, types, relations), what a good answer needs (the expectations that cover those types) and what the answer will look like (the layout).

```yaml
id: ingest-for-question
trigger: manual            # or schedule, or event: viewpoint-with-question-saved
inputs:
  viewpoint: capability-heatmap          # a viewpoint that names a question
  sources: [jira, "vault/TO BE SORTED"]  # connectors and folders to pull from; default: all configured
  agent_search: [confluence]             # optional: linked wikis the agent step may search (v1: links only, no pull)
steps:
  - run: completeness.for-viewpoint     # 1. measure: which expectations fail, for which nodes
  - run: gaps.to-search-plan            # 2. turn gaps into targeted lookups (type, name, missing relation)
  - run: ingest.pull                    # 3. Jira and inbox items, limited to the plan
  - agent: extract-for-gaps             # 4. optional: fill the gaps from the pulled material and the agent_search wikis
  - run: ingest.apply                   # 5. apply at the autonomy level for ingest
  - run: completeness.for-viewpoint     # 6. measure again
  - write: "{{folders.reviews}}/{{date}}-{{viewpoint}}.md"   # 7. what changed, what is still open
outputs: [ note, health-snapshot ]
autonomy: propose
```

1. **Answered is measurable.** A question counts as answered when the expectations covering its scope are met at the warn threshold. Without expectations the pipeline only reports counts.
2. **Gap-driven, not source-driven.** The search plan lists what is missing and every lookup is targeted. A pipeline never ingests a whole source.
3. **Breadth before depth.** Gaps are ordered first by empty or unlinked types, then by missing cross-domain links, then by missing detail inside a type.
4. **Same safeguards as everyday ingestion.** Dry-run first, ambiguous items to the review queue, one revertible batch, autonomy levels from section 12.
5. **Progress is recorded.** Each run reports the question and the gaps before and after, so readiness per question can be trended.
6. **Agents can do both steps.** "Build me an overview of X" becomes saving a viewpoint followed by running `ingest-for-question`.
7. **Confluence is searched, not pulled.** In v1 the pipeline has no Confluence pull. Pages the agent step finds in the `agent_search` wikis become linked source nodes and evidence; their content is never copied into the vault.

### 11.2 Starter catalog

Everyday inbox sorting is native to the ingestion pipeline (section 7), not an automation.

| Automation | Trigger | Output |
| --- | --- | --- |
| Vault scan and front matter repair | Manual, per folder | Dry-run diff: inject minimal front matter, normalize keys, drop legacy aliases, suggest template tags |
| Session sync | End of an agent session | Touch-list of notes read or edited, proposed nodes and edges, working items written |
| Question-driven ingestion | Manual, or when a viewpoint that names a question is saved | Gap list, targeted ingest batch, before-and-after completeness, report note |
| Three-level improvement review | Weekly | Proposals at three levels, from session friction: (1) skill fixes, including domain overlays; (2) note and link fixes; (3) model changes |
| Weekly vault review | Monday 07:00 | Review note with health trend and top problems, per domain |
| Domain tree review | Monthly, or manual per domain | Dry-run list of folder moves that would align a domain's folders with its hierarchy relation, and notes under the wrong domain root; never applied automatically above the 25-file limit |
| Working memory digest | Weekly | Top working items, promotion candidates, merge proposals |
| Completeness report | Monthly, or manual per type or domain | Expectations below target with the failing nodes and missing paths, including cross-domain ones, plus the domain matrix and question readiness per viewpoint |
| Source link report | Daily | Linked sources that disappeared, changed content hashes, dead links |
| Ownership sweep | After an org chart import | Nodes whose owning unit was retired or removed, with proposed new owners |

## 12. Agent work

### 12.1 Contract

Agents use the vault through one contract, `cai-mcp` (tools → 05), so commands, skills and agent definitions keep working in any agent that speaks MCP.

- **Orient:** before working in a domain, the agent loads that domain's skill (12.2). `get_domain` supplies the live facts the skill refers to.
- **Read:** agents call `search_context` and `traverse` instead of grepping the vault. Results follow the default visibility in section 3; `get_model` tells the agent which domains, types, relations and vocabulary terms exist.
- **Answer a question:** the agent first looks for a viewpoint that fits. If none fits it creates one, so the next person or agent asking the same question reuses it.
- **Write, notes:** agents (Claude Code, Cursor, and others) and the user edit note files directly. Those edits do not go through cai-mcp.
- **Write, graph:** everything structural goes through MCP tools. `create_node` assigns the prefixed ID, applies the template and fills required fields. Changes to the model, including domains, go through `propose_model_change`.
- **Validation feedback:** after editing notes the agent calls `validate_notes`, which returns each error with field and rule. The Studio shows the same errors as diagnostics.
- **Commit gate:** a pre-commit hook runs a check on staged notes. It blocks Tier 1 schema errors only in enforced folders; warnings never block (→ 03 · Validation tiers).
- **Grounding:** every agent answer cites node IDs and marks each as core or working.
- **Without a running caid:** the MCP server starts caid on demand, so a terminal-only agent session works.

### 12.2 Domain skills

Each domain has one top-down skill, so an agent that starts working in a domain always has the same reference for how that domain works, how to place content in it and how it connects to the others. A domain skill is assembled by `cai sync-agents` (→ 05) from three parts:

| Part | Source | Holds |
| --- | --- | --- |
| Method | `methods/domains/<id>.md` in the engine (or the custom-domain template) | How this kind of domain works in any company: levels, how to tell its entities from neighboring concepts, typical mistakes. No company facts |
| Overlay | `model/domains/<id>.md` in the workspace | How this company works in the domain: which delivery framework applies and what its levels are called, how business units and departments are named, how portfolio items are broken down, what a strategy level means here |
| Header | Generated from `domains.yaml`, `types.yaml`, `relations.yaml` and `expectations.yaml` | The domain's root and hub, hierarchy relation and levels, types with ID prefixes, templates and placement hints, the cross-domain relations that leave and enter the domain, and the expectations that apply |

Every domain skill has the same structure:

1. Purpose and scope of the domain, and what does not belong in it.
2. The hierarchy: levels, what sits at each level, and how folders mirror it.
3. Types in the domain, with templates and where their notes live.
4. How to place new content: decide it belongs here, pick the type, find the parent, choose the folder, write the front matter.
5. Connections to other domains: the cross-domain relations from the header, each with a one-line reading.
6. Expectations: what a complete entry in this domain looks like.
7. Working memory, core and target in this domain: what to `remember`, when it is ready to promote, and when planned content belongs as a target element.
8. Common mistakes.

Every domain skill ends with: for any link to another domain, follow the cross-reference procedure.

An **intent-router skill** picks the domain first (or asks `where_does_this_belong` when it is unclear), loads that domain's skill, and for a stakeholder question first looks for a viewpoint that answers it. Custom domains get a skill from the same template; no engine change is needed. Skills are data, not authority: overlays and headers guide agents but grant no permissions.

**The existing `cai` skill** shrinks to an intent router. What it carries about the company's model (types, templates, rubrics) moves into the workspace `model/` and notes; what it says about how the company works per area moves into the domain overlays; the generic method moves into the engine's methods; everything it loads from scripts moves into the engine. Where each kind of capability lives (native or skill) → 04 · Native versus skill.

### 12.3 Cross-reference procedure

Shared by every domain skill and shipped as the method `methods/cross-references.md`. It applies the rules in 03 · Cross-domain references:

1. Decide whether the link is real: does one entity of this domain relate to a specific entity of another domain, with evidence?
2. Look up the catalog (`get_model`, or the header's cross-domain table) for a relation between the two types.
3. Reference both ends by node ID, never by path or title. Use `set_edges` for the edge; use `related_entity_ids` in front matter for weak links from a note.
4. Set confidence and evidence honestly. Below the trust threshold the edge waits in the review queue; do not raise confidence to avoid review.
5. Store one edge per fact, in the catalog's direction.
6. If no relation exists, call `propose_model_change` for a new relation (pick its vocabulary term first, then a company name), or `remember` a free-text working edge while waiting. Never invent a core edge type.
7. Do not copy content into another domain's folder tree and do not nest folders across domains. Put the content where its own domain says and link to it.
8. After linking, check that the expectations that cross this boundary now hold, and mention unresolved ones in the answer.

### 12.4 Autonomy levels

Four levels, set per action class in the Settings panel (stored in `workspace.yaml`). This table is the **single authority** on what happens automatically (D4). Every action is logged with the level that allowed it. Agents cannot change settings.

| Level | Behavior |
| --- | --- |
| auto | The agent acts; the action is logged and reversible |
| notify | The agent acts; the action is reported in notifications |
| propose | The action is queued as a proposal until the user approves it |
| blocked | Not available to agents |

Follow-on work after a completed review decision is reported as a notification.

| Action class | Default |
| --- | --- |
| Edit notes in the vault | auto |
| Create, rename or move nodes and notes (up to 25 files) | auto |
| Agent writes to the core through MCP (`create_node`, `update_node`, `set_edges`) | auto; edges and classifications below the trust threshold wait in the review queue |
| Write working-layer nodes and edges (`remember`) | auto |
| Classify and queue proposals (write proposed items to the review queue) | auto |
| Apply ingest items without a person deciding (file moves, front matter, nodes and edges) | propose; at level `auto`, items at or above `confidence.auto` are applied and the rest queued |
| Decide edges waiting in the review queue | notify |
| Supersede a core edge | notify at confidence 0.7 or above, propose below |
| Promote a working item to core | propose; at level `auto`, candidates at or above `promotion.auto_confidence` are promoted |
| Merge a working node into a core node | propose (never auto) |
| Retire a node (deprecate or archive) | notify |
| Hard-delete nodes, or change more than 25 files in one action (including a folder move) | propose |
| Model changes (domains, types, relations, expectations) | propose |
| Create, edit or delete a saved viewpoint | notify |
| Realize a target element (flip it to baseline) | propose |
| External writes of any kind | blocked in v1 (Jira writes and Confluence publishing included) |

**Overrides.** A level can be overridden per agent profile (a skill declares the profile it runs under, for example a curator profile with `auto` for bulk acceptance of queued edges), per domain, per input type (for example email) and per target type. Actions the user performs in the Studio are not agent actions and need no level. v1 starts with one general profile that uses the defaults above; further profiles (such as a curator) are added when a skill needs one (D37). The defaults are assumptions to tune.

## 13. Workspace lifecycle

A job change is a sequence of seven operations, each available from the Studio wizard and, where listed in 05 · Operational CLI, the CLI.

1. **Create:** scaffold `workspaces/<name>/` from a template with an empty `model/`, initialize a Git repository that ignores `.state/`, and write a starter `workspace.yaml`.
2. **Connect:** declare connectors (the vault root, Jira projects, the org chart, Confluence link settings), excluded folders and connector mappings in `workspace.yaml`; store credentials in the OS keychain under a workspace-scoped name.
3. **Model:** propose, in order, domains (starting from the reference set and adapted to the material), types per domain, relations (each domain's hierarchy relation and the cross-domain relations) and expectations, from a sample of existing content following the modeling method (section 6). The user reviews and applies it, then writes or generates the domain overlays. First stakeholder questions are added as viewpoints; they steer what to ingest next. Ingest refines the model later.
4. **Ingest:** fit existing content into the model (section 7). This step matters most.
5. **Build:** run the ingest (`cai ingest run`): connectors, validation, graph and indexes, and the first health snapshot.
6. **Work:** activate the workspace; agents and the Studio see only that company's context. `cai sync-agents` generates the domain skills. Work runs in short cycles: a stakeholder question, a question-driven ingest for it, a look at the Completeness view, a pass through the review queue, and a model adjustment where the evidence calls for one.
7. **Retire:** `cai workspace archive <name>` zips the workspace folder, including a graph backup, and drops `.state/`; `cai workspace wipe <name>` deletes the folder and its keychain entries, after confirmation.

Workspaces are isolated from each other (→ 04 · Workspace isolation). Cross-company learnings enter the platform repository only as generic methods.

**Acceptance.** New company workspace to first useful search in under 1 working day (→ 00 · Success metrics).

## 14. User stories

Derived from the jobs in 00; each states the observable acceptance from this document.

| ID | As the maintainer, I can... | Acceptance |
| --- | --- | --- |
| US1 | ask any agent a company question and get an answer citing node IDs | Section 3; top-5 benchmark |
| US2 | have an agent remember a fact without polluting the core | Default search shows no working items |
| US3 | see a working item proposed for promotion once it has two pieces of evidence | Section 4 |
| US4 | link an entity to its Jira items and Confluence pages | Section 5 |
| US5 | get a proposed model from my existing notes and approve it | Section 6; 03 · Integrity constraints (0 model validation errors) |
| US6 | run a scan of the vault and see per-folder counts before anything is written | Section 7.2 |
| US7 | drop a meeting note in the inbox and see extracted decisions, entities and follow-ups with destinations | Section 7.2 |
| US8 | apply everything above the trusted score in one step and revert the batch | Sections 7.5, 7.6 |
| US9 | see which expectations fail and for which nodes, per domain | Sections 9, 10; 02 · Completeness |
| US10 | build a viewpoint for a stakeholder question and see how ready the data is | Sections 9, 10 |
| US11 | have an agent sort new content using the same domain dashboards I edit | Sections 10, 12.2 |
| US12 | start a new workspace for a new employer and reach a first useful search within a day | Section 13 |

## 15. Feature dependencies

- Search (C1) needs ingested nodes; its quality needs the model (C4) and embeddings (→ 04).
- Ingest (C5) and the review queue (C6) need a model with at least one domain and type; without a model, notes are indexed as plain text and queued as unclassified.
- Viewpoints and dashboards (C8) need domains and types; the question-driven pipeline (C9) needs a viewpoint that names a question and expectations that cover its scope.
- Completeness and the Expectations and Question readiness checks (C7) need `expectations.yaml`.
- Promotion (C2) needs the classifier from C5.
- Domain skills (C10) need domains, types, relations and overlays.
- Connectors (C3) feed C5 and need workspace connector mappings.

Sequencing and phase gates → 07.

## 16. Settings owned by this document

| Key | Default | Meaning |
| --- | --- | --- |
| `folders.inbox` / `ingest.watch_folders` | `["TO BE SORTED"]` | Watched inbox folders |
| `folders.reviews` | `reviews` | Folder for generated review notes |
| `ingest.coverage_target` | 0.95 | Coverage at which a folder can graduate |
| `ingest.extract` | `[decisions, entities, actions]` | What is extracted from notes |
| `ingest.bulk_limit` | 25 files | Approval needed above this in one action |
| `confidence.auto` | 0.85 | At autonomy level `auto`, apply ingest items at or above this |
| `autonomy.<action class>` | per table in 12.4 | Level per action class, with overrides per agent profile, domain, input type and target type |
| `promotion.min_evidence` | 2 | Evidence references before a candidate |
| `promotion.min_confidence` | 0.4 | Classifier confidence below which no candidate is made |
| `promotion.auto_confidence` | 0.85 | At level `auto`, promote at or above this |
| `promotion.per_type` | none | Overrides per target type |
| `resolution.merge_threshold` | 0.9 | Embedding similarity that queues a merge proposal |
| `working.extract_from_notes` | off | Extract working items from notes without usable front matter |
| `health.thresholds.*`, `health.weights.*` | tables in section 9 | Warn and fail thresholds and score weights |

## 17. Decisions owned by this document

| # | Decision |
| --- | --- |
| D4 | The autonomy table is the single authority on automatic behavior, set from the Settings panel with sensible defaults. The separate `ingest.mode` and `promotion.mode` settings are removed; their behavior is autonomy levels plus an `auto` confidence threshold. |
| D9 | "Stale owner sweep" becomes "Ownership sweep" (nodes whose owning unit was retired). |
| D13 | The first model is inspired by the CAI skill and/or proposed by an agent from the current vault; this is the first migration step. |
| D20 | Default search returns core baseline nodes, flags those below the trusted score, and excludes edges below `confidence.trusted` unless a lower minimum confidence is set. |
| D35 (part) | Edges missing evidence and Unmapped relations become health checks (22 in total). The Slice lens, the Relation vocabulary view and Studio surfaces from the same decision are in 02. |
| D37 | v1 starts with one general agent profile that uses the default autonomy levels; further profiles are added when a skill needs one (was Q3). |
| D38 | Agent and user preferences are working nodes with the label `preference`; they rank and sink like other working items and are never deleted, and there is no separate pinned file (was Q6). |
