---
id: "04"
title: Architecture & Technology
status: approved
owner: Architecture
last_reviewed: 2026-11-22
---

# 04 — Architecture & Technology

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This document describes how the application is technically structured and how its components work together: the system, the technology choices, the backend mechanics, the security architecture and the decisions behind them. What the product does is in 01; the data structures are in 03; the interface contracts are in 05; running it is in 06.

## 1. Scope

Owns: architectural principles, components, technology stack, the engine and workspace boundary, caid's responsibilities and internal mechanics (ingestion pipeline, change detection, retrieval, query layer, storage, persistence, embedding, automation runtime), the front-end architecture, native versus skill, workspace isolation, security architecture, architecture decisions and prior art.

## 2. Architectural principles

Product principles are in 00. The principles that shape the technical design:

1. **The graph is the source of truth for structure and memory; notes and platforms hold the detail.** The graph never stores note bodies. The live graph is the database. Embeddings, chunks, usage counters and caches are derived (→ Persistence).
2. **Typed storage, one search surface.** The workspace's types and relations generate the database schema; generic tables serve search and type-agnostic traversal (→ Storage architecture).
3. **Native or skill, by a simple rule.** Deterministic work that needs state, indexes or identical behavior in every agent is native; judgment and writing quality stay in skills (→ Native versus skill).
4. **One workspace is one folder tree and one Git repository** for notes, model and settings; the live graph, indexes, caches and logs sit in an ignored `.state/` (layout → 03 · Workspace folder layout).
5. **Thin front end, fat service.** The Studio renders views; all logic sits in a local service used by agents, the Studio and the operational CLI (→ Frontend architecture).
6. **Agent-agnostic by contract.** Agents edit note prose as plain files and use the MCP tools for everything structural (contract → 01 · Agent work; tools → 05).
7. **Loopback only, token required.** Services bind to loopback only and require a per-session token (→ Security architecture). This implements the local-first principle in 00.

## 3. System overview

Everything runs on one workstation. Network traffic leaves only for the company's own systems and, optionally, a hosted model provider (→ 06 · Network). The companion diagram `architecture/cai-deployment-architecture.html` draws the same topology. The functional map `architecture/cai-functional-architecture.html` groups every feature spec by the job it serves and the record it writes.

### 3.1 Components

| Component | Role | Interface |
| --- | --- | --- |
| Studio | VS Code extension with views for ingest, review, domains, viewpoints, working memory, completeness, health, connectors, settings and automations. First UI target is VS Code; Cursor support follows | HTTP and server-sent events to caid |
| caid (engine service) | Single local process and the only writer of the graph database: query, validate, classify, ingest, rank, promote, run checks and automations; hosts the review queue and the connectors | HTTP on 127.0.0.1:7421 |
| cai-mcp | Context search, graph, working-memory, review, model, domain, viewpoint, ingest and structural tools for any agent | MCP over stdio, stateless proxy to caid; one instance per agent session |
| cai (operational CLI) | The few commands that hooks, the OS scheduler, install and tests need | Command line; uses caid, or runs one-shot |
| Connectors | Pull or link knowledge from company platforms into notes and nodes. v1: vault (local file system), Confluence (links only), Jira, org chart | Run inside caid, one interface; credentials from the OS keychain |
| Session recorder | Agent hooks that log which notes a chat read or edited, as context for classification | Hook scripts calling `cai session record` |
| Local embedding model | Embeds note summaries and chunks | Ollama-compatible API on 127.0.0.1:11434; replaceable by a hosted API |
| Workspace store | One company's notes, model and settings (Git), plus the live graph database, caches and logs (`.state/`, ignored) | Files under `workspaces/<name>/` |

Tool, endpoint and command catalogs are in 05. The processes, ports and start-up behavior are in 06.

### 3.2 Single writer

The embedded database allows one writer, so one caid instance owns `.state/db/`. A second caid (including a one-shot CLI) on the same workspace refuses to start and defers to the running one. The CLI uses caid if running, otherwise runs as a short-lived caid instance holding the database lock.

### 3.3 Typical flow

The user or an agent edits a note, or a source changes. The vault connector's change check or another connector hands it to the ingestion pipeline (→ Ingestion pipeline), which parses the file, decides its domain, links a note to an entity node (or records a link with a confidence score), reconciles the result with the graph, updates indexes and emits an event. Ambiguous items land in the review queue. A file in a watched inbox folder, or text pasted into the Studio, takes the same route. An agent can call `remember` at any time to add working-layer knowledge. The Studio refreshes, and the next agent query sees the new context.

## 4. Technology stack

| Concern | Choice |
| --- | --- |
| Engine and extension language | TypeScript; connectors may wrap native or Python libraries |
| Runtime and tooling | Node.js 26 LTS for development and CI, code limited to the Node 22 API so it also runs in the VS Code extension host; npm; Vitest for unit tests (D45) |
| Storage | One embedded database holding a graph, a vector index and a full-text index, behind two interfaces (GraphStore, VectorStore); an embedded graph database with vector and full-text extensions (LadybugDB) is the first implementation of both |
| Query language | Cypher templates from a named catalog (→ Query layer) |
| Agent interface | MCP over stdio |
| Front end | VS Code extension with webviews; Cursor verified after v1 (D24) |
| Embeddings | Local Ollama-compatible model; hosted API optional |
| Source control | Git for the platform repository and each workspace |
| Secrets | OS keychain |
| Local ports | 7421 (caid), 11434 (embedding); defaults, changeable in `workspace.yaml` (→ 06) |

Technology assumptions to verify in Phase 1 (vector and full-text extension behavior, relationship tables spanning several node tables) are tracked in 07 · Assumptions to verify.

## 5. Engine and workspace boundary

The platform repository is portable and never contains company data; the workspace repository is per company and disposable. Test fixtures are fictional or anonymized.

**Platform repository.** The platform code lives in this repository (`cai`), next to the blueprint and the designs, so the blueprint and the code it describes change in the same pull request.

```text
cai/
  blueprint/        the product knowledge base (documents 00 to 07, feature specs)
  design/           Studio and deployment designs (not part of the blueprint)
  schema/           engine schemas: node, edge, front matter, model file formats
  engine/           caid: model loader, graph and vector adapters, ingestion pipeline
                    (scan, plan, classify, extract, apply), ranking, promotion,
                    review queue
  connectors/       vault/, confluence/ (links), jira/, orgchart/
  checks/           built-in health checks (one file per check)
  automations/      built-in workflows, versioned, with tests
  methods/          agent-neutral skills: modeling method, input-to-model method,
                    cross-references, relation vocabulary guidance, domains/
                    (one generic method per reference domain, plus a template)
  mcp/              cai-mcp server
  cli/              cai operational CLI
  studio/           VS Code extension
  tools/            benchmark tools (benchmark/), release scripts
  tests/fixtures/   fictional or anonymized sample workspaces for tests
```

**Where each thing lives**

| Item | Engine | Workspace |
| --- | --- | --- |
| Domains, their folder roots and hierarchy relations | Never | `model/domains.yaml` |
| Entity types, relations, ID prefixes, templates, placement hints, expectations | Never | `model/` |
| Modeling, input-to-model, domain and cross-reference methods | `methods/` | Never |
| This company's way of working in a domain | Never | `model/domains/<domain>.md` |
| Saved viewpoints | Never (the domain dashboards are generated) | `model/viewpoints/` |
| Org chart, products, notes, folder structure | Never | Always |
| Nodes, edges, review decisions, working memory | Never | `.state/db/` (the live graph) |
| Connector configuration (vault root, project keys, mappings), excluded folders, folder names | Never | `workspace.yaml` |
| Ranking, promotion, resolution, ingest, autonomy and Studio appearance settings | Defaults | `workspace.yaml`, edited in the Studio Settings panel |
| Credentials | Never | OS keychain entry reference only |
| Embeddings, chunks, usage counters | Never | `.state/`, rebuilt or reset when lost |
| Typed tables, generic tables, labels | The generator and the projection mechanism | Declared in `model/`; built in `.state/db/` |
| Health checks and automations | Built-ins | Additions in `checks/` and `automations/` |

The left column follows 00 · Boundaries; no automated check enforces it (D47). The workspace layout itself is in 03.

## 6. Responsibilities of caid

caid serves one active workspace at a time on 127.0.0.1:7421. It:

- Loads `workspace.yaml` and the model, and refuses to start on an invalid workspace config or model, including a type without a domain, a missing or nested domain root, or a hierarchy relation that leaves its domain.
- Generates the typed schema from the model and keeps the generic projections in step.
- Runs the vault change check and scheduled connector syncs while it runs.
- Runs ingestion, classification, validation, ranking, promotion, health checks and automations.
- Owns the review queue: a query over the graph (edges waiting for a decision, unlinked notes, ambiguous classifications, promotion candidates, merge proposals, model proposals, realization candidates). Decisions are written to the graph.
- Turns arriving inbox files and pasted text into ingest items with proposals, and records each applied batch so it can be reverted.
- Enforces autonomy levels (table → 01 · Autonomy levels) and logs each action.
- Serves search, graph queries, domain views and health data, and streams events.

## 7. Ingestion pipeline

Eight steps. Product behavior around them (inbox, bulk adoption, batches) is in 01 · Ingest.

1. **Detect a change:** the vault connector's change check, and scheduled delta queries for remote sources.
2. **Normalize:** connectors write or update notes under the vault with a source link, or upsert nodes of the type named in their mapping.
3. **Parse:** read front matter, decide the node kind (→ 03 · Node kinds), assign a validation tier. Excluded folders are skipped; non-text files are listed as "needs text".
4. **Link or classify:** a note with `entity_id` is linked to that entity. Otherwise the classifier works top-down (domain, then type and target entity) as specified in 01 · Classification behavior.
5. **Reconcile:** each new edge or node is compared with the graph; exactly one outcome follows: add, update, supersede or ignore (→ 03 · Lifecycle).
6. **Resolve edges:** `related_entity_ids`, connector keys and source references become edges at their confidence, including cross-domain edges. Those below the floor are dropped, those between floor and trust wait in the review queue. A hierarchy relation inside a domain is resolved the same way.
7. **Embed:** changed notes and node summaries only; delete vectors of removed notes (→ Embedding).
8. **Emit:** emit an event.

## 8. Change detection

Git first, no always-on watcher, so a manual vault-file change is knowledge ingestion (→ 01 · Everyday sorting). For a vault inside a Git repository, caid stores the last indexed commit in `.state/last-commit`. A check runs `git diff --name-status <last>..HEAD` and `git status --porcelain` scoped to the vault, then re-ingests only the files listed. Deleted and renamed files update their nodes and links. A moved folder is a set of renames, so nodes keep their IDs, and the domain is re-derived from the new location only for notes without a primary link. A vault that is not in a Git repository falls back to a content-hash scan.

- **Triggers:** post-commit, post-merge and post-checkout hooks call the CLI. While the Studio is open, a poll every 5 seconds picks up saved but uncommitted edits, including new files in the inbox. When caid is stopped nothing runs; the next start catches up from the diff.
- **Cost:** milliseconds at the current size; idle CPU is effectively zero.
- **Limits:** unsaved editor buffers are not seen. An optional lightweight file watcher on the vault can trigger the same check (off by default).

## 9. Search and retrieval

A query runs three steps. Result visibility rules (core, baseline, flags) are product behavior in 01 · Understand; the rank inputs are defined in 03 · Priority.

1. **Find nodes:** full-text search on title, summary and aliases and vector search on `Node.embedding` run in parallel and are fused by reciprocal rank fusion (k = 60). The full-text index makes IDs, acronyms and Jira keys findable. Visibility and the request filters apply to each list before the fusion. A row that search does not return does not change the score of another row. The engine asks for the top 200 candidates and raises the count until enough rows survive; when the database supports filtered vector search, the kind, layer and domain filters are applied in that search. Search does not traverse. Traversal is `POST /graph/traverse` (later, → 07 · G5).
2. **Find passages:** the same full-text and vector search over `Chunk`, fused the same way. A passage is kept when its note passes the request filters. `type` is the exception: it keeps a passage whose chunk lists that entity type, and `Note` keeps passages of any note.
3. **Rank:** `fused_score × layer_weight × priority`.

Priority is recomputed after every ingest run and once a day.

## 10. Query layer

Graph queries run from a named catalog of parameterized, read-only Cypher templates (for example `completeness`, `domain-tree`, `impact`, `gap`); no free-form write queries exist. Viewpoints run as named queries from the same catalog.

**The vocabulary in queries.** Named queries are written once in terms of the relation vocabulary (→ 03 · Relations and vocabulary) and expanded per workspace when prepared: `{term:serving}` becomes the relationship tables whose catalog entry declares `vocabulary: serving` (reversed where `inverse: true`). A workspace that maps a different relation name to `serving` changes no query.

- Search, ranking and neighborhood queries use the generic projections and need no expansion.
- Completeness, gap and impact queries use the typed tables.
- Expansion is deterministic and cached per model version.

## 11. Storage architecture

One embedded database holds the graph, the vector index and the full-text index. The engine talks to it through two interfaces (GraphStore, VectorStore); the first implementation of both is an embedded graph database with vector and full-text extensions. Table and column structures are in 03 · Storage structure.

- Typed tables and generic projections are written in one transaction, so they cannot disagree. The Projection in sync check verifies it (→ 01).
- A graph operation that takes several writes (reconciling an edge, supersede, realization, promotion, merge) runs as one transaction too, so it applies completely or not at all (D49).
- The generic tables hold the only embeddings; there is one vector index on `Node.embedding` and one on `Chunk.embedding`.
- If keeping the generic tables in step proves costly, they can shrink to the search columns only (an assumption to confirm, → 07).
- At the expected size (under 20,000 nodes) search is fast (→ 06 · Scalability and performance).

## 12. Schema generation and migration

The typed schema is derived from `model/`, so it changes when the model changes. Applying a model change (`POST /model/apply`; approval is a person's decision in the Studio):

1. generates the new tables or columns;
2. migrates the live database, adding tables and columns in place where the database supports it and rebuilding the affected tables to rename or retype;
3. regenerates the projections.

FEAT-022 returns step 1 as a plan. Steps 2 and 3 are not built yet (→ 07).

Upgrading the platform itself is `cai migrate` (→ 06 · Install and upgrade).

## 13. Persistence

The live graph is the database. Backups of the graph are daily or manual. If `.state/` is lost, restore the graph from a backup (→ 06 · Backup and recovery). Embeddings, chunks, usage counters and caches are derived.

## 14. Embedding

Embedding is lazy: only changed notes and summaries, in batches of 16 chunks. The local embedding model starts on demand and stops after 10 minutes idle (`embedding.idle_minutes`, → 06). Embeddings come from title and summary for entity and note nodes (source nodes have none) and from heading sections for chunks. The model is replaceable by a hosted API (→ 05 · Providers).

## 15. Automation runtime

An automation is a versioned workflow file with a trigger, steps and an output contract. It lives in `automations/` (engine) or the workspace's `automations/`, runs in caid, and is independent of any agent's config folder. Steps are deterministic (queries, file edits, connector calls) or agent steps that call a model through the configured provider (`agent.provider`, → 05).

```yaml
id: weekly-vault-review
trigger: { schedule: "0 7 * * MON" }   # or event, manual
inputs: { scope: all }
steps:
  - run: check.all
  - run: query.stale-notes
  - agent: summarize-findings      # optional model step
  - write: "{{folders.reviews}}/{{date}}.md"
outputs: [ note, health-snapshot ]
autonomy: auto                     # one of the 01 · Autonomy levels
tests: tests/weekly-vault-review.yaml
```

Rules, the starter catalog and the question-driven pipeline are in 01 · Automations. Scheduling and testing are in 06.

## 16. Frontend architecture

The Studio is a VS Code extension. Its views are webviews that call caid and subscribe to its event stream; it holds no vault logic. The extension registers the MCP server in the IDE it runs in and never calls a model: where it offers to build something from a question, it hands the question to the IDE's agent session through MCP. Running the same package in Cursor is verified after v1. Views and interactions are in 02.

## 17. Native versus skill

Deterministic work that needs state, indexes or identical behavior in every agent is native; judgment and writing quality stay in skills. A skill becomes native only when its steps stop needing judgment.

| Capability | Platform native | Stays an agent skill |
| --- | --- | --- |
| Placement and conventions | Domain roots, placement hints, descriptions and templates from the model, served by `where_does_this_belong` | Applying them to an ambiguous request |
| Domains | Declaration, validation, derivation of a node's domain, placement and drift checks, the Domains group, the generated skill header | The domain method and overlay; deciding which domain ambiguous content belongs to |
| Cross-domain links | Catalog check, edge creation, confidence, review queue | The cross-reference procedure: judging whether a link is real and which relation fits |
| Viewpoints | Storage, validation, query engine, rendering, MCP tools | Deciding which question a viewpoint should answer and how to lay it out |
| Baseline and target | State handling, realization candidates, gap and impact queries | Deciding whether content describes today or a plan |
| Front matter, IDs, validation | Parse, validate, normalize, generate IDs | None |
| Classification and linking | Rules, confidence scoring, reconciliation, review queue | Judging items the queue sends back |
| Modeling | Model loader, validation, schema generation, proposals and apply | The modeling method: proposing domains, types, relations and expectations from material |
| Input to model | Pipeline, routing, resolution | The input-to-model method for hard cases |
| Working memory | Storage, resolution, ranking, promotion mechanics | Deciding what is worth remembering |
| Graph reads and writes, search | All of it, through MCP | Query language stays out of agents entirely |
| Connector sync | All of it | None |
| Session intel | Recorder, touch-list, classification packet | The improvement review's judgment |
| Drafting documents | Templates and structure checks | The writing itself, by editing the note file |

## 18. Workspace isolation

caid holds one active workspace; switching closes the previous database first. No state is shared across workspaces: separate domains, models, graphs, caches, logs and keychain entries. Cross-company learnings enter the platform repository only as generic methods.

## 19. Security architecture

v1 has no accounts or permissions (D6), so safety comes from keeping everything local and the surface small.

- **Loopback only.** caid binds to 127.0.0.1, rejects non-local origins and requires a random per-session token in a user-only file. The Studio, cai-mcp and the CLI read the token from that file.
- **Secrets in the keychain.** `workspace.yaml` holds only a keychain entry name; logs redact tokens.
- **The actor header is trusted, not proven.** caid treats a call as an agent's when cai-mcp sends `CAI-Actor: agent`; a caller with the token that leaves it out is the user. An agent that can run commands as the same OS user can read the token file and call caid directly, outside the autonomy levels. v1 accepts this: everything runs as one local user with no accounts (D6), and the levels bound agents that use cai-mcp, the one contract agents are given.
- **Read-only queries.** Graph queries run from a named catalog with parameters; no free-form write queries are exposed to agents.
- **Writes are visible.** Notes and model files change as files and appear in Git history; graph changes go through caid. The pre-commit hook blocks Tier 1 schema errors in enforced folders.
- **Working memory is untrusted by default.** Working items carry writer and evidence and are excluded from default search, so content from an untrusted source cannot reach default answers until promoted.
- **Autonomy levels bound agents.** Every action is logged with the level that allowed it (table → 01 · Autonomy levels). Hard deletes, bulk changes, folder moves above the file limit, model changes (including domains) and merges into core need approval by default. External writes are blocked in v1; a later external write needs a previewed diff and approval.
- **Skills are data, not authority.** Autonomy levels apply regardless of what a skill says; agents cannot change settings. Tools that change settings, autonomy or the workspace are not exposed to agents (→ 05).
- **Data leaves the machine only by choice:** a hosted embedding or model provider. The Studio shows an indicator when the active workspace uses one.

Operational handling of employer data is in 06 · Operational security.

## 20. Architecture decisions and trade-offs

**Why not an existing agent-memory layer.** Those layers extract free-form entities and own their store, while this platform needs a typed core defined by each workspace and a live graph in the local database. It adopts these ideas instead:

| System | Idea adopted | Where it lands |
| --- | --- | --- |
| Graphiti | Edges carry when a fact was true and when it was recorded; superseded facts stay; every fact traces to evidence | `valid_from`, `valid_to`, `recorded_at`, `evidence` (→ 03 · Columns); `as_of` queries |
| Mem0 | A write is compared with existing memory and ends as add, update, supersede or ignore | Reconcile step (→ 03 · Lifecycle) |
| Hindsight | Retrieval combines lexical and entity matching with vectors | Full-text index and reciprocal rank fusion (→ Search and retrieval) |
| Letta | Memory has tiers: stable core context and a larger searchable store | Core and working layers (→ 03 · Layers) |
| A-MEM | New memories are linked to existing ones and enrich them | Resolution against core, merge proposals, `related_entity_ids` (→ 01 · Remember; 03 · Front matter) |
| Cognee | Extracted entities are checked against an ontology before they count | The classifier checks candidates against the workspace model's domains, types and relations before promotion |
| Hermes built-in memory | Small, human-readable, curated memory the user can inspect | The Working memory view, with evidence on every item (→ 02) |

**Design basis (informative).** The modeling method, the domain structure, the relation vocabulary and the viewpoints follow ArchiMate practice for describing an enterprise. The platform itself is framework-neutral and does not refer to ArchiMate in its model files, views or tools (D27).

**Trade-offs taken.**

- *Two kinds of tables.* Typed tables give validated, type-specific columns and precise completeness queries; generic projections give one search surface. The cost is keeping them in step, handled by writing both in one transaction and by the Projection in sync check.
- *Git first, no always-on watcher.* Near-zero idle cost and simple recovery, at the price of not seeing unsaved editor buffers.
- *Single writer.* One caid owns the database; simple and safe, at the price that a second instance must defer.
- *Local first.* No accounts, no cloud; the price is that sharing with a team is left to the optional Phase 6, decided after Phase 5 (→ 07).
- *Thin front end.* All logic in caid so every agent and the Studio behave identically; the Studio cannot work without caid.

## 21. Decisions owned by this document

| # | Decision |
| --- | --- |
| D6 | "No auth" means no accounts or permissions; a per-session token is required. |
| D24 | VS Code is the first Studio target; Cursor follows after v1. |
| D45 | Node.js 26 LTS (minimum Node 22.18, so TypeScript runs with built-in type stripping and in the VS Code extension host), npm as the package manager, Vitest as the test runner. |
