---
id: "00"
title: Product Core
status: approved
owner: Product owner
last_reviewed: 2026-11-19
ai_workflows: [WF-01]
---

# 00 — Product Core

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This is the foundation document of the CAI product knowledge base. It sets context and direction for documents 01 to 07 and should change rarely.

## 1. About this specification

The CAI specification is maintained as eight modular documents, each owning one concern. Together they are the complete product knowledge base and the source of truth. They replace the single-file `cai-platform-specification-v4.md` (rev 4.1); the content is the same design, restructured.

| Doc | Title | Owns |
| --- | --- | --- |
| 00 | Product Core | Vision, strategy, users, needs, goals, scope, success metrics, principles, foundational terminology |
| 01 | Product | Capabilities, functional behavior, workflows, business rules, health checks, automations, agent behavior |
| 02 | UX & Design | Studio navigation, views, interaction patterns, layouts, appearance |
| 03 | Domain & Data Model | Domains, types, relations, layers, state, columns, IDs, front matter, confidence, export format, workspace folder layout |
| 04 | Architecture & Technology | Components, technology, backend mechanics, security architecture, architecture decisions |
| 05 | Interfaces & Integrations | HTTP API, MCP tools, CLI, connectors, source links, providers, agent adapters |
| 06 | Deployment & Operations | Processes, storage locations, install and upgrade, configuration, monitoring, backup and recovery, operational security, performance |
| 07 | Roadmap & Delivery | Phases, exit gates, task checklists, assumptions to verify, open questions and gaps, delivery status, decision and change logs, revision history |

**Ownership rule.** Every fact has exactly one owning document. Other documents point to it and never restate it. A pointer reads `→ 03 · Layers` (document number, then section title).

**How to read.** All sections are *normative* unless marked otherwise, including the assumptions and open questions in 07 (each open question's default applies until decided). The roadmap in 07 (phases, sequencing, risks, delivery status and revision history) is not normative. Examples (YAML snippets, example type and relation names) and prior art are *informative*. Defaults are assumptions to tune on the real vault; each default sits in the document that owns the behavior (the settings index in 06 maps every key to its owner).

**Conventions.**

- American spelling throughout (D23).
- Decisions keep their original numbers (D1 to D35); new decisions continue from D36 and are logged in 07 · Decision log. Each document ends with the decisions it owns.
- Personal facts about the current vault (note counts, scan results, source files) are company data and are kept out of this repository, in a private migration baseline next to the workspace (→ 06 · Operational security). The companion diagram is `design/cai-deployment-architecture.html`; the open design gaps are tracked in 07 · Open questions and gaps.

## 2. Vision, mission and purpose

CAI (Corporate AI Infrastructure) is a corporate second brain: the working memory for a job that spans the company. It keeps everything the user knows, produces and touches in one knowledge graph, so the platform can map the whole company in the company's own terms.

- The graph has a typed enterprise-architecture model (the *core*), organized into *domains*, and a free-form *working layer* for short-lived and unproven knowledge.
- The user's Markdown notes and the platforms where detail already lives (wikis, ticketing tools, document stores, repositories) are linked into that graph, so there is one place to look instead of ten.
- Humans and AI agents work from the same graph, and routine upkeep is automated.

Everything runs on the user's local PC.

## 3. Strategy and positioning

- **Portable engine, swappable workspace.** The platform separates a portable **engine** the user owns from a swappable **workspace** per company. The engine holds mechanisms and methods and never contains a company fact or a company model. The workspace holds one company's domains, model, graph, notes, connections and settings. A job change becomes a repeatable operation (→ 01 · Workspace lifecycle).
- **Map, don't replace.** CAI links to the platforms where detail already lives and does not replace them. v1 makes no external writes.
- **Company's own terms.** Each company models itself. The engine supplies the method; domains, types, relations and expectations are workspace data (→ 03).
- **Platform-neutral and framework-neutral.** One connector interface for any platform (→ 05). The modeling method follows enterprise-architecture practice, but the platform does not refer to an external framework in its model files, views or tools (D27).
- **Own the memory model.** Existing agent-memory layers extract free-form entities and own their store. CAI needs a typed core defined per workspace and a graph exported to Git, so it adopts ideas from those systems rather than building on one (→ 04 · Architecture decisions and trade-offs).
- **Question first.** Work starts from a stakeholder question; the platform models and ingests just what answers it and shows what is still missing (→ 01 · Model).
- **Local first.** No accounts, no cloud service, no sync (→ 04 · Security architecture).

## 4. Target users

**Primary user.** A knowledge worker whose role needs a wide footprint across the company: product and solution managers, enterprise and solution architects, operations and program managers, portfolio and strategy leads. v1 serves one person at a time, who is also the single maintainer of the model.

**Other parties the product serves** (not accounts in v1):

- **AI agents** (any agent that speaks MCP) read and write the same graph as the user. They are first-class consumers of the model, the domain skills and the viewpoints.
- **Stakeholders** see the company through viewpoints the user builds to answer their questions.
- **Team leads** are a possible later audience for selected views (Phase 6, → 07).

## 5. Customer needs: jobs to be done

1. **Understand.** Any agent answers questions grounded in the graph and notes, with node IDs as citations. This is the everyday job.
2. **Remember.** Agents and the user record free-form knowledge as working memory, ranked by recency and use, and promote it into the typed model when it proves to be an entity or relation.
3. **Connect.** Link every entity node to its sources in whichever platforms the company uses.
4. **Model.** Describe the company's own domains, entity types, relations and completeness expectations, with agents proposing from the user's material and the user approving.
5. **Ingest.** Fit unsorted material into the model with assisted review: first the existing pile (cold start), then everything that keeps arriving (notes, meeting notes, emails).
6. **Keep quality visible.** Show front matter validity, completeness against the model's expectations, orphan and stale nodes and the review backlog, per domain as well as overall.
7. **Move.** Make a job change a repeatable operation: create a workspace, connect platforms, model, ingest, work.
8. **Browse and ask.** See and edit the company's processes, organization, portfolio and other domains as dashboards of the graph, build custom viewpoints for a stakeholder question on the fly, and give agents the same views as a blueprint for sorting new content.

How each job is delivered is in 01 · Capability overview.

## 6. Product goals and outcomes

- **Resolve the current vault as it is.** Every in-scope note ends up linked to an entity node, in the review queue, or explicitly ignored. None is silently dropped (see *resolved* in Terminology).
- **Keep sorting after the first day**, so no pile builds up again.
- **Keep the core clean.** Only entities and relations that fit the workspace model are core. Free-form knowledge lives in the working layer, which can be removed without touching the core.
- **Let each company model itself.** Domains, types, relations and expectations are data in the workspace; the engine supplies the method.
- **One domain per type, one folder tree per domain.** Every entity type belongs to exactly one domain, and every domain has one folder tree and at most one hierarchy of its own. Everything that crosses domains is a relation.
- **Describe where the company is going** as well as where it is: a target state sits next to the baseline in the same graph.
- **Work question first.** Start from a stakeholder question, model and ingest just what answers it, and let the Completeness view show what is still missing.
- **Stay platform-neutral.** One connector interface. v1 ships connectors for the vault (local file system), Confluence (links only; agents may search it for evidence), Jira, Git repositories and an org chart import.
- **One front end across agents:** the Studio, VS Code first.
- **Host automations as versioned workflows** outside any agent's config folder; keep judgment work in agent skills.
- **Graduated agent autonomy**, configurable from the Settings panel with sensible defaults.

## 7. Scope and boundaries

**In scope for v1.** The engine and operational CLI, one workspace model per company, the vault and the four other connectors above, the Studio on VS Code, agent access through MCP, local embeddings (hosted optional), health checks and automations. The phases that deliver it are in 07.

**Non-goals for v1.**

- No user accounts, roles or permissions, and no cloud hosting, sync or multi-tenant service.
- No replacement for the connected platforms. v1 makes **no external writes**: connectors read, Confluence is link-only, Jira is read-only.
- No synchronization or publishing of Confluence content. Automating sync comes later.
- No automatic expiry or deletion of working memory; ranking lowers its priority instead.
- No built-in starter models. The reference domain set (→ 03 · Domains) is modeling guidance, not a model.
- No automation that depends on folder shape. Folders are a filing convenience; the graph is authoritative.
- No owner, steward or reviewer fields on nodes (→ 03 · Links and ownership).

**Boundaries.** The engine never contains a company fact, company name or entity type name. The graph never stores note bodies. Company data stays on the user's machine unless the user chooses a hosted provider.

## 8. Success metrics

Targets are acceptance goals for v1. The checks named here are defined in 01 · Health checks.

| Criterion | Target |
| --- | --- |
| New company workspace to first useful search | under 1 working day |
| Existing vault resolved without manual pre-cleaning | 100% of in-scope text notes resolved (linked, in the review queue, or ignored by decision) |
| Inbox backlog | No file waits in a watched folder longer than 7 days (Inbox age check) |
| Company-specific strings and entity type names in the engine repository | 0 (Engine hygiene check; test fixtures excluded) |
| Front matter validity | Reported per tier; 95% target for entity notes once migrated |
| Source change to refreshed index | under 10 seconds while the Studio is open; under 15 minutes for remote sources while caid runs |
| Graph recovery | Deleting `.state/` and reloading from `graph/` and the vault restores 100% of nodes, edges, review decisions and working items; only usage counters reset |
| Core purity | 0 working-layer items in default search results (automated test) |
| Domain integrity | Every type declares exactly one domain, every domain exactly one folder root, no root nested in another (model validation, 0 errors) |
| Domain placement | 95% of notes under a domain root describe an entity of that domain (Domain placement check) |
| Question readiness | Each viewpoint that names a question shows its covering expectations at or above the warn threshold before it is used with stakeholders (Question readiness check) |

Benchmark for retrieval quality: 30 benchmark questions with known answer nodes, top-5 hit rate recorded before and after the engine is built (→ 07 · Phases 0 and 1).

## 9. Product principles

Each principle points to the document that holds the rule.

1. **The engine owns mechanism, the workspace owns the model.** The engine knows only entity, note and source nodes, the relations DESCRIBES and HAS_SOURCE, the common columns, the relation vocabulary and the state mechanism. Domains, types, relations, ID prefixes, templates, folders and expectations are declared in `model/` (→ 03 · Node kinds and engine relations, Model files).
2. **Methods, not models.** The engine ships guidance on how to model enterprise entities and how to get from unfiltered input to entities and relations, including working rules from enterprise-architecture practice (→ 01 · Model, working rules). It does not ship a company's structure (→ 01 · Model).
3. **No company names or type names in the engine.** Everything company-specific is read from the workspace at runtime. A hygiene check scans the engine repository (→ 01 · Health checks).
4. **Domains organize the model; hierarchy inside a domain, references across domains.** Anything that connects two domains is a relation in the graph, never a folder nesting, a path convention or a copy of content (→ 03 · Domains, Cross-domain references).
5. **Entities have notes and sources.** Every note links to an entity node or sits in the review queue; source links connect an entity to where its detail lives (→ 03 · Links and ownership).
6. **Core is typed; working is free-form.** Core never depends on working, and baseline never depends on target (→ 03 · Layers, Baseline and target).
7. **Confidence over gates.** Classifications and edges carry a confidence score. The bar for creating them is low; low-confidence items are flagged and revisited, ambiguous items go to the review queue (→ 03 · Confidence).
8. **Rank, don't delete.** Priority rises with use and falls with age. Retire instead of delete (→ 03 · Priority, Lifecycle).
9. **Graduated agent autonomy** per action class, configurable in the Settings panel (→ 01 · Autonomy levels).
10. **Work question first** and iterate in short cycles (→ 01 · Model, working rules).
11. **Local first, no accounts.** Everything runs on one workstation; network traffic leaves only for the company's own systems and, optionally, a hosted model provider (→ 04 · Security architecture, 06 · Network).

Architectural principles (graph as source of truth, typed storage, native versus skill, one workspace is one folder tree and one Git repository, thin front end, agent-agnostic contract) are in 04.

## 10. Terminology and foundational concepts

**Foundational terms** (defined here; rules live in the owning document).

- **CAI:** Corporate AI Infrastructure, the product.
- **Vault:** the root folder where all of the user's text and Markdown files live; it can also be opened as an Obsidian vault and may include other file types. It is the root folder of the corporate data (D25). The vault connector points at it (→ 05).
- **Workspace:** one company's folder and Git repository: vault, model, graph export, settings and ignored `.state/` (→ 03 · Workspace folder layout).
- **Engine / platform:** the portable software (caid, MCP server, CLI, Studio, methods) the user owns; contains no company facts.
- **caid:** the engine service and the only writer of the graph database (→ 04).
- **Studio:** the VS Code extension; views over caid (→ 02).
- **Core layer / working layer:** typed model content / free-form, unproven knowledge (→ 03 · Layers).
- **Baseline / target:** what exists today / what is planned or desired (→ 03 · Baseline and target).
- **In scope (note):** a text note outside excluded folders. Non-text files are "needs text" and outside the resolved count.
- **Resolved note:** an in-scope note that is linked to an entity, in the review queue, or ignored by decision.
- **Inbox:** a watched folder (default `TO BE SORTED`) whose files are classified on arrival (→ 01 · Ingest).

**Terms defined elsewhere.**

| Term | Defined in |
| --- | --- |
| Entity node, note node, source node, domain, hierarchy relation, cross-domain relation, catalog, vocabulary term, expectation, viewpoint, retire, hub note, type label | 03 · Terminology |
| Batch, ingest item, review queue, autonomy level, domain skill | 01 |
| Domain dashboard | 02 · Domains |
| Connector, source link, work item | 05 |

## 11. Decisions owned by this document

| # | Decision |
| --- | --- |
| D5 | "100% resolved" replaces "100% linked": linked, in the review queue, or ignored by decision. Below-floor inbox files go to the review queue as unclassified. |
| D23 | American spelling throughout (organization, realization, catalog, modeling). |
| D25 | "Vault" always means the root folder of the user's text and Markdown files. |
