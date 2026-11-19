# CAI Platform Specification
 
Revision 4.1 · Nov 19, 2026 · @Ben · Supersedes revision 4.0
 
Revision 4.1 amends revision 4.0 (the restructured and de-duplicated specification) without changing the core design. The changes: domain views become domain dashboards in a Domains group of the Studio, the Studio follows the VS Code theme with a highlight color setting, Confluence evidence may come from agent search, and evidence always names vault files. Every fact has one owning section; other sections point to it. What changed is listed in Appendix D, the decisions behind it in Appendix C. Personal facts about the current vault (note counts, scan results, source files) live in the separate migration baseline document.
 
**How to read this document.** Sections 1 to 14 and 16 are *normative* unless marked otherwise. Examples (YAML snippets, example type and relation names) are *informative*. Defaults are assumptions to tune on the real vault and are collected in Appendix A.
 
## Contents
 
1. Purpose and goals
2. Design principles
3. Architecture and deployment
4. The model: domains, types, relations, layers, state, expectations, viewpoints
5. Data: tables, columns, IDs, front matter, confidence, export, search
6. Repository and workspace layout
7. Engine mechanics: ingestion, working layer, change detection, connectors
8. Interfaces: HTTP API, MCP tools, operational CLI
9. Studio (VS Code extension)
10. Health checks
11. Automations
12. Agents and autonomy
13. Workspace lifecycle and ingest workflow
14. Security and data handling
15. Roadmap
16. Assumptions and open questions
Appendices: A Settings reference · B Glossary · C Decision log · D Changelog · E Prior art and design basis
 
---
 
## 1. Purpose and goals
 
CAI (Corporate AI Infrastructure) is a corporate second brain: the working memory for a job that spans the company. It keeps everything the user knows, produces and touches in one knowledge graph, so the platform can map the whole company in the company's own terms. The graph has a typed enterprise-architecture model (the *core*), organized into *domains*, and a free-form *working layer* for short-lived and unproven knowledge. The user's Markdown notes and the platforms where detail already lives (wikis, ticketing tools, document stores, repositories) are linked into that graph, so there is one place to look instead of ten. Humans and AI agents work from the same graph, and routine upkeep is automated.
 
The platform separates a portable **engine** the user owns from a swappable **workspace** per company. The engine holds mechanisms and methods and never contains a company fact or a company model. The workspace holds one company's domains, model, graph, notes, connections and settings. Everything runs on the user's local PC.
 
**Primary user.** A knowledge worker whose role needs a wide footprint across the company: product and solution managers, enterprise and solution architects, operations and program managers, portfolio and strategy leads. v1 serves one person at a time, who is also the single maintainer of the model.
 
### Jobs to be done
 
1. **Understand.** Any agent answers questions grounded in the graph and notes, with node IDs as citations. This is the everyday job.
2. **Remember.** Agents and the user record free-form knowledge as working memory, ranked by recency and use, and promote it into the typed model when it proves to be an entity or relation.
3. **Connect.** Link every entity node to its sources in whichever platforms the company uses.
4. **Model.** Describe the company's own domains, entity types, relations and completeness expectations, with agents proposing from the user's material and the user approving.
5. **Ingest.** Fit unsorted material into the model with assisted review: first the existing pile (cold start), then everything that keeps arriving (notes, meeting notes, emails).
6. **Keep quality visible.** Show front matter validity, completeness against the model's expectations, orphan and stale nodes and the review backlog, per domain as well as overall.
7. **Move.** Make a job change a repeatable operation: create a workspace, connect platforms, model, ingest, work.
8. **Browse and ask.** See and edit the company's processes, organization, portfolio and other domains as dashboards of the graph, build custom viewpoints for a stakeholder question on the fly, and give agents the same views as a blueprint for sorting new content.
### Goals
 
- Resolve the current vault as it is: every in-scope note ends up linked to an entity node, in the review queue, or explicitly ignored. None is silently dropped (see *resolved* in the glossary).
- Keep sorting after the first day, so no pile builds up again.
- Keep the core clean: only entities and relations that fit the workspace model are core. Free-form knowledge lives in the working layer, which can be removed without touching the core.
- Let each company model itself: domains, types, relations and expectations are data in the workspace; the engine supplies the method.
- Give every entity type exactly one domain, and every domain one folder tree and at most one hierarchy of its own. Express everything that crosses domains as relations (section 4.5).
- Describe where the company is going as well as where it is: a target state sits next to the baseline in the same graph (section 4.7).
- Work question first: start from a stakeholder question, model and ingest just what answers it, and let the Completeness view show what is still missing.
- Stay platform-neutral: one connector interface. v1 ships connectors for the vault (local file system), Confluence (links only; agents may search it for evidence), Jira, Git repositories and an org chart import.
- One front end (the Studio, VS Code first) across agents.
- Host automations as versioned workflows outside any agent's config folder; keep judgment work in agent skills.
- Graduated agent autonomy, configurable from the Settings panel with sensible defaults (section 12).
### Non-goals for v1
 
- No user accounts, roles or permissions, and no cloud hosting, sync or multi-tenant service.
- No replacement for the connected platforms. v1 makes **no external writes**: connectors read, and Confluence is link-only. Jira is read-only.
- No synchronization or publishing of Confluence content. Automating sync comes later (section 15).
- No automatic expiry or deletion of working memory; ranking lowers its priority instead.
- No built-in starter models. The reference domain set (section 4.2) is modeling guidance, not a model.
- No automation that depends on folder shape. Folders are a filing convenience; the graph is authoritative.
- No owner, steward or reviewer fields on nodes (section 5.4).
### Success criteria
 
| Criterion | Target |
| --- | --- |
| New company workspace to first useful search | under 1 working day |
| Existing vault resolved without manual pre-cleaning | 100% of in-scope text notes resolved (linked, in the review queue, or ignored by decision) |
| Inbox backlog | No file waits in a watched folder longer than 7 days (Inbox age check) |
| Company-specific strings and entity type names in the engine repository | 0 (Engine hygiene check; test fixtures excluded, section 10) |
| Front matter validity | Reported per tier; 95% target for entity notes once migrated |
| Source change to refreshed index | under 10 seconds while the Studio is open; under 15 minutes for remote sources while caid runs |
| Graph recovery | Deleting `.state/` and reloading from `graph/` and the vault restores 100% of nodes, edges, review decisions and working items; only usage counters reset |
| Core purity | 0 working-layer items in default search results (automated test) |
| Domain integrity | Every type declares exactly one domain, every domain exactly one folder root, no root nested in another (model validation, 0 errors) |
| Domain placement | 95% of notes under a domain root describe an entity of that domain (Domain placement check) |
| Question readiness | Each viewpoint that names a question shows its covering expectations at or above the warn threshold before it is used with stakeholders (Question readiness check) |
 
## 2. Design principles
 
Each principle points to the section that holds the rule.
 
1. **The engine owns mechanism, the workspace owns the model.** The engine knows only entity, note and source nodes, the relations DESCRIBES and HAS_SOURCE, the common columns, the relation vocabulary and the state mechanism. Domains, types, relations, ID prefixes, templates, folders and expectations are declared in `model/` (section 4).
2. **Methods, not models.** The engine ships guidance on how to model enterprise entities and how to get from unfiltered input to entities and relations, including working rules from enterprise-architecture practice (section 4.10). It does not ship a company's structure.
3. **No company names or type names in the engine.** Everything company-specific is read from the workspace at runtime. A hygiene check scans the engine repository (section 10).
4. **Domains organize the model; hierarchy inside a domain, references across domains.** Anything that connects two domains is a relation in the graph, never a folder nesting, a path convention or a copy of content (sections 4.2, 4.5, 6).
5. **The graph is the source of truth for structure and memory; notes and platforms hold the detail.** The graph never stores note bodies. It is written through to a Git-tracked export. Embeddings, chunks, usage counters and caches are derived and rebuildable (section 5.8).
6. **Typed storage, one search surface.** The workspace's types and relations generate the database schema; generic tables serve search and type-agnostic traversal (section 5.1).
7. **Core is typed; working is free-form.** Core never depends on working, and baseline never depends on target (sections 4.6, 4.7).
8. **Entities have notes and sources.** Every note links to an entity node or sits in the review queue; source links connect an entity to where its detail lives (sections 5.4, 7.4).
9. **Confidence over gates.** Classifications and edges carry a confidence score. The bar for creating them is low; low-confidence items are flagged and revisited, ambiguous items go to the review queue (section 5.6).
10. **Rank, don't delete.** Priority rises with use and falls with age (section 5.9). Retire instead of delete (section 4.6).
11. **Graduated agent autonomy** per action class, configurable in the Settings panel (section 12).
12. **Native or skill, by a simple rule.** Deterministic work that needs state, indexes or identical behavior in every agent is native; judgment and writing quality stay in skills (section 12.5).
13. **One workspace is one folder tree and one Git repository** for notes, model, graph export and settings; indexes, caches and logs sit in an ignored `.state/` (section 6).
14. **Thin front end, fat service.** The Studio renders views; all logic sits in a local service used by agents, the Studio and the operational CLI (section 3).
15. **Agent-agnostic by contract.** Agents edit note prose as plain files and use the MCP tools for everything structural (section 12.1).
16. **Local first, no accounts.** Services bind to loopback only and require a per-session token (section 14).
## 3. Architecture and deployment
 
Everything runs on one workstation. Network traffic leaves only for the company's own systems and, optionally, a hosted model provider. The companion diagram *CAI: Deployment Architecture* draws the same topology.
 
### 3.1 Components
 
| Component | Role | Interface |
| --- | --- | --- |
| Studio | VS Code extension with views for ingest, review, domains, viewpoints, working memory, completeness, health, connectors, settings and automations. First UI target is VS Code; Cursor support follows (section 15) | HTTP and server-sent events to caid |
| caid (engine service) | Single local process and the only writer of the graph database: query, validate, classify, ingest, rank, promote, run checks and automations; hosts the review queue and the connectors | HTTP on 127.0.0.1:7421 |
| cai-mcp | Context search, graph, working-memory, review, model, domain, viewpoint, ingest and structural tools for any agent | MCP over stdio, stateless proxy to caid; one instance per agent session |
| cai (operational CLI) | The few commands that hooks, the OS scheduler, install and tests need (section 8.2) | Command line; uses caid, or runs one-shot |
| Connectors | Pull or link knowledge from company platforms into notes and nodes. v1: vault (local file system), Confluence (links only), Jira, Git repositories, org chart | Run inside caid, one interface (section 7.4); credentials from the OS keychain |
| Session recorder | Agent hooks that log which notes a chat read or edited, as context for classification | Hook scripts calling `cai session record` |
| Local embedding model | Embeds note summaries and chunks | Ollama-compatible API on 127.0.0.1:11434; replaceable by a hosted API |
| Workspace store | One company's notes, model, graph export and settings (Git), plus the live database, caches and logs (`.state/`, ignored) | Files under `workspaces/<name>/` |
 
### 3.2 Processes and storage
 
| Process | Started by | Listens on | Notes |
| --- | --- | --- | --- |
| caid | Studio on IDE start, `cai serve`, a login item, or on demand by cai-mcp, a Git hook or the CLI | 127.0.0.1:7421 | Single writer to the in-process graph database; writes through to `graph/` |
| cai-mcp | The agent, as a stdio child process | none | Starts caid on demand if it is not running |
| Session recorder hooks | The agent's hook events | none | Append touched paths and graph calls to `.state/sessions/`; no file contents stored |
| Studio extension host | VS Code | none | Client of caid |
| cai CLI | The user, the OS scheduler, or Git hooks | none | Uses caid if running, otherwise runs as a short-lived caid instance holding the database lock |
| Local embedding model | On demand | 127.0.0.1:11434 | Stops after 10 minutes idle |
 
**Single writer.** The embedded database allows one writer, so one caid instance owns `.state/db/`; a second caid (including a one-shot CLI) on the same workspace refuses to start and defers to the running one.
 
**Idle behavior.** Nothing runs when caid is stopped. Scheduled work (connector syncs, daily and weekly automations) runs through the OS scheduler calling the CLI one-shot, so it also works with the IDE closed. On start, caid compares the last indexed commit with `HEAD`, re-ingests only the difference and reloads the database if the export changed. With the Studio open, a timer polls the vault for changes every 5 seconds (section 7.3).
 
| Location | Contents | Backed up |
| --- | --- | --- |
| `cai-platform/` | Engine, methods (including domain and cross-reference methods), built-in automations and checks | Git remote of the user's choice |
| `workspaces/<name>/` (Git repository) | Vault, `model/` (including domain overlays and viewpoints), `graph/`, `automations/`, `checks/`, `workspace.yaml` | Employer-approved location only |
| `workspaces/<name>/.state/` | Live database, usage counters, cache, session logs, health snapshots | No: rebuilt from `graph/` and the vault; usage counters reset |
| OS keychain | Connector tokens, workspace-scoped | OS-managed |
 
| Outbound connection | Purpose | Required |
| --- | --- | --- |
| Connected platforms (v1: Jira and Git remotes; Confluence links make no calls from caid) | Read access over HTTPS with API tokens | Per workspace |
| Agent search of Confluence | An agent may search the linked spaces through its own tools, outside caid, and cite page links as evidence | Optional |
| Model or embedding provider API | Embeddings and agent steps | Optional |
| Package registries | Installing the engine and extension | Install time only |
 
**Install and update.** Clone the platform repository once; `cai setup` builds the engine and installs the Studio extension into VS Code. Updates are `git pull` plus `cai migrate`, which upgrades schema and export format versions in a workspace with a dry-run diff first.
 
### 3.3 Typical flow
 
The user or an agent edits a note, or a source changes. The vault connector's change check or another connector hands it to the ingestion pipeline (section 7.1), which parses the note, decides its domain, links it to an entity node (or proposes a link with a confidence score), reconciles the result with the graph, updates indexes, writes through to `graph/` and emits an event. Ambiguous items land in the review queue. A file in a watched inbox folder, or text pasted into the Studio, takes the same route. An agent can call `remember` at any time to add working-layer knowledge. The Studio refreshes, and the next agent query sees the new context.
 
## 4. The model: domains, types, relations, layers, state, expectations, viewpoints
 
**The model belongs to the workspace.** A company's architecture, processes and organization are unique, so the engine imposes no domains, types, relations, roots or folder structure. The workspace declares them in `model/`.
 
### 4.1 Model files
 
| File | Declares |
| --- | --- |
| `domains.yaml` | Domains: id, title, description, folder root, hierarchy relation, optional engine method and workspace overlay |
| `types.yaml` | Entity types: name, ID prefix, **domain**, human-readable label and optional label rule, description, type-specific properties (JSON Schema; each becomes a column), template, placement hint (where notes of this type live, relative to the domain's root) |
| `relations.yaml` | The relation catalog: name, allowed from and to types, cardinality, optional vocabulary term and `inverse` flag (section 4.4) |
| `expectations.yaml` | Completeness rules (section 4.8) |
| `domains/` | Workspace overlays for domain skills: one Markdown file per domain describing how this company works in that domain |
| `viewpoints/` | Saved viewpoints: one YAML file per viewpoint (section 4.9) |
| `templates/` | Note templates referenced by types |
 
Folder structure below each domain root is the vault's own. A folder's purpose is described in its hub note and in the placement hints of the types it holds.
 
**Built into the engine.** Only the structural kinds (entity, note and source nodes); the relations DESCRIBES (note to entity) and HAS_SOURCE (entity to source); the reserved ID prefixes NOTE-, SRC-, MEM- and EDG-; the mechanism of domains; the standard relation vocabulary; the common columns (section 5.2); and the baseline or target state. Everything else is workspace data. A model with no domains and no types is valid (a new workspace starts that way).
 
### 4.2 Domains
 
A domain is a named part of the company's model with its own natural shape. It is the unit by which the model is browsed, sorted, checked and explained to agents.
 
```yaml
- id: processes
  title: Processes
  description: How work gets done, from delivery frameworks down to steps
  root: vault/processes                  # the one folder tree this domain owns
  hierarchy_relation: PART_OF_PROCESS    # drill-down relation, child to parent (optional)
  method: processes                      # optional: engine method in methods/domains/
  overlay: model/domains/processes.md    # optional: this company's specifics
```
 
**Domain rules** (normative; other sections refer to these)
 
1. Every entity type declares exactly one domain. Model load refuses a type without one, or with one that `domains.yaml` does not list.
2. Every domain owns exactly one folder root. Roots never nest or overlap. A folder outside every root (an inbox, a journal, a review folder) belongs to no domain.
3. A domain has at most one hierarchy relation, declared only in `domains.yaml` through `hierarchy_relation`. It is a catalog relation that connects child to parent among that domain's own types (for example a team to its parent unit). Its from and to types must all lie in that domain. Hierarchies need not be clean trees: cardinality may be `many`, and matrix structures are allowed. A domain without a hierarchy relation is flat and still has its folder tree.
4. A node's domain is derived: an entity node takes the domain of its type; a note node takes the domain of the entity its primary DESCRIBES edge points to, or else the domain whose root contains the file, or else none. Working nodes have no domain until promoted, though a writer may add a domain hint in `props` that the classifier uses. A note with no usable front matter under a domain root takes that root's domain as a classification hint and as its derived domain.
5. A domain can be added, renamed or removed as a model change (propose, review, apply, version bump). Removing a domain, or moving a type into another, shows the affected nodes and notes first.
**Reference domains (modeling guidance).** The modeling method recommends seven domains as a starting point, ordered from why the company exists down to what it runs on. A workspace adopts, renames, merges, splits or drops them.
 
| Domain | Holds |
| --- | --- |
| Strategy and governance | Goals, initiatives, policies, risks, compliance, with enterprise strategy drilling down to business unit and department strategies |
| Customers and markets | Segments, personas, partners, competitors |
| Portfolio | Products and services the company offers and sells, with their functional breakdown |
| Processes | How work happens: delivery frameworks (for example agile or scaled agile), how features are created, how a release works, and the steps inside each |
| Organization | Departments, teams, roles and responsibilities; named people are linked to roles and are not the structure |
| Data and information | Key business objects and where they live |
| Systems and applications | The IT landscape that supports the processes, modeled as a fact about the company (a connector's platform may also appear here; a source link can join the two) |
 
Physical infrastructure is usually left out. Decisions, meetings and similar files are notes, not entities. An artifact is modeled under Portfolio when it is sold and under Processes as an output when it is only produced.
 
### 4.3 Types and human-readable labels
 
A type's `name` is a stable identifier that the model, queries and the export use (for example `OrgUnit`). It is not always the word people use, so each type declares a human-readable `label`, and every node carries one in its `type_label` column. The Studio, viewpoints and agents' answers say "Business unit" or "Team", not `OrgUnit`.
 
```yaml
- name: OrgUnit
  prefix: OU
  domain: organization
  label: Organizational unit        # default label for every node of this type
  label_by:                         # optional: choose the label per node
    hierarchy_level: { 1: Business unit, 2: Department, 3: Team }
  properties: { ... }               # JSON Schema; each property becomes a column of the type's table
```
 
1. `type_label` is set from `label_by` when a rule applies, otherwise from the type's `label`. A `hierarchy_level` rule uses the node's depth in its domain's hierarchy; a property rule maps a value instead (`label_by: { property: unit_kind, map: { bu: Business unit, team: Team } }`). It is recomputed when the node is written, when the node's position in the hierarchy changes, and when the model changes. Working nodes use their free-form label; note and source nodes use the fixed labels "Note" and "Source".
2. Labels are for people. Queries, expectations and the export use the type `name`; the label never decides what is valid. A viewpoint may still filter on `type_label` (`where: { type_label: Team }`).
3. Renaming a label or adding a rule is a model change that touches no identity, edge or type. Views show labels.
4. Prefixes must be unique and must not collide with the reserved engine prefixes (section 4.1); model load enforces this.
### 4.4 Relations and the relation vocabulary
 
Every relation type in `relations.yaml` becomes its own relationship table (section 5.1). Each entry names the allowed from and to types and a cardinality (`one`: a node can have only one current edge of that type within one state; `many`: any number).
 
```yaml
- type: OWNED_BY                  # a process is OWNED_BY a team
  from: [Process, Capability, Product]
  to: [OrgUnit]
  cardinality: one
  vocabulary: assignment
  inverse: true                   # the name reads against the term's direction
 
- type: REPORTS_INTO              # child to parent; the organization domain's hierarchy relation
  from: [OrgUnit]
  to: [OrgUnit]
  cardinality: many
  vocabulary: composition
 
- type: SUPPORTED_BY              # a capability is SUPPORTED_BY an application
  from: [Capability]
  to: [Application]
  cardinality: many
  vocabulary: serving
  inverse: true
 
- type: SUPPORTS                  # an initiative SUPPORTS a strategy
  from: [Initiative]
  to: [Strategy]
  cardinality: many
  vocabulary: influence
```
 
From/to and cardinality checks run in the engine: a mismatch is a warning below confidence 0.7 and an error at 0.7 or above. A relation that a domain uses as its hierarchy is named in `domains.yaml`; `relations.yaml` does not repeat that fact.
 
**Relation vocabulary.** Relation names belong to the workspace, but the engine knows a small, framework-neutral vocabulary of relation kinds. A catalog entry may declare its `vocabulary` term. The company's names stay its own (OWNED_BY, RUNS_ON); the term is what the engine and agents reason with. Agents pick the term first and a company name second, so catalogs stay small and consistent. A relation without a term is allowed but listed as unmapped.
 
| Term | Reads as (source to target) | Example |
| --- | --- | --- |
| composition, aggregation | is part of (strongly or loosely) | a team REPORTS_INTO a unit |
| assignment | is responsible for or performs | a team is assigned a process (stored as process OWNED_BY team, hence `inverse: true`) |
| realization | a concrete thing implements an abstract one | an application REALIZES a capability |
| serving | provides functionality to | an application serves a process (stored as process RUNS_ON application, `inverse: true`) |
| access | reads or writes data | a process USES a business object |
| flow, triggering | passes information or control to | one process step TRIGGERS the next |
| influence | affects a goal or another element | an initiative SUPPORTS a strategy |
| specialization | is a kind of | a product line SPECIALIZES a product |
| association | is related, nothing more specific | used sparingly |
 
`inverse: true` tells the engine that the stored direction runs against the term's reading, so queries can follow the term correctly.
 
**Impact analysis.** The `impact` query answers "what depends on this node, so what is affected if it changes or is retired". It follows the dependency-bearing terms in the direction shown, expanded over the typed relationship tables; the `direction` parameter flips the answer to "what does this node depend on". Ownership questions follow assignment. Defaults to be confirmed in Phase 1 against the benchmark questions:
 
| Term | `impact` travels |
| --- | --- |
| serving, realization, flow, triggering | source to target |
| access | target to source (data object to the processes that use it) |
| composition, aggregation | whole to parts (against the stored direction) |
 
**Queries and the vocabulary.** Named queries (section 8) are Cypher templates written once in terms of the vocabulary and expanded per workspace when prepared: `{term:serving}` becomes the relationship tables whose catalog entry declares `vocabulary: serving` (reversed where `inverse: true`). A workspace that maps a different relation name to `serving` changes no query. Search, ranking and neighborhood queries use the generic projections and need no expansion; completeness, gap and impact queries use the typed tables. Expansion is deterministic and cached per model version. No term is stored on nodes or edges.
 
The Domains group in the Studio includes a read-only *Relation vocabulary* view: the catalog grouped by term and domain pair, unmapped relations, and an impact query for a chosen node (section 9).
 
### 4.5 Cross-domain references
 
Domains connect only through relations in the graph. These rules are normative; the agent procedure that applies them is in section 12.3.
 
1. **A cross-domain relation** is a catalog relation whose allowed from and to types lie in different domains (a process OWNED_BY a team, a team ORGANIZED_AROUND a product, an initiative SUPPORTS a strategy, a process RUNS_ON an application). The engine derives within-domain or cross-domain from the endpoints' domains; nothing is flagged by hand.
2. **Reference by node ID, never by path.** Folder names, file names and note bodies carry no cross-domain meaning. A note that mentions an entity of another domain lists it in `related_entity_ids`, which becomes a supporting DESCRIBES edge or a proposed edge.
3. **Link, don't copy.** Content lives once, in the folder tree of its own domain. Other domains reach it through edges.
4. **One direction per fact.** A cross-domain fact is stored as one edge in the direction the catalog defines; the reverse reading is a query, not a second edge.
5. **Same confidence rules** as other core edges (section 5.6). The classifier proposes cross-domain edges with confidence and evidence; they appear in the review queue below the trust threshold.
6. **A missing relation is a model change.** When two entities of different domains clearly relate but no catalog relation allows it, the agent calls `propose_model_change`; it does not invent a free-text core edge. Free-text relations stay in the working layer.
7. **Expectations may follow cross-domain paths** (section 4.8).
### 4.6 Two layers: core and working
 
Every entity node and every edge belongs to exactly one layer. Note and source nodes are always core.
 
| | Core | Working |
| --- | --- | --- |
| Purpose | The company's enterprise architecture | Short-term and unproven knowledge, and connections on top of the core |
| Node type | A type from the model | A free-form label chosen by the writer; can be empty |
| Stored in | The type's own table, mirrored in the generic Node table; edges in a relationship table, mirrored in the generic Edge table | The generic Node and Edge tables only |
| Domain | The type's domain | None until promoted (optional hint in `props`) |
| State | `baseline` or `target` | Not applicable |
| Edge type | A catalog relation | A free-text relation phrase |
| Edge endpoints | Core nodes of the types the catalog allows | Any nodes, core or working |
| ID prefix | The type's prefix | MEM- |
| Written by | Classifier, connectors, the user, agents (`create_node`, `set_edges`), promotion | Agents (`remember`), the user in the Studio, optional extraction from notes |
| In default search | Yes | Only with `include_working` |
| Removal | Retired: status changes to deprecated or archived, edges are superseded; never silently deleted | Archived by the user; never expired |
 
**Layer rules**
 
1. A core edge connects two core nodes. A working edge may connect any two nodes.
2. Core never depends on working. Archiving every working item changes no core node or edge.
3. A new working node is resolved against core first (section 7.2) and never duplicates a core node it can be matched to.
4. A working item moves into core only by promotion (section 7.2).
**Retire versus delete.** Retiring is the normal way to remove a core node: its status becomes `deprecated` or `archived` and its edges get a `valid_to`. A hard delete (remove the node, its edges and its note links) exists only as an explicit action at autonomy level `propose` (section 12.4). Viewpoint diagram positions for a missing node are ignored and reported by the Viewpoint validity check.
 
### 4.7 Baseline and target
 
Every entity node and every edge has a `state`: `baseline` (what exists today, the default) or `target` (what is planned or desired). No dates are modeled; when something is planned for, and its milestones, live in the notes that describe it.
 
- Target elements are ordinary core nodes and edges with `state: target`; a target node gets its type's ID prefix like any other.
- A target edge may connect baseline and target nodes; a baseline edge connects baseline nodes only. **Baseline never depends on target**: removing every target element leaves the baseline unchanged.
- Default search, views, checks and agents see baseline only, as with working items. `include_target` and a viewpoint's `state` setting bring target elements in.
- **Cardinality, expectations and checks evaluate within one state.** A baseline OWNED_BY edge and a target OWNED_BY edge on the same node are not a conflict, and a target edge never supersedes a baseline edge on its own. Expectations and health checks count baseline elements by default; a viewpoint or the Gap lens can evaluate target elements.
- **Realization is proposed, not automatic.** When ingestion finds baseline evidence that matches a target element (a note, a connector item), a realization candidate enters the review queue. When the user confirms it, the element's state flips to baseline and the engine stamps `valid_from` at that moment; nobody enters a date. If the element replaces a baseline edge, the old one is superseded by the supersede rule (section 7.1).
- The gap is a query: a target element with no baseline counterpart is to be built; a baseline element that no target element carries forward is a retirement candidate. The Gap lens shows both, plus the unchanged elements (section 9).
- Working-layer items, notes and sources have no state. If several futures are needed later, `state` can become a named scenario; v1 has two values.
### 4.8 Expectations
 
An expectation says what a well-formed model looks like for one type, and feeds the Completeness view and the Expectations check. Paths may stay inside a domain or cross into others.
 
```yaml
- id: capability-has-owner
  for: Capability          # node type
  path: [OWNED_BY]         # relation types to follow, up to 3 hops
  to: OrgUnit              # type that must be reached
  min: 1                   # default 1
  group_by: OrgUnit        # optional: type to group results by in the Completeness view
```
 
A node satisfies the expectation when it reaches at least `min` nodes of the target type along the path through current, confirmed edges of the evaluated state. Proposed and rejected edges do not count. The score of an expectation is the share of nodes of type `for` that satisfy it. The domains of `for` and `to` are derived, so the Completeness view can group expectations by domain and show which ones are cross-domain.
 
### 4.9 Viewpoints
 
A viewpoint is a saved, named view of the graph that answers one stakeholder question. The user or an agent creates viewpoints at any time. A viewpoint is a file in `model/viewpoints/`, so it is Git-tracked, diffable and part of the workspace. The default domain views are not viewpoints: they are domain dashboards (item 6).
 
```yaml
id: capability-heatmap
title: Capability heatmap
question: Which capabilities are thinly supported?   # optional: the stakeholder question this answers
scope:
  domains: [portfolio, systems]
  types: [Capability]
  relations: [SUPPORTED_BY]        # relations to follow
  depth: 2
  state: baseline                  # baseline | target | both
  layer: core                      # core | core+working
  where: { status: active }        # filters on node columns and props
layout: heatmap                    # tree | list | graph | diagram | matrix | heatmap
group_by: parent                   # rows grouped by the hierarchy relation
measure: count(SUPPORTED_BY)       # what colors a cell
```
 
1. A viewpoint selects and arranges; it never stores nodes. It runs as a named query from the same catalog as the Completeness view, so no free-form write queries exist.
2. The `question` field is optional but recommended. A viewpoint that names a question can drive a question-driven pipeline (section 11) and is checked by Question readiness (section 10).
3. Layouts: *tree* (hierarchy), *list*, *graph* (a read-only neighborhood), *diagram* (an editable canvas, below), *matrix* (rows by columns, cells count or show links) and *heatmap* (rows colored by a measure).
4. Measures are a small fixed set: `count(RELATION)`, `has(RELATION)`, `share(expectation-id)` and a numeric property of the type (for example a `maturity` property). The engine validates a viewpoint on save and reports errors inline.
5. The user creates, edits and deletes viewpoints in the Studio; agents use the MCP tools `list_viewpoints`, `get_viewpoint`, `run_viewpoint`, `save_viewpoint` and `delete_viewpoint`. A viewpoint change alters no node, edge or type, so agents act on it at autonomy level `notify` by default (section 12.4).
6. **Domain dashboards.** Each domain gets a default dashboard generated from `domains.yaml` (the hierarchy tree plus the cross-domain links panel). Dashboards live in the Domains group of the Studio, not in the Viewpoints view. A workspace or the engine may give a domain a more specific dashboard (for example an org chart for Organization, a wiki-style page browser for Strategy). A dashboard can be duplicated into a viewpoint, and cannot be deleted while the domain exists.
7. **Diagram layout.** A viewpoint with `layout: diagram` draws its query result as a diagram: each element is a box showing its type and name, tinted by its domain, and each relation is a line with an arrowhead and the relation's name. Target elements and relations are drawn with dashed outlines. The engine lays the diagram out automatically (one column per domain, elements ordered by type and name), so any viewpoint can be shown as a diagram without drawing anything. Positions set by hand are stored in the viewpoint file; everything not moved stays auto-laid-out:
```yaml
layout: diagram
diagram:
  positions:                 # only elements the user moved; x and y in pixels
    AP-0017: [120, 80]
    AP-0021: [380, 80]
```
 
   A diagram stores positions only, never elements or relations, so deleting a node never leaves a dangling shape: positions for missing nodes are ignored and listed by the Viewpoint validity check. A diagram needs at least one relation to follow. Free-form shapes that are not model elements are not supported, so the canvas cannot disagree with the model.
8. **Editing from the canvas.** In the Studio a diagram is also an editor. The user can add an element of one of the viewpoint's types, rename or remove an element, and draw a relation between two elements. The allowed relations between the two types are offered from the catalog with their vocabulary term, so a drawn line is always a valid, typed relation. These edits are staged as pending changes and applied together with **Apply to model**, which shows the diff first: a new element becomes a note created from the type's template in the right place in its domain's tree plus a core node (or a target node, if the user chooses `target`); a drawn relation is written to the graph through caid as an edge; a removal retires the node (section 4.6). Notes and `graph/` changes appear as an ordinary Git diff. Agents do not draw: they can create a diagram viewpoint through `save_viewpoint` and change the model through the usual tools and autonomy levels.
 
### 4.10 How a model comes into being, working rules and methods
 
**First model.** A first model is proposed from existing content (folder structure, front matter, headings, existing IDs, and in the first migration the CAI skill) using the modeling method, reviewed and applied by the user. The proposal is made in this order: domains first, then types per domain, then relations (marking each domain's hierarchy relation and listing the cross-domain relations), then expectations. It then evolves: when several notes fit no type in a similar way, ingest queues a model proposal for a new type; when notes fit no domain, a proposal for a new domain. Model changes follow propose, review, apply, with a version bump. Removing or retyping a type that nodes use shows the affected nodes first. Starter models per framework are out of scope for v1.
 
**Working rules (from enterprise-architecture practice).** The methods teach these to agents; views and automations support them.
 
1. **Start from a stakeholder question.** Each cycle begins with a question, usually the `question` of a viewpoint. Model and ingest only what that question needs.
2. **Describe today first.** Add target elements only where a question is about change.
3. **Breadth before depth.** Populate every domain roughly, with a few well-linked entries, before deepening any one. The Matrix lens shows where breadth is missing.
4. **One thin slice first.** Trace one strategy or one product through all domains (strategy, capability or portfolio item, process, team, system) before adding detail. The Slice lens shows the trace and where it breaks.
5. **Traceability is the value.** A cross-domain link is worth more than an extra attribute inside a domain.
6. **Iterate in short cycles:** question, ingest for it, check completeness, review the queue, adjust the model.
**Methods shipped with the engine** (`methods/`, agent-neutral):
 
- *Modeling enterprise entities:* how to choose and define entity types and relations, how granular to be, how to tell similar concepts apart (what a company sells versus what exists in code), naming, ID and template conventions, human-readable labels, how to group types into domains, how to choose a domain's hierarchy relation, the reference domain set, the relation vocabulary and the working rules above.
- *From input to model:* how to go from unfiltered input (notes, emails, meeting notes, pages) to entities and relations: decide the domain, extract candidates, resolve against existing nodes, assign a type from that domain (or another when the content spans several), relate, score confidence, record evidence, and route to the core, the working layer or the review queue.
- *Domain methods* (`methods/domains/`): one generic method per reference domain, plus a template for domains the workspace invents.
- *Cross-references* (`methods/cross-references.md`): the procedure in section 12.3.
**Notes are nodes too.** Hub notes, meetings, decks, documents and similar files are note nodes, not entity nodes. Each is linked by a DESCRIBES edge to the entity it describes (hub notes excepted, section 6).
 
## 5. Data: tables, columns, IDs, front matter, confidence, export, search
 
One embedded database holds a graph, a vector index and a full-text index. The Git-tracked `graph/` export is the durable record; the database is the live copy. The engine talks to storage through two interfaces (GraphStore, VectorStore); an embedded graph database with vector and full-text extensions (LadybugDB) is the first implementation of both (assumptions in section 16).
 
### 5.1 Typed tables and generic projections
 
Every node and every edge has a real type, and every node shares the same common columns. The engine therefore keeps two kinds of tables in the one database, on purpose.
 
- **Typed tables are the primary store of core entities and edges.** At model load the engine generates a node table for each entity type (the common columns plus one column per declared property, with column types taken from the type's JSON Schema) and a relationship table for each catalog relation (spanning the from and to types it allows). Type-specific attributes are real, validated columns. Note and Source are fixed engine tables.
- **Generic Node and Edge tables serve search and type-agnostic traversal.** They hold one row per node or edge of any kind with the common columns only, the original type in `type`, and `props` (JSON). For core entities, notes and sources they are a projection, written in the same transaction as the typed row so the two cannot disagree (the Projection in sync check verifies it). **Working items have no typed table and live only in the generic tables.**
- **One vector index on `Node.embedding` and one on `Chunk.embedding`**, plus full-text indexes on Node (title, summary, aliases) and on Chunk, serve every type and domain. Embeddings live only in the generic tables.
Search, ranking and type-agnostic traversal use the generic tables; type-specific queries use the typed tables. The engine itself still contains no company type: every table is generated from `model/`.
 
**Model changes and the schema.** The typed schema is derived from `model/`, so it changes when the model changes. Applying a model change (`POST /model/apply`) generates the new tables or columns, migrates the live database (adding tables and columns in place where the database supports it, rebuilding the affected tables to rename or retype) and regenerates the projections. `graph/` stays the durable record in one generic format (a JSON line per node and edge, with `type` and `props`), so the export never changes shape and a rebuild from it always produces the current schema.
 
| Table | One row is | Columns |
| --- | --- | --- |
| One node table per entity type (generated) | An entity of that type | The common node columns plus one column per property declared for the type |
| Note, Source (engine, fixed) | A Markdown file; an external location | The common node columns, plus `path`, `content_hash` and front matter keys (notes) or `source_kind`, `locator`, `content_hash`, `last_synced` (sources) |
| Node (generic) | Any entity, note, source or working item | The common node columns, `type`, and `props`; holds `embedding` |
| One relationship table per catalog relation (generated), plus DESCRIBES and HAS_SOURCE | A directed relation of that type | The common edge columns plus one column per property declared for the relation |
| Edge (generic) | Any relation, including working edges | The common edge columns, `type`, and `props` |
| Chunk | One heading section of a note | `id`, `node_id` (the note node), `heading_path`, `text_ref` (file and line range), `embedding`, plus the IDs, types and domains of the entity nodes the note describes |
 
### 5.2 Columns
 
**Common node columns:** `id`, `kind` (entity, note, source), `layer` (core, working), `type`, `type_label`, `domain` (derived), `state` (baseline, target; empty for notes, sources and working nodes), `title`, `summary`, `aliases` (names and former IDs), `confidence`, `status`, `evidence`, `created_by`, `created_at`, `last_modified`, `last_seen`, `use_count`, `priority`. The generic table adds `embedding` and `props`.
 
- `status` is draft, active, deprecated or archived.
- `type_label` is the human-readable form of the type (section 4.3). Derived, shown by the Studio and agents, not exported.
- `domain` is derived (section 4.2, domain rule 4), recomputed on load and when a type, link or file moves, and not exported. It is empty for working and source nodes and for notes that sit in no domain root and describe nothing.
- Type-specific attributes are columns of the type's own table; the generic Node row and the export carry the same values as `props` (JSON). Note nodes carry `path`, `content_hash` and the front matter keys; unknown front matter keys are kept in `props`.
- `evidence` lists the references that justify the node: vault file path (relative to the vault root), source locator (for example a Confluence page link an agent found, or a Jira key) or session ID, each counted once. Git is how the vault is tracked, never an evidence kind: evidence always names the file in the vault.
- `last_modified` changes with content. `last_seen` and `use_count` change when a node is retrieved or mentioned. `priority` is derived (section 5.9).
- `embedding` comes from title and summary for entity and note nodes; source nodes have none.
**Common edge columns:** `id`, `from`, `to`, `type`, `layer`, `state` (baseline, target), `confidence`, `status` (proposed, confirmed, rejected), `valid_from`, `valid_to`, `recorded_at`, `evidence`, `created_by`. The generic table adds `props`.
 
- `valid_from` and `valid_to` say when the relation held in the real world; an edge is current when `valid_to` is empty. `recorded_at` says when the graph learned it; when `valid_from` is unknown it equals `recorded_at`. Both are engine-managed: superseding an edge and realizing a target element set them, and `as_of` queries read them.
- A fact that stops being true is superseded: its edge gets a `valid_to` and the newer edge is added. Superseded edges stay.
- `props` carries the role (primary, supporting) on DESCRIBES edges and the direction (pulled, linked, both) on HAS_SOURCE edges.
- Whether an edge stays within a domain or crosses domains is derived from its endpoints and filterable in queries; it is not stored.
### 5.3 IDs
 
Core IDs carry the type's prefix, for example `XYZ-a1b2c3d4-e5f6` (prefix, 8 hex, 4 hex). Working IDs start with MEM-, notes with NOTE-, sources with SRC-, edges with EDG-. IDs never change; a renamed or moved note keeps its NOTE- ID (rename detection and the move tools), so a folder move leaves every reference intact. Legacy IDs go into `aliases`.
 
### 5.4 Links and ownership
 
| Link | Edge | Meaning |
| --- | --- | --- |
| Note to entity | DESCRIBES | `role` primary (defines the entity) or supporting. The primary link sets the note's domain |
| Entity to source | HAS_SOURCE | Direction pulled, linked or both |
| Entity to connector item (for example a Jira issue) | A relation named in the connector mapping | The item is a node of the type named in the mapping |
| Child to parent inside a domain | The domain's hierarchy relation | The domain's own drill-down; folder nesting mirrors it |
| Entity to entity across domains | A catalog relation between types of different domains | The only way domains connect (section 4.5) |
 
**Ownership and responsibility.** Nodes have no owner, steward or reviewer field. Who owns or is responsible for something is a relation to an organization node (for example OWNED_BY, vocabulary term assignment), so "who owns this process" is a graph query and follows the organization model when it changes. The user is the single maintainer of the model; `created_by` records the writer for traceability only.
 
### 5.5 Front matter
 
A note's front matter describes the note and declares links. It is an input to the graph, not a copy. Typed edges between entities are **not** written in front matter; they are written to the graph through caid (Studio, `set_edges`, classifier) and exported to `graph/`.
 
| Field | Required | Meaning |
| --- | --- | --- |
| title, note_kind, status, summary | yes | Name, kind (defined by the workspace, for example `meeting`; `hub` is reserved for folder hubs), draft/active/deprecated/archived, one-line description |
| entity_id | for primary notes | The entity node this note defines; its prefix must match the node's type |
| related_entity_ids | optional | Weak links, including links to entities of other domains; become supporting DESCRIBES edges, or proposed edges when the target type is unclear |
| source_refs, jira_key, confluence | optional | References to external sources (URL, page ID, issue key). Each becomes a source node and a HAS_SOURCE link |
| tags, template/* | optional | Taxonomy and template classification |
 
There is no `domain` field: a note's domain follows from its primary entity or its folder, so it cannot disagree with the graph.
 
**Rules between front matter and graph**
 
- When a note changes, the links it declares (`entity_id`, `related_entity_ids`, `source_refs`, `jira_key`, `confluence`) are written to the graph as confirmed links. **Front matter is authoritative for the links it declares**: removing a declared link retires the corresponding confirmed edge (superseded).
- Everything else about a node (type, status, typed edges, layer, props) is edited in the graph. Where a node has a primary note, the node's title and summary follow that note.
- Links created in the graph by the classifier or the user are written back to the note as `entity_id`.
- A rejected proposal stays as a `rejected` edge. Automated classification never revives it; a person re-adding the link in front matter confirms it explicitly.
- Legacy keys `confidence`, `graph_table` and `classification_method` are read once during the first ingest, written to the graph, and removed from the front matter by the ingest apply step. Other unknown keys are warnings only.
### 5.6 Confidence
 
Scores run from 0 to 1. Defaults, tunable in the Settings panel (Appendix A):
 
- 0.7 and above (`confidence.trusted`) is trusted; agents use core items at this level by default.
- 0.4 (`confidence.floor`) up to 0.7 is created as proposed (edges) or flagged (nodes, classifications) and queued for validation.
- Below 0.4 is not created.
- An item is **ambiguous** when its two best candidates score within 0.1 (`confidence.ambiguity_margin`). Ambiguous items are not created; they go to the review queue. This applies to the choice of domain as well as of type.
The confidence filter applies to core items. Default search returns core, baseline nodes; nodes below the trusted score are returned marked as flagged; proposed edges need `include_proposed`. Working items are returned only on request, ranked by priority.
 
### 5.7 Validation tiers and enforcement
 
Validation never blocks a vault that is still being migrated. There are two tiers.
 
- **Tier 0**, no usable front matter: the note node is indexed as plain text, linked to no entity, and listed in the review queue as unclassified. Never an error. If the file sits under a domain root, that root is used as a classification hint.
- **Tier 1**, entity notes (with `entity_id`): errors (missing required field, duplicate ID, prefix not matching the type, dangling `entity_id`) are reported and, in enforced folders, block creating or changing the link. Warnings (unknown keys, status anomalies, stale `last_modified`) are indexed and reported. Hub notes (`note_kind: hub`) need no entity link.
**Enforcement is per folder.** A new workspace enforces nothing: errors only warn, including in the commit gate. A folder is switched to enforced when it reaches `ingest.coverage_target` (graduation, section 13); the commit gate then blocks Tier 1 errors and unlinked new notes in that folder.
 
### 5.8 Persistence and export
 
Every write goes to the database and through to the export within 5 seconds. The export lives in `graph/`:
 
| File | Holds |
| --- | --- |
| `nodes.jsonl` | One node per line (entity, note, source, working), sorted by ID, with `type` and `props` |
| `edges.jsonl` | One edge per line, sorted by ID |
| `decisions.jsonl` | Review decisions: confirmed, rejected, merged and reassigned items, rejected promotion candidates (with the evidence count at rejection) and ignore marks |
| `version.json` | Export format version |
 
The export excludes embeddings, chunks, derived columns such as `domain` and `type_label`, and usage counters; `last_modified` is exported, `last_seen` and `use_count` are not.
 
- The pre-commit hook flushes pending writes first.
- If the export changed outside caid (pull, checkout), caid reloads the database at the next check.
- If both changed since the last sync, caid stops, reports the conflict and asks which to keep (the Studio shows a blocking prompt, section 9).
- If `.state/` is lost, `cai ingest run --rebuild` loads the export, regenerates the typed schema, re-embeds, derives domains and labels, and sets `last_seen` to `last_modified`.
### 5.9 Search and ranking
 
A query runs three steps.
 
1. **Find entities:** vector search on `Node.embedding` and full-text search on title, summary and aliases run in parallel (the full-text index makes IDs, acronyms and Jira keys findable) and are merged by reciprocal rank fusion (k = 60). The engine then traverses from the matched nodes. Filters on `kind`, `layer`, `type` and `domain` run after the vector search: the engine requests the top 200 candidates and raises the count until enough rows survive; if the database supports filtered vector search, the engine uses it.
2. **Find passages:** vector and full-text search on `Chunk`, filtered on the entity IDs, types and domains from step 1 when asked.
3. **Rank:** `fused_score × layer_weight × priority`.
`priority` is stored per node and recomputed after every ingest run and once a day:
 
```
age_days = days since the later of last_seen and last_modified
decay    = 0.5 ^ (age_days / half_life_days)
priority = min(1, max(floor, decay) + min(use_count × use_bonus, max_bonus))
```
 
| Setting | Core | Working |
| --- | --- | --- |
| layer_weight | 1.0 | 0.6 |
| half_life_days | 180 | 30 |
| floor | 0.7 | 0.1 |
| use_bonus (per use) | 0.02 | 0.02 |
| max_bonus | 0.2 | 0.2 |
 
The core floor keeps stable architecture from decaying; the working floor lets unused items fade to a low but non-zero priority. Search returns current edges; `as_of` returns the edges valid on a date. Default results are core and baseline only and span all domains unless a `domain` filter is given. `include_working`, `include_proposed` and `include_target` widen them.
 
At the expected size (under 20,000 nodes) this is fast.
 
## 6. Repository and workspace layout
 
Two directory trees in separate Git repositories: the platform (portable, owned by the user) and the workspaces (per company, disposable). The platform repository never contains company data; test fixtures are fictional or anonymized (section 10, Engine hygiene).
 
**Platform repository: `cai-platform/`**
 
```text
cai-platform/
  schema/           engine schemas: node, edge, front matter, model file formats
  engine/           caid: model loader, graph and vector adapters, ingestion pipeline
                    (scan, plan, classify, extract, apply), ranking, promotion,
                    review queue, export writer
  connectors/       vault/, confluence/ (links), jira/, git/, orgchart/
  checks/           built-in health checks (one file per check)
  automations/      built-in workflows, versioned, with tests
  methods/          agent-neutral skills: modeling method, input-to-model method,
                    cross-references, relation vocabulary guidance, domains/
                    (one generic method per reference domain, plus a template)
  mcp/              cai-mcp server
  cli/              cai operational CLI
  studio/           VS Code extension
  tools/            engine hygiene lint, release scripts
  tests/fixtures/   fictional or anonymized sample workspaces for tests (excluded from the hygiene lint)
```
 
**Workspace: `workspaces/<name>/`** (one Git repository)
 
```text
workspaces/acme/
  workspace.yaml    connectors (including the vault root), folder names, excluded
                    folders, inbox, thresholds, ranking, promotion, ingest,
                    autonomy, schedules, ports, providers, studio appearance
  model/            this company's model
    domains.yaml
    types.yaml
    relations.yaml
    expectations.yaml
    domains/        one overlay per domain: how this company works in it
    viewpoints/     saved viewpoints, one YAML file each
    templates/
  vault/            the vault: all of the user's text and Markdown files
    <domain root>/  one folder tree per declared domain; names come from domains.yaml
    TO BE SORTED/   inbox: classified by ingest (name configurable)
    (other folders) neutral folders that belong to no domain, for example reviews
  graph/            Git-tracked export, written through by caid
    nodes.jsonl
    edges.jsonl
    decisions.jsonl
    version.json
  automations/      workspace-specific workflows
  checks/           workspace-specific health checks
  .state/           git-ignored: db/, usage.jsonl, cache/, sessions/, logs/, health/, last-commit
```
 
The **vault** is the root folder of the company's text and Markdown files; it can also be opened as an Obsidian vault and may contain other file types. The vault connector (section 7.4) points at that root. By default the vault is the `vault/` folder inside the workspace repository.
 
**Where each thing lives**
 
| Item | Engine | Workspace |
| --- | --- | --- |
| Domains, their folder roots and hierarchy relations | Never | `model/domains.yaml` |
| Entity types, relations, ID prefixes, templates, placement hints, expectations | Never | `model/` |
| Modeling, input-to-model, domain and cross-reference methods | `methods/` | Never |
| This company's way of working in a domain | Never | `model/domains/<domain>.md` |
| Saved viewpoints | Never (the domain dashboards are generated) | `model/viewpoints/` |
| Org chart, products, notes, folder structure | Never | Always |
| Nodes, edges, review decisions, working memory | Never | `graph/` (tracked), live copy in `.state/db/` |
| Connector configuration (vault root, project keys, mappings), excluded folders, folder names | Never | `workspace.yaml` |
| Ranking, promotion, resolution, ingest, autonomy and Studio appearance settings | Defaults | `workspace.yaml`, edited in the Studio Settings panel |
| Credentials | Never | OS keychain entry reference only |
| Embeddings, chunks, usage counters | Never | `.state/`, rebuilt or reset when lost |
| Typed tables, generic tables, labels | The generator and the projection mechanism | Declared in `model/`; built in `.state/db/` and rebuilt from `graph/` |
| Health checks and automations | Built-ins | Additions in `checks/` and `automations/` |
 
**Folder rules.** These make the principle "hierarchy inside a domain, references across domains" concrete (the rules between domains are in section 4.2 and 4.5).
 
1. A folder tree is owned by exactly one domain, declared as its `root`. Below its root, the tree follows the domain's own logic: strategy drills down along strategy levels, the organization folder follows teams, the portfolio follows the product breakdown, processes follow frameworks and their steps. A level is created only when there is content for it.
2. The folder tree is a filing convenience that mirrors the domain's hierarchy relation. The relation in the graph is authoritative. Where they differ, nothing breaks; the Hierarchy drift check reports it.
3. Cross-domain structure is never encoded in folder names or paths.
4. Reorganizing a tree is cheap. `move_note` and `rename_note` keep IDs and update links, no edge changes. Moving more than 25 files in one action needs approval by default (section 12.4). Because no automation depends on folder shape, a domain whose structure is untidy still works for every other domain.
5. Folders outside the roots (inbox, reviews, journals) belong to no domain. Their notes link to entities in any domain through DESCRIBES edges. Folder names for the inbox and for review notes come from `workspace.yaml`, not from the engine.
**Folder hubs.** Every folder that contains notes has one hub note named `_{folder-name}.md` with `note_kind: hub`, stating the folder's scope. A domain's root hub is also the domain's landing note: it states the domain's scope, its hierarchy levels and the overlay it uses. Hub notes need no entity link and are ignored by the entity-link checks. The engine generates the member list inside a hub from the graph so it cannot go stale. Templates use the same underscore prefix but live only in `model/templates/`.
 
**Git layout.** History, diffs and undo cover notes, model and graph. `.gitignore` excludes `.state/`. Agent skills that sit beside the notes today split in two: deterministic logic moves into the engine, and judgment skills move into `methods/` and `model/domains/` (section 12.5).
 
## 7. Engine mechanics
 
### 7.1 Ingestion pipeline
 
1. **Detect a change:** the vault connector's change check, and scheduled delta queries for remote sources.
2. **Normalize:** connectors write or update notes under the vault with a source link, or upsert nodes of the type named in their mapping.
3. **Parse:** read front matter, create or update the note node, assign a validation tier. Excluded folders are skipped; non-text files are listed as "needs text".
4. **Link or classify:** a note with `entity_id` is linked to that entity. Otherwise the classifier works top-down: it proposes a **domain** (from the domain's root folder, template tags, content and session context), then a **type** within that domain and a target entity, each with a confidence and a method. Ambiguous notes, including notes whose domain is ambiguous, go to the review queue. A note whose content clearly spans several domains is filed under the domain of what it mainly defines and linked to the others as supporting. Content that describes something planned or desired is proposed as a target element and never replaces a baseline element; when later evidence matches a target element, a realization candidate goes to the review queue.
5. **Reconcile:** each new edge or node is compared with the graph; exactly one outcome follows.
   - *Add:* nothing matching exists.
   - *Update:* the same edge exists; evidence and confidence are updated.
   - *Supersede:* the relation has cardinality `one` and a different current edge exists in the same state. At confidence 0.7 or above the old edge gets a `valid_to` equal to the new edge's `valid_from` and the new edge is added; below 0.7 the new edge is stored as proposed and the old one stays current until the user decides.
   - *Ignore:* an identical edge exists with equal or higher confidence.
6. **Resolve edges:** `related_entity_ids`, connector keys and source references become edges at their confidence, including cross-domain edges; those below the floor are dropped, those between floor and trust are proposed. A hierarchy relation inside a domain is resolved the same way.
7. **Embed:** changed notes and node summaries only, in batches of 16 chunks; delete vectors of removed notes.
8. **Export and emit:** write through to `graph/` and emit an event.
The user-facing workflow around this pipeline (inbox, bulk adoption, batches) is in section 13.
 
### 7.2 Working layer: writing, resolution and promotion
 
*Writing.* An agent calls `remember` with a title, optional label, summary and optional free-text relations. The user can add items in the Studio. Optionally, ingestion extracts working items from Tier 0 notes (`working.extract_from_notes`, default off). Every working item stores its evidence and writer.
 
*Resolution against core.* Before a working node is created:
 
- An exact match on title or alias (case-insensitive) reuses the core node; the relation attaches to it.
- Embedding similarity of 0.9 or higher (`resolution.merge_threshold`) creates the working node and queues a merge proposal.
- Otherwise a new working node is created.
*Promotion* is governed by these settings (Appendix A) and by the autonomy level of the action *Promote a working item to core* (section 12.4):
 
```yaml
promotion:
  min_evidence: 2        # distinct evidence references before a candidate is generated
  min_confidence: 0.4    # classifier confidence below which no candidate is generated
  auto_confidence: 0.85  # at autonomy level auto, promote without review at or above this
  per_type:              # optional overrides per target type
    Competitor: { auto_confidence: 0.9 }
```
 
- After each ingest run and once a day, every working entity node with at least `min_evidence` references and classifier confidence of at least `min_confidence` becomes a candidate in the review queue, unless the autonomy level is `blocked`.
- At level `propose` (default) the user decides each candidate. At level `auto`, candidates at or above `auto_confidence` are promoted without review. Merges into a core node are never automatic.
- A rejected candidate is not proposed again until its evidence has grown by `min_evidence`.
*What promotion does.*
 
- **Create:** a new core node with the classified type (which fixes its domain) and typed ID, written to that type's table and mirrored in the generic Node table. The working ID goes into the new node's `aliases`; the working node is archived with `props.promoted_to`.
- **Merge:** the working node becomes an alias of an existing core node; its evidence is appended, it is archived, and `props.merged_into` records the target.
Working edges follow the item. If both endpoints are now core, the classifier maps the free-text relation to a catalog relation allowed between the endpoint types (within a domain or across domains) and creates a core edge at its confidence (proposed below 0.7); the working edge is closed with a `valid_to` and `props.promoted_to`. If the other endpoint is still working, the edge stays working and is re-pointed.
 
### 7.3 Change detection
 
Git first, no always-on watcher. For a vault inside a Git repository, caid stores the last indexed commit in `.state/last-commit`. A check runs `git diff --name-status <last>..HEAD` and `git status --porcelain` scoped to the vault, then re-ingests only the files listed. Deleted and renamed files update their nodes and links. A moved folder is a set of renames, so nodes keep their IDs, and the domain is re-derived from the new location only for notes without a primary link. A vault that is not in a Git repository falls back to a content-hash scan.
 
- **Triggers:** post-commit, post-merge and post-checkout hooks call the CLI. While the Studio is open, a poll every 5 seconds picks up saved but uncommitted edits, including new files in the inbox. When caid is stopped nothing runs; the next start catches up from the diff.
- **Cost:** milliseconds at the current size; idle CPU is effectively zero.
- **Limits:** unsaved editor buffers are not seen. An optional lightweight file watcher on the vault can trigger the same check (off by default).
- **Embedding budget.** Embedding is lazy: only changed notes and summaries, in batches of 16. The local embedding model starts on demand and stops after 10 minutes idle (`embedding.idle_minutes`).
### 7.4 Connectors
 
One interface: authenticate, list changes since a cursor, fetch an item, map it to notes and nodes with a source link and content hash. A connector's mapping in `workspace.yaml` names the model types and relations it fills, so the engine knows no platform and no type by name; the mapped types' domains decide where a connector writes notes. Adding SharePoint, Azure DevOps, Miro or similar means adding a connector. Connector secrets live in the OS keychain.
 
| Connector | Reads | Writes | Linked to | Sync |
| --- | --- | --- | --- | --- |
| Vault (local file system) | The configured vault root: Git diff and status, or a hash scan; the inbox and excluded folders | Notes (agents and the user, as plain files) | Note node to entity node | On change; configured by `connectors.vault.root` |
| Confluence (v1: links only) | Nothing automatically. An agent may search the linked spaces through its own tools and cite page links as evidence | Nothing | Entity node to a page, through a source node of kind `confluence_page` | A link is created when a note declares `confluence` or an agent calls `link_source`; no sync and no publish in v1, both come later |
| Jira | All work items in configured projects (JQL) | Nothing | Nodes of the mapped type with key and URL; relations as mapped | Incremental by updated timestamp, every 15 minutes while caid runs or on a scheduled one-shot |
| Git repositories | Markdown and decision records in configured external repositories | Nothing | Nodes and notes to Git path | On pull, manual or hourly |
| Org chart | CSV or JSON export from the HR system | Nothing | Nodes of the mapped types | Manual import |
 
**Source links.** A source node has a kind, locator, content hash (where the connector fetches content), and last-synced time. HAS_SOURCE links an entity to it, with direction `pulled` (content came from the source), `linked` (reference only) or `both`. For Confluence in v1 every link is `linked` and carries no content hash, including pages an agent found by search. Nothing from those pages is copied into the vault: the link is the evidence. The Source link integrity check (section 10) reports linked sources that disappeared where the connector can verify, and content-hash changes for sources whose content is pulled.
 
**Work items.** A work item node is lightweight: key, URL, type, summary, cached status and parent. Its summary is embedded, its description is not; attach notes for comments or research. Jira stays the system of record; the platform never writes to it in v1. Imported notes keep a source link and content hash, and local edits live in a separate local section so the next sync does not overwrite them.
 
## 8. Interfaces
 
`caid` serves one active workspace at a time on 127.0.0.1:7421. The engine and extension are TypeScript; connectors can wrap native or Python libraries. Agents use **MCP**; the Studio uses the **HTTP API**; the **operational CLI** exists for the callers that cannot speak MCP (hooks, the OS scheduler, install, tests).
 
**Responsibilities of caid**
 
- Load `workspace.yaml` and the model; refuse to start on an invalid workspace config or model, including a type without a domain, a missing or nested domain root, or a hierarchy relation that leaves its domain.
- Generate the typed schema from the model and keep the generic projections in step.
- Run the vault change check and scheduled connector syncs while it runs.
- Run ingestion, classification, validation, ranking, promotion, health checks and automations.
- Own the review queue: a query over the graph (proposed edges, unlinked notes, ambiguous classifications, promotion candidates, merge proposals, model proposals, realization candidates). Decisions are written to the graph and `decisions.jsonl`.
- Turn arriving inbox files and pasted text into ingest items with proposals, and record each applied batch so it can be reverted.
- Enforce autonomy levels and log each action.
- Serve search, graph queries, domain views and health data; stream events.
### 8.1 HTTP API and MCP tools
 
The MCP tools are a faithful mirror of the API for agent use. Tools that change settings, autonomy or the workspace are not exposed to agents. Every tool call is checked against the autonomy levels (section 12.4).
 
| Area | HTTP endpoint (Studio, cai-mcp) | MCP tool |
| --- | --- | --- |
| Workspace | `GET /workspace`, `POST /workspace/activate` | none (Studio and CLI) |
| Search | `POST /search`: text; filters on kind, layer, type, domain, folder, minimum confidence; `include_working`, `include_proposed`, `include_target`, `as_of`; returns nodes and chunks with rank | `search_context` |
| Node | `GET /node/{id}`: node with domain, notes, sources, edges, confidence, layer, priority | `get_node` |
| Traversal | `POST /graph/traverse` | `traverse` |
| Named queries | `POST /graph/query`: read-only parameterized queries from a catalog of Cypher templates (for example `completeness`, `domain-tree`, `impact`, `gap`) | `impact` (others through viewpoints and the Studio) |
| Node writes | `POST /nodes`, `PATCH /nodes/{id}`, `PUT /nodes/{id}/edges` | `create_node`, `update_node`, `set_edges` |
| Sources | `GET /sources/{node}`, `PUT /nodes/{id}/sources` | `link_source` |
| Working memory | `POST /working`, `POST /working/{id}/promote` | `remember`, `promote` |
| Review | `GET /review`, `POST /review/{id}/decide` | `list_review_items`, `resolve_review_item` |
| Model | `GET /model`, `POST /model/propose`, `POST /model/apply` (applying migrates the typed schema; approval is a person's decision in the Studio) | `get_model`, `propose_model_change` |
| Domains | `GET /domains`, `GET /domains/{id}`, `POST /place` | `get_domain`, `where_does_this_belong` |
| Viewpoints | `GET /viewpoints`, `GET/PUT/DELETE /viewpoints/{id}`, `POST /viewpoints/{id}/run` | `list_viewpoints`, `get_viewpoint`, `save_viewpoint`, `delete_viewpoint`, `run_viewpoint` |
| Notes | `POST /notes/validate`, `POST /notes/{id}/rename`, `POST /notes/{id}/move` | `validate_notes`, `rename_note`, `move_note` |
| Ingest | `POST /ingest/run` (`rebuild` reloads the database from `graph/`), `POST /ingest/scan`, `/ingest/plan`, `/ingest/apply` (dry run by default), `GET/POST /ingest/items`, `POST /ingest/items/{id}/decide`, `GET /ingest/batches`, `POST /ingest/batches/{id}/revert` | `ingest_plan`, `ingest_apply`, `list_ingest_items`, `decide_ingest_item`, `revert_ingest_batch` |
| Health | `GET /health`, `GET /health/{check}` (optionally per domain) | `health_summary` |
| Automations | `GET /automations`, `POST /automations/{id}/run` | `run_automation` |
| Settings | `GET /settings`, `PUT /settings` | none |
| Events | `GET /events`: server-sent events for ingest, health, review and run status | none |
 
Tool notes. `get_domain` returns what a domain skill needs: root, hierarchy levels and tree, types with placement hints and templates, the cross-domain relations leaving and entering the domain, and applicable expectations. `where_does_this_belong` returns domain first, then type, then folder, each with confidence. `rename_note` and `move_note` change files and update the note node and every inbound link. `save_viewpoint` validates a definition and writes `model/viewpoints/<id>.yaml`; `run_viewpoint` returns the same result the Studio shows (tree, rows, matrix, heatmap, or for a diagram the elements, relations and laid-out positions). `impact` takes a node ID and returns what depends on it, grouped by vocabulary term. All other graph writes go through caid; agents never write the export by hand.
 
### 8.2 Operational CLI
 
Agents use MCP, so the CLI is deliberately small. It exists for hooks, the OS scheduler, install and tests, none of which can speak MCP. Every command works without a running daemon by running one-shot.
 
| Command | Used by |
| --- | --- |
| `cai setup`, `cai migrate` | Install and update |
| `cai serve` | Login item, manual start |
| `cai workspace new`, `use`, `archive`, `wipe` | Lifecycle (the Studio wizard calls the same operations) |
| `cai ingest run [--rebuild]` | Git hooks, OS scheduler, recovery from a lost `.state/` |
| `cai check [--staged]`, `cai export --flush` | Pre-commit hook |
| `cai run <automation> [--dry-run]` | OS scheduler |
| `cai test` | Fixture tests against sample workspaces |
| `cai sync-agents` | Generating agent adapters and domain skills |
| `cai session record` | Session recorder hooks |
 
## 9. Studio (VS Code extension)
 
The Studio is a VS Code extension. It holds no vault logic: each view is a webview that calls `caid` and subscribes to its event stream, so switching agents never changes it. VS Code is the first UI target; running the same package in Cursor is verified after v1 (section 15). Model files (`model/*.yaml`) and domain overlays (`model/domains/*.md`) are edited as files in the editor, with diagnostics; model proposals arrive in the Review queue.
 
**Appearance.** The Studio follows the configured VS Code theme through the editor's theme variables, so it matches light, dark and high-contrast themes. One setting, `studio.highlight_color`, chooses the accent used for selection, focus rings and primary buttons. By default it follows the theme's focus color.
 
**Navigation.** The side panel has these groups: Workflow (Ingest, Review queue, Working memory), **Domains** (one entry per domain, plus Relation vocabulary), Explore (Graph explorer, Completeness, Front matter, Connectors), Viewpoints (the user's and agents' viewpoints), Operate (Health overview, Automations) and Configure (Settings, Workspace).
 
**Views**
 
| View | What it shows | Key interactions |
| --- | --- | --- |
| Ingest | Two modes. Inbox: files waiting in watched folders and pasted text, each with proposed domain, type, folder and link, confidence, the front matter that would be written, extracted items with destinations, and evidence. Bulk adoption: the five steps (scan, plan, apply, review, graduate) and a per-folder table of notes, linked, planned, in review and coverage, groupable by domain | Inbox: apply one, apply selected, apply all trusted, edit placement, leave, ignore, add files or paste text. Bulk: run scan, preview the plan as a diff, apply a folder plan, graduate a folder. Both: open batch history and revert a batch |
| Domains | A **Domains** group in the side panel, one entry per domain plus *Relation vocabulary*. Each domain opens as its own editor tab with the dashboard suited to it. Default dashboard: the domain's hierarchy as a tree (graph hierarchy beside the folder tree, with drift marked), its entities grouped by type with their labels, and a panel of cross-domain links in and out, grouped by the other domain. Specific dashboards: *Organization* shows an org chart explorer (the hierarchy as a chart; select a box for the unit's details and what other domains assign to it; collapse and expand branches). *Strategy* is a wiki-style browser of its pages (search, a page list by type, a reader with breadcrumbs, child pages and cross-domain links). A workspace may add a specific dashboard for any domain. *Relation vocabulary* is read-only: the catalog grouped by term and domain pair, unmapped relations, and an impact query for a chosen node | Add an entity (creates the node and a note from the type's template, placed in the tree); move an entity under another parent (edits the hierarchy edge, then offers to move the folder); retire an entity (status deprecated, edges superseded); confirm or add a cross-domain edge (relations offered from the catalog for the two types; a user action in the Studio needs no autonomy level; if no relation fits, offer *Propose model change*); open the domain overlay, the hub note or the assembled domain skill; jump to the Completeness view filtered to the domain |
| Viewpoints | The user's own and agent-made viewpoints under a **Create new viewpoint** button; a viewpoint opens in its layout (tree, list, graph, diagram, matrix or heatmap). An **Edit** button opens a query panel above it with the viewpoint's fields; changes preview live | Create, edit, duplicate, rename, delete; save writes `model/viewpoints/<id>.yaml`; revert; open as YAML; ask an agent to build or change a viewpoint from a question (the Studio hands the question to the IDE's agent session; it never calls a model itself); run the question-driven pipeline for a viewpoint that names a question. Diagram layout: select and move, add an element, connect two elements (allowed relations offered with their vocabulary term), rename, retire, auto layout, save; a side panel shows the selection, the diff to apply and a legend by domain; **Apply to model** shows the diff and writes notes and graph changes |
| Review queue | Unclassified notes, ambiguous classifications (domain or type), proposed edges including cross-domain ones, promotion candidates, merge proposals, realization candidates and model proposals, with confidence and evidence | Confirm, reject, merge or reassign; bulk-accept above a chosen confidence; open the note; a model proposal opens a diff of the model files with *Apply*, which bumps the model version |
| Working memory | Working nodes and edges by priority, with evidence, last seen and use count | Promote, merge into a core node, archive, add an item |
| Health overview | Score per node type and per domain, 30-day trend, top 10 problems | Click a problem to open the offending nodes |
| Front matter | Validity by tier and node type, error list with field and rule | Quick fixes (add missing field, fix prefix) |
| Completeness | Measures the model against its own expectations. Four headline numbers: expectations met, nodes failing at least one expectation, expectations below target, types with no expectation. Lens *By type*: a row per type (grouped by domain), a column per expectation; each cell shows satisfied over total, colored ok at 70% or more, warn from 40%, fail below 40%, empty when no nodes exist. Lens *Grouped*: for an expectation with `group_by`, nodes grouped by the reached node, with a last row for nodes that reach none. Lens *Matrix*: domains as rows and columns; the diagonal shows how populated each domain is, defined as the share of its nodes that sit under a hierarchy parent (or are roots of a flat domain), other cells the share of nodes in the row domain linking to at least one node in the column domain. Lens *Slice*, two modes: *From a node* picks one starting node and traces it through the domains by cross-domain links, showing where the trace breaks; *From a question* picks a stakeholder question (a viewpoint that names one) and shows a funnel of the types it touches, with the weakest link marked and a button that queues the question-driven pipeline. Lens *Gap*: baseline against target: to be built, retirement candidates, unchanged. Without declared expectations the view falls back to model-agnostic facts | Click a cell to list the failing nodes and the missing path; create stubs (a note from the type's template plus a proposed core node); open nodes in the Graph explorer; open `expectations.yaml` |
| Graph explorer | Neighborhood of a node, filtered by type, domain, layer, relation, minimum confidence and as-of date; its notes and sources | Open note, copy node ID, show path between two nodes, confirm an edge |
| Connectors | Per connector (including the vault): configuration, status, last sync, error counts, skipped items, source link integrity | Trigger sync, view skipped items, link a node to a source, edit the vault root and mappings |
| Automations | Catalog, run history, logs, last output, pending proposals | Run, dry-run, view diff, approve a proposal |
| Settings | All settings in Appendix A with the effective default beside each value, including the **autonomy matrix** (one level per action class, with optional overrides per agent profile, domain, input type and target type) and the Studio appearance (highlight color) | Edit a value; the Studio shows the diff before writing `workspace.yaml` |
| Workspace | Active workspace, switch, create, archive, wipe | New-workspace wizard |
 
The Domains group hosts the domain dashboards; the Viewpoints view lists the user's own and agent-made viewpoints. The Completeness *Matrix* lens is a health measure, distinct from the viewpoint *matrix* layout; the Graph explorer is a quick neighborhood browser, distinct from a saved *graph* viewpoint.
 
**Blocking prompt.** If caid finds that `graph/` and the database both changed since the last sync (section 5.8), the Studio shows a blocking prompt asking which to keep.
 
**Editor integration.** Front matter and model diagnostics appear in the Problems panel and inline. A status bar item shows the active workspace and health score. Commands are in the command palette (`CAI: Run check`, `CAI: Switch workspace`, `CAI: Open domain`).
 
**Agent switching.** The Studio never calls a model. Agents read the graph and validate through `cai-mcp`; the extension only registers the MCP server in the IDE it runs in. Where the Studio offers to build or change something from a question (a viewpoint, an ingest), it hands the question to the agent session of the IDE through MCP. The Domains group and the agents' domain skills read the same data from `get_domain`, so what the user edits by hand is the blueprint agents sort by.
 
## 10. Health checks
 
Each check is one file in `checks/` (engine or workspace) that runs graph or file queries and returns a score from 0 to 100 plus the offending nodes. Results are dated JSON snapshots in `.state/health/`, which the trend charts read, and every result can be cut per domain. Thresholds are defaults, tunable in the Settings panel. Node and edge checks apply to the core layer and the baseline state unless a viewpoint or lens says otherwise. Results use three bands everywhere: **ok**, **warn**, **fail**.
 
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
| Low-confidence edges | Share of core edges still proposed; oldest age in the review queue | above 20% or older than 30 days | above 40% |
| Cardinality conflicts | Nodes with two current edges of a relation whose cardinality is `one`, within one state | any | above 5 |
| Staleness | Core notes with `last_modified` older than the limit, weighted by type | above 10% | above 25% |
| Source freshness | Time since last successful sync per scheduled connector (manual connectors excluded) | above 1 day | above 7 days |
| Source link integrity | Linked sources that disappeared, where the connector can verify; content-hash changes for sources whose content is pulled | any | above 5% |
| Duplicate detection | Pairs of core entity nodes of the same type with embedding similarity of 0.95 or higher | any pair | not applied |
| Working duplicates | Working nodes with similarity of 0.9 or higher to a core node, not yet merged or archived | above 10 | above 50 |
| Promotion backlog | Candidates and merge proposals waiting in the review queue | above 50 or older than 30 days | above 200 or older than 90 days |
| Inbox age | Files in watched folders without a decision | any older than 7 days | any older than 30 days |
| Export in sync | `graph/` matches the database | not applicable | any difference not covered by a pending write |
| Projection in sync | Generic Node and Edge rows for core entities, notes and sources match the typed tables (same IDs, types, labels, common columns and props); working items excluded | not applicable | any difference |
| Engine hygiene | Company-specific strings or model type names in the engine repository. Allowed: reference domain names under `methods/`, and anything under `tests/fixtures/` (fictional or anonymized only) | not applicable | any |
 
**Overall score.** A weighted mean of the check scores, with weights per node type, and optionally per domain, in `workspace.yaml`. A failed check turns its card red; it does not block agents from reading the vault.
 
## 11. Automations
 
An automation is a versioned workflow file with a trigger, steps and an output contract. It lives in `automations/` (engine) or the workspace's `automations/`, runs in `caid`, and is independent of any agent's config folder. Steps are deterministic (queries, file edits, connector calls) or agent steps that call a model through the configured provider (`agent.provider`). Automations rely on graph relations, never on folder shape.
 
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
autonomy: auto                     # one of the section 12.4 levels
tests: tests/weekly-vault-review.yaml
```
 
**Rules**
 
- Automations write files under the vault and the graph through caid. v1 has no external writes.
- Every automation supports dry-run, producing a diff the Studio can show first.
- Each ships with a fixture-based test, run by `cai test` against a sample workspace under `tests/fixtures/`.
- Schedules run through the OS scheduler calling the CLI one-shot, so they work with the IDE closed.
- Review notes go to the folder configured in `workspace.yaml` (`folders.reviews`).
**Question-driven pipelines.** Everyday ingestion sorts whatever arrives. A question-driven pipeline works the other way round: it starts from a stakeholder question and pulls in just enough to answer it. The question is the `question` field of a viewpoint (section 4.9), so one file tells the pipeline the scope (domains, types, relations), what a good answer needs (the expectations that cover those types) and what the answer will look like (the layout).
 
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
4. **Same safeguards as everyday ingestion.** Dry-run first, ambiguous items to the review queue, one revertible batch, autonomy levels from section 12.4.
5. **Progress is recorded.** Each run reports the question and the gaps before and after, so readiness per question can be trended.
6. **Agents can do both steps.** "Build me an overview of X" becomes `save_viewpoint` followed by `run_automation ingest-for-question`.
7. **Confluence is searched, not pulled.** In v1 the pipeline has no Confluence pull (section 7.4). Pages the agent step finds in the `agent_search` wikis become linked source nodes and evidence; their content is never copied into the vault.
**Starter catalog.** Everyday inbox sorting is native to the ingestion pipeline (sections 7.1 and 13), not an automation.
 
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
 
## 12. Agents and autonomy
 
### 12.1 Contract
 
Agents use the vault through one contract, `cai-mcp`, so commands, skills and agent definitions keep working in any agent that speaks MCP. The platform ships agent-neutral instruction files; thin adapters generate each tool's native format.
 
- **Orient:** before working in a domain, the agent loads that domain's skill (section 12.2). `get_domain` supplies the live facts the skill refers to.
- **Read:** agents call `search_context` and `traverse` instead of grepping the vault. Results follow the default visibility in section 5.9; `get_model` tells the agent which domains, types, relations and vocabulary terms exist.
- **Answer a question:** the agent first looks for a viewpoint that fits (`list_viewpoints`, `run_viewpoint`). If none fits it creates one with `save_viewpoint`, so the next person or agent asking the same question reuses it.
- **Write, notes:** agents edit the prose of Markdown notes directly.
- **Write, graph:** everything structural goes through MCP tools. `create_node` assigns the prefixed ID, applies the template and fills required fields; `update_node`, `set_edges`, `remember`, `rename_note` and `move_note` as described in section 8. Changes to the model, including domains, go through `propose_model_change`.
- **Validation feedback:** after editing notes the agent calls `validate_notes`, which returns each error with field and rule. The Studio shows the same errors as diagnostics.
- **Commit gate:** a pre-commit hook flushes the export and runs `cai check` on staged notes. It blocks Tier 1 schema errors only in enforced folders (section 5.7); warnings never block.
- **Grounding:** every agent answer cites node IDs returned by the tools and marks each as core or working.
- **Without a running caid:** cai-mcp starts caid on demand, so a terminal-only agent session works.
### 12.2 Domain skills
 
Each domain has one top-down skill, so an agent that starts working in a domain always has the same reference for how that domain works, how to place content in it and how it connects to the others. A domain skill is assembled by `cai sync-agents` from three parts:
 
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
Every domain skill ends with: for any link to another domain, follow the cross-reference procedure. An **intent-router skill** picks the domain first (or asks `where_does_this_belong` when it is unclear), loads that domain's skill, and for a stakeholder question first looks for a viewpoint that answers it. Custom domains get a skill from the same template; no engine change is needed. Skills are data, not authority: overlays and headers guide agents but grant no permissions.
 
### 12.3 Cross-reference procedure
 
`methods/cross-references.md`, shared by every domain skill. It applies the rules of section 4.5:
 
1. Decide whether the link is real: does one entity of this domain relate to a specific entity of another domain, with evidence?
2. Look up the catalog (`get_model`, or the header's cross-domain table) for a relation between the two types.
3. Reference both ends by node ID, never by path or title. Use `set_edges` for the edge; use `related_entity_ids` in front matter for weak links from a note.
4. Set confidence and evidence honestly. Below the trust threshold the edge is proposed; do not raise confidence to avoid review.
5. Store one edge per fact, in the catalog's direction.
6. If no relation exists, call `propose_model_change` for a new relation (pick its vocabulary term first, then a company name), or `remember` a free-text working edge while waiting. Never invent a core edge type.
7. Do not copy content into another domain's folder tree and do not nest folders across domains. Put the content where its own domain says and link to it.
8. After linking, check that the expectations that cross this boundary now hold, and mention unresolved ones in the answer.
### 12.4 Autonomy levels
 
Four levels, set per action class in the Settings panel (stored in `workspace.yaml`). The table is the **single authority** on what happens automatically: the former separate ingest and promotion mode settings are folded into it. Every action is logged with the level that allowed it. Agents cannot change settings.
 
| Level | Behavior |
| --- | --- |
| auto | The agent acts; the action is logged and reversible through Git or the review queue |
| notify | The agent acts; the action also appears in a review feed in the Studio |
| propose | The action is queued as a proposal until the user approves it |
| blocked | Not available to agents |
 
| Action class | Default |
| --- | --- |
| Edit notes in the vault | auto |
| Create, rename or move nodes and notes (up to 25 files) | auto |
| Agent writes to the core through MCP (`create_node`, `update_node`, `set_edges`) | auto; edges and classifications below the trust threshold are stored as proposed |
| Write working-layer nodes and edges (`remember`) | auto |
| Classify and queue proposals (write proposed items to the review queue) | auto |
| Apply ingest items without a person deciding (file moves, front matter, confirmed nodes and edges) | propose; at level `auto`, items at or above `confidence.auto` are applied and the rest queued |
| Confirm or reject proposed edges | notify |
| Supersede a core edge | notify at confidence 0.7 or above, propose below |
| Promote a working item to core | propose; at level `auto`, candidates at or above `promotion.auto_confidence` are promoted |
| Merge a working node into a core node | propose (never auto) |
| Retire a node (deprecate or archive) | notify |
| Hard-delete nodes, or change more than 25 files in one action (including a folder move) | propose |
| Model changes (domains, types, relations, expectations) | propose |
| Create, edit or delete a saved viewpoint | notify |
| Realize a target element (flip it to baseline) | propose |
| External writes of any kind | blocked in v1 (Jira writes and Confluence publishing included) |
 
Overrides: a level can be overridden per agent profile (a skill declares the profile it runs under, for example a curator profile with `auto` for bulk edge confirmation), per domain, per input type (for example email) and per target type. Actions the user performs in the Studio are not agent actions and need no level. The defaults are assumptions to tune.
 
### 12.5 Native versus skill
 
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
| Drafting documents | Templates and structure checks | The writing itself, called through cai-mcp |
 
The user's existing `cai` skill shrinks to an intent router. What it carries about the company's model (types, templates, rubrics) moves into the workspace `model/` and notes; what it says about how the company works per area moves into the domain overlays; the generic method moves into `methods/`; everything it loads from scripts moves into the engine.
 
### 12.6 Adapters
 
| Target | Generated from the neutral definitions |
| --- | --- |
| Claude Code | Skills and commands in its project folder, one skill per domain, plus MCP registration |
| Cursor | Rules, commands and agents in Cursor's project folder, one skill per domain, plus MCP registration |
| Other MCP agents | MCP registration only, with the neutral instructions and domain skills as a system prompt file |
 
The neutral definitions live in `methods/` and `automations/` in the engine and in the workspace's `model/` (including `model/domains/`) and `automations/`. Adapters are generated by `cai sync-agents` and are build output, not edited by hand. Changing a domain overlay or the model regenerates the affected domain skills at the next sync.
 
## 13. Workspace lifecycle and ingest workflow
 
### 13.1 Lifecycle
 
A job change is a sequence of seven operations, each available from the Studio wizard and, where listed in section 8.2, the CLI.
 
1. **Create:** scaffold `workspaces/<name>/` from a template with an empty `model/`, initialize a Git repository that ignores `.state/`, and write a starter `workspace.yaml`.
2. **Connect:** declare connectors (the vault root, Jira projects, Git repositories, the org chart, Confluence link settings), excluded folders and connector mappings in `workspace.yaml`; store credentials in the OS keychain under a workspace-scoped name.
3. **Model:** propose, in order, domains (starting from the reference set and adapted to the material), types per domain, relations (each domain's hierarchy relation and the cross-domain relations) and expectations, from a sample of existing content (folder structure, front matter, headings, existing IDs, and in the first migration the CAI skill) following the modeling method. The user reviews and applies it, then writes or generates the domain overlays. First stakeholder questions are added as viewpoints; they steer what to ingest next. Ingest refines the model later.
4. **Ingest:** fit existing content into the model (section 13.2). This step matters most.
5. **Build:** run the ingest (`cai ingest run`): connectors, validation, graph and indexes, the first `graph/` export and the first health snapshot.
6. **Work:** activate the workspace; agents and the Studio see only that company's context. `cai sync-agents` generates the domain skills. Work runs in short cycles: a stakeholder question, a question-driven ingest for it, a look at the Completeness view, a pass through the review queue, and a model adjustment where the evidence calls for one.
7. **Retire:** `cai workspace archive <name>` zips the folder including `graph/` and drops `.state/`; `cai workspace wipe <name>` deletes the folder and its keychain entries, after confirmation.
**Isolation rules.** caid holds one active workspace; switching closes the previous database first. No state is shared across workspaces: separate domains, models, graphs, caches, logs and keychain entries. Cross-company learnings enter the platform repository only as generic methods, checked by the Engine hygiene check.
 
### 13.2 Ingest: cold start and everyday sorting
 
One workflow, shown in the Ingest view, serves two situations: in a new workspace it fits a large pile of existing content into the model (bulk adoption); afterwards it keeps sorting whatever arrives unsorted (inbox). The question is the same: which domain does this belong to, where does it sit in that domain, and what does it say? The platform writes what it is sure about and queues the rest. Nothing is dropped, and nothing is written without a diff the user could have seen first.
 
**Inputs**
 
| Input | How it arrives | Handling in v1 |
| --- | --- | --- |
| Existing folders | Notes already in the vault | Bulk adoption: scan, plan, apply by folder |
| Inbox folder | Files in a watched folder (`ingest.watch_folders`, default `TO BE SORTED`) | Classified on arrival; listed in the Inbox |
| Meeting notes | Markdown or text file in the inbox, or pasted text | Handled as a note; decisions, named entities and follow-ups are extracted |
| Emails | Saved as Markdown or text in the inbox | Handled as a note, with sender, date and subject kept as source metadata; no mail connector in v1 |
| Pasted text | Pasted into the Studio | Written to the inbox as a note, then handled like any file |
| Session output | Session recorder touch-list | Notes a session touched are listed first |
| Connector pulls | Jira, Git, org chart | Same items and review objects; already typed, so rarely need sorting |
 
Files that are not text (images, PDFs, Office files) are listed as "needs text" and are not classified in v1; they are outside the *resolved* count and tracked separately.
 
**Jobs the Ingest view serves**
 
| Job | What it must do | Check |
| --- | --- | --- |
| Bring in what the user already has | Scan existing notes and propose domain, placement and links per folder as a dry run | Counts per folder (and per domain) of linked, planned and in review; ambiguous notes go to the review queue, never written |
| Sort what arrives | Classify each new inbox file on arrival and list it, ranked by confidence | A proposal exists within one poll interval plus classification time |
| Capture a meeting or an email | Extract decisions, entities and follow-ups and route each | Each extracted item shows kind, confidence, destination and source passage |
| Decide quickly where sure, carefully where not | Apply everything at or above `confidence.trusted` in one step; inspect the rest | Each item shows its evidence; domain, type, folder and link are editable before applying |
| Place the file correctly | Write minimal front matter and `entity_id`, move the file into the right place in its domain's tree, link the note node | Existing front matter keys are never overwritten without showing the change |
| Undo and audit | Record every applied batch and allow revert | A history lists each batch's files and graph changes |
| Watch progress and graduate folders | Show coverage per folder; switch a folder to enforced validation at `ingest.coverage_target` | Graduated folders raise errors for new unlinked notes |
| Tune how much happens by itself | Set the autonomy level of *Apply ingest items* (overridable per input type, folder and domain) | Automatically applied items appear in the batch history |
 
**Cold start (bulk adoption)**
 
1. **Scan:** inventory every note: parseable front matter, missing keys, legacy aliases, existing `entity_id`, folder, template tags. Excluded folders are skipped.
2. **Plan:** for each note, propose a domain, minimal front matter, a type from that domain, a placement in the domain's tree and links (including cross-domain links), each with a confidence and the evidence used. The plan is a dry-run diff.
3. **Apply by folder:** create note nodes, entity nodes and links for the approved part, and write `entity_id` and minimal front matter into those notes. Ambiguous items go to the review queue.
4. **Review:** the user and agents resolve the queue in the Studio or through MCP. Decisions are written to the graph and `decisions.jsonl`, so they survive a rebuild.
5. **Graduate:** when a folder reaches its coverage target, switch it from adoption to enforced validation.
**Everyday sorting (inbox)**
 
1. **Arrive:** a file lands in a watched folder, or text is pasted. It is picked up at the next change check.
2. **Classify:** the classifier proposes a domain, then a type from that domain, a folder, the entity the note belongs to and the items found, each with a confidence and method. Below the floor (0.4) no type is proposed: the note goes to the review queue as *unclassified* (it stays visible in the Inbox, and only extracted free-form items are created).
3. **Decide:** the user applies the item, edits its placement, leaves it or ignores it. *Apply all trusted* applies every item at or above `confidence.trusted`; at autonomy level `auto`, items at or above `confidence.auto` are applied without a decision.
4. **Done:** the note is resolved: linked to an entity, in the review queue, or ignored by decision.
**Ingest items and batches.** An ingest item is one file or one pasted text. Items are derived, not stored: they are the note nodes in watched folders without an entity link, plus notes in a plan, with their cached proposals in `.state/cache/`. The Inbox is a filtered view of the review queue plus cached proposals. An ignored item is marked in the note node's `props` and recorded in `decisions.jsonl`, so it is not proposed again and the mark survives a rebuild. An applied batch is one Git commit with the file moves, front matter changes and resulting `graph/` changes, with the trailer `CAI-Batch: <id>`. Reverting a batch reverts that commit; `caid` then reloads the database from the export.
 
**What is extracted and where it goes**
 
| What was found | Destination |
| --- | --- |
| The note belongs to an existing entity | Note node linked to that entity; `entity_id` written to the note; the file is placed under the entity's domain root |
| A new entity or relation that fits the model, with enough evidence | Core layer as `proposed` in the review queue; confirmed directly at autonomy level `auto` at or above `confidence.auto` |
| A relation between entities of different domains | Cross-domain edge in the core layer, proposed or confirmed by confidence; never a folder move |
| Content describing something planned or desired | Target element (state `target`) in the core layer, proposed; never replaces a baseline element until realized |
| A free-form fact, action, question or idea | Working layer, with `created_by` set to the ingest run |
| Matches an existing working item | Updates that item (evidence, `last_seen`) instead of duplicating |
| Ambiguous domain, type or target (two candidates within 0.1) | Review queue as an unlinked note; nothing is written to the file |
| Looks like a duplicate of an existing note | Review queue as a merge proposal |
| Several notes that fit no type in a similar way | Review queue as a model proposal for a new type or relation |
| Several notes that fit no domain in a similar way | Review queue as a model proposal for a new domain |
 
**Assisting features.** The session recorder feeds ingest with the notes a chat touched and the graph reads it ran, so the classifier can use that context and the Ingest view lists what the user is working on first. In bulk adoption the per-folder table shows the same coverage figure as the Note coverage check.
 
## 14. Security and data handling
 
v1 has no accounts or permissions, so safety comes from keeping everything local and the surface small.
 
- **Loopback only.** caid binds to 127.0.0.1, rejects non-local origins and requires a random per-session token in a user-only file. The Studio, cai-mcp and the CLI read the token from that file.
- **Secrets in the keychain.** `workspace.yaml` holds only a keychain entry name; logs redact tokens.
- **Read-only queries.** Graph queries run from a named catalog with parameters; no free-form write queries are exposed to agents.
- **Writes are visible.** Notes change as files; graph and model changes go through caid and appear in Git history as diffs. The pre-commit hook blocks Tier 1 schema errors in enforced folders.
- **Working memory is untrusted by default.** Working items carry writer and evidence and are excluded from default search, so content from an untrusted source cannot reach default answers until promoted.
- **Autonomy levels bound agents.** Every action is logged with the level that allowed it (section 12.4). Hard deletes, bulk changes, folder moves above the file limit, model changes (including domains) and merges into core need approval by default. External writes are blocked in v1; a later external write needs a previewed diff and approval.
- **Skills are data, not authority.** Autonomy levels apply regardless of what a skill says; agents cannot change settings.
- **Data leaving the machine** only by choice: a hosted embedding or model provider. The Studio shows an indicator when the active workspace uses one.
- **Employer data.** Company content and credentials may be subject to the user's employment agreement. Notes, the `graph/` export (titles, summaries, relations and the company's structure), `model/` and domain overlays all count as company data. Keep workspaces outside the platform repository and outside personal cloud sync, never commit company data to the platform repository (fixtures derived from a real vault are anonymized first), and confirm with the employer what may be copied or kept after leaving. Revisit this section before sharing the platform with other teams, when accounts and permissions become necessary.
## 15. Roadmap
 
Phases 0 to 5 plus an optional phase 6, each ending with something usable and an exit gate that must be met before the next starts.
 
| Phase | Scope | Exit gate |
| --- | --- | --- |
| 0. Separate | Set up the platform repository and a first workspace; move the CAI skill's generic guidance into `methods/`; draft `domains.yaml`, `types.yaml`, `relations.yaml` and the first overlays. The first model is inspired by the CAI skill and/or proposed by an agent given access to the current vault, then reviewed; this is the first migration step. Add the Engine hygiene lint; save 30 benchmark questions with known answer nodes and record today's top-5 hit rate; create anonymized fixtures from the vault for tests | Engine repository passes the lint with zero company strings and type names; benchmark recorded; first model reviewed |
| 1. Engine | caid; autonomy-level enforcement; storage adapters; typed node and relationship tables generated from the model; generic Node and Edge tables (layer, validity, ranking and label columns); the Chunk table and vocabulary-aware Cypher templates; model loader and validation, including domains, roots and hierarchy relations; write-through export (`nodes`, `edges`, `decisions`) and reload; generic edge model with confidence and reconciliation; hybrid search with ranking and domain filter; baseline or target state, the relation vocabulary and the impact query; working layer with `remember`, resolution and promotion settings; the vault connector with change detection; ingestion; MCP server; operational CLI | From an empty `.state/` and the `graph/` export, `cai ingest run` and `cai check` reach a top-5 hit rate on the benchmark at least equal to Phase 0's |
| 2. Model and ingest | Model proposal (domains, types, relations with vocabulary terms, expectations) from existing content, scan, plan and apply, domain-first classifier, extraction from meeting notes and saved emails, ingest items and batches with revert, review queue, session recorder, inbox classification, per-folder enforcement, domain methods, cross-reference method and generated domain skills | The current vault has every in-scope note resolved (linked, in the review queue, or ignored) under a reviewed model with domains |
| 3. Studio v1 (VS Code) | Ingest (inbox and bulk adoption), Domains group with domain dashboards (including the org chart and wiki-style dashboards) and the Relation vocabulary view with impact query, Viewpoints (create, edit, agent tools, editable diagram layout), Review queue (including model proposals), Working memory, Settings (including the autonomy matrix and highlight color), Health overview, Front matter view, Completeness view with matrix, slice and gap lenses, Graph explorer, Workspace wizard, status bar, diagnostics | Fewer than 50 open review items and no failed check in the health overview |
| 4. Connectors and automations | Connector interface, then the reference connectors: Jira work items, Confluence links, Git repositories, org chart; source link integrity; connector status in the Studio; automation runner with dry-run; first automations including the domain tree review and question-driven ingestion | A Jira project is in the graph and Confluence pages are linked from notes, both from the platform |
| 5. Portability proof | Create a second, fictional workspace with a different domain set and model end to end; agent adapters for a second agent; verify the Studio package in Cursor | Second workspace runs with zero engine changes |
| 6. Share and sync (optional) | Confluence pull and publish; further connectors; accounts and permissions, packaging, docs, selected views for team leads | Decided after phase 5, based on demand |
 
## 16. Assumptions and open questions
 
### Assumptions
 
- The first model is drawn from the user's CAI skill and/or from an agent reading the current vault; it is reviewed by the user before it is applied.
- Storage is typed (section 5.1). If keeping the generic tables in step proves costly, they can shrink to the search columns only.
- Technology assumptions to verify in Phase 1: the embedded database's vector and full-text extensions work as described in section 5.9, including filtered vector search; relationship tables can span several node tables (otherwise the engine generates one per pair of endpoint types).
- The engine and extension are TypeScript; the graph database sits behind the two adapter interfaces.
- Ports 7421 and 11434 are defaults, changeable in `workspace.yaml`.
- Agents run with the vault as their working directory.
- The vault lives inside the workspace repository by default. A vault connector pointing at a folder outside it is supported; change detection then uses the vault's own repository if it has one, otherwise a content-hash scan.
- All Jira work items in the configured projects become nodes; scope is set by JQL.
- DESCRIBES and HAS_SOURCE are engine relations; NOTE-, SRC-, MEM- and EDG- are engine ID prefixes. All other types, relations, domains and prefixes come from the workspace model.
- Defaults chosen to be tuned on the real vault are listed in Appendix A.
### Open questions (the default applies until decided)
 
- [ ] **Vault location.** Should the vault always live inside the workspace repository, or may it stay where it is and be referenced by the vault connector? Default: inside for new workspaces; referenced vaults allowed.
- [ ] **Jira scope.** Which projects and statuses are in scope first? Default: all items in the projects named.
- [ ] **Agent profiles.** Which profiles first, and what may each do without approval? Default: one general profile with the defaults in section 12.4.
- [ ] **First views.** If only two Studio views could be built first, which? Default: Review queue and Health overview (the Ingest view may compete).
- [ ] **Hosted providers.** Is the employer comfortable with Jira content or notes being embedded by a hosted provider? Default: local only.
- [ ] **Preferences.** Should agent and user preferences live as working nodes (which lose priority when unused) or in a pinned file that never decays? Default: working nodes with the label `preference`.
- [ ] **Exclusions.** Should mail and meeting content be excludable per sender before it is embedded? Default: folder exclusion only.
- [ ] **Transcripts.** How should long meeting transcripts be handled? Default: extraction per heading section, no size limit.
- [ ] **Batch revert.** Can any past ingest batch be reverted, or only the latest? Default: any, as long as later changes do not conflict.
- [ ] **First viewpoints.** Which stakeholder questions are the first three viewpoints? Default: none until the first model is applied.
- [ ] **Later connectors.** Which platforms come after the v1 set (for example SharePoint, Azure DevOps, Miro, Productboard), and when does Confluence sync start? Default: none until phase 5.
- [ ] **Diagram export.** Should a diagram viewpoint export as an image? Default: not in v1; an image export is a small later addition.
- [ ] **Specific domain dashboards.** Which other domains besides Organization and Strategy get a specific dashboard first (for example a process map for Processes, a product tree for Portfolio)? Default: the generic dashboard.
---
 
## Appendix A. Settings reference
 
Every key is edited in the Studio Settings panel (diff shown before writing `workspace.yaml`). Defaults are assumptions to tune. Sections that define the behavior are in the last column.
 
| Key | Default | Meaning | Section |
| --- | --- | --- | --- |
| `connectors.vault.root` | `vault/` | Root folder of the vault | 6, 7.4 |
| `folders.inbox` / `ingest.watch_folders` | `["TO BE SORTED"]` | Watched inbox folders | 13.2 |
| `folders.reviews` | `reviews` | Folder for generated review notes | 11 |
| `excluded_folders` | none | Folders skipped by ingestion | 7.1 |
| `confidence.trusted` | 0.7 | Trusted threshold; also the "apply all trusted" cut-off | 5.6 |
| `confidence.floor` | 0.4 | Below this nothing is created | 5.6 |
| `confidence.ambiguity_margin` | 0.1 | Two best candidates within this are ambiguous | 5.6 |
| `confidence.auto` | 0.85 | At autonomy level `auto`, apply ingest items at or above this | 12.4 |
| `autonomy.<action class>` | per table | Level per action class, with overrides per agent profile, domain, input type and target type | 12.4 |
| `validation.enforced_folders` | none | Folders where Tier 1 errors block | 5.7 |
| `ingest.coverage_target` | 0.95 | Coverage at which a folder can graduate | 13.2 |
| `ingest.extract` | `[decisions, entities, actions]` | What is extracted from notes | 13.2 |
| `ingest.bulk_limit` | 25 files | Approval needed above this in one action | 12.4 |
| `promotion.min_evidence` | 2 | Evidence references before a candidate | 7.2 |
| `promotion.min_confidence` | 0.4 | Classifier confidence below which no candidate is made | 7.2 |
| `promotion.auto_confidence` | 0.85 | At level `auto`, promote at or above this | 7.2 |
| `promotion.per_type` | none | Overrides per target type | 7.2 |
| `resolution.merge_threshold` | 0.9 | Embedding similarity that queues a merge proposal | 7.2 |
| `working.extract_from_notes` | off | Extract working items from Tier 0 notes | 7.2 |
| `ranking.*` | table in section 5.9 | Layer weight, half-life, floor, bonuses | 5.9 |
| `embedding.provider`, `embedding.idle_minutes` | local, 10 | Embedding model and idle stop | 7.3 |
| `agent.provider` | none | Model provider for agent steps in automations | 11 |
| `health.thresholds.*`, `health.weights.*` | table in section 10 | Warn/fail thresholds and score weights | 10 |
| `schedules.*` | per automation | OS-scheduler schedules | 11 |
| `ports.caid`, `ports.embedding` | 7421, 11434 | Local ports | 3.2 |
| `studio.highlight_color` | `theme` | Accent color for selection, focus and primary buttons: `theme` (follow the VS Code theme) or a hex value | 9 |
| Fixed defaults (not settings) | poll 5 s; embedding batch 16 chunks; export within 5 s | | 5.8, 7.3 |
 
## Appendix B. Glossary
 
- **Vault:** the root folder where all of the user's text and Markdown files live; it can also be opened as an Obsidian vault and may include other file types. It is the root folder of the corporate data. The vault connector points at it.
- **Workspace:** one company's folder and Git repository: vault, model, graph export, settings and ignored `.state/`.
- **Engine / platform:** the portable software (caid, MCP server, CLI, Studio, methods) the user owns; contains no company facts.
- **caid:** the engine service; the only writer of the graph database.
- **Studio:** the VS Code extension; views over caid.
- **Entity node:** a typed enterprise entity (core) or a free-form item (working).
- **Note node / source node:** a Markdown file; an external location. Both belong to the engine, not the model.
- **Core / working layer:** typed model content / free-form, unproven knowledge.
- **Baseline / target:** what exists today / what is planned or desired.
- **Domain:** a named part of the model with its own types, one folder tree and at most one hierarchy relation.
- **Domain dashboard:** the generated view of one domain in the Studio's Domains group; not a viewpoint.
- **Hierarchy relation:** the one catalog relation a domain uses for its drill-down, child to parent, declared in `domains.yaml`.
- **Cross-domain relation:** a catalog relation whose endpoints are in different domains.
- **Catalog:** `relations.yaml`, the list of allowed relations.
- **Vocabulary term:** a framework-neutral relation kind (composition, serving and so on) that a catalog relation may declare.
- **Viewpoint:** a saved, named view that answers one stakeholder question.
- **Expectation:** a rule stating what a well-formed model looks like for one type.
- **Resolved note:** an in-scope note that is linked to an entity, in the review queue, or ignored by decision.
- **In scope:** a text note outside excluded folders. Non-text files are "needs text" and outside the resolved count.
- **Retire:** set a node's status to deprecated or archived and supersede its edges; the normal way to remove a core node.
- **Hub note:** a folder's `_{folder-name}.md` note with `note_kind: hub`; needs no entity link.
- **Type label (`type_label`):** the human-readable name of a node's type, for people only.
- **Inbox:** a watched folder (default `TO BE SORTED`) whose files are classified on arrival.
- **Batch:** one applied ingest run, recorded as one Git commit with a `CAI-Batch` trailer.
## Appendix C. Decision log
 
Decisions taken in the revision 3.4 review (Nov 18 to 19, 2026), earlier defaults now settled, and the 4.1 amendments (D31 to D35).
 
| # | Decision |
| --- | --- |
| D1 | Viewpoint measures may use a numeric property of the type. |
| D2 | Retire is the normal removal; hard delete exists only as an explicit action at autonomy level `propose`. |
| D3 | Typed edges are written to the graph through caid; front matter carries only entity, related-entity and source links. |
| D4 | The autonomy table is the single authority on automatic behavior, set from the Settings panel with sensible defaults. The separate `ingest.mode` and `promotion.mode` settings are removed; their behavior is autonomy levels plus an `auto` confidence threshold. |
| D5 | "100% resolved" replaces "100% linked": linked, in the review queue, or ignored by decision. Below-floor inbox files go to the review queue as unclassified. |
| D6 | "No auth" means no accounts or permissions; a per-session token is required. |
| D7 | Fixtures for tests live under `tests/fixtures/`, are fictional or anonymized, and are excluded from the hygiene lint. Examples taken from the real vault are anonymized first. |
| D8 | The generic Node and Edge tables are a projection for core entities, notes and sources and the native store for working items. |
| D9 | "Stale owner sweep" becomes "Ownership sweep" (nodes whose owning unit was retired). |
| D10 | Staleness uses `last_modified`; `updated_at` and front matter `confidence` are not used. |
| D11 | A domain's hierarchy is declared only in `domains.yaml`; `hierarchy_of` is dropped from `relations.yaml`. |
| D12 | Cardinality, expectations and checks evaluate within one state; baseline by default. |
| D13 | The first model is inspired by the CAI skill and/or proposed by an agent from the current vault; this is the first migration step. |
| D14 | Confluence is link-only in v1: no sync and no publish; automation of sync comes later. Amended by D31: agents may search it for evidence. |
| D15 | The CLI is reduced to an operational set (hooks, scheduler, install, tests). Agents use MCP; ad hoc user commands are dropped. |
| D16 | Hub notes (`note_kind: hub`) are exempt from entity-link checks; their member lists are generated. |
| D17 | Review decisions are exported in `graph/decisions.jsonl`. |
| D18 | Front matter is authoritative for the links it declares; rejected proposals are not revived by automation. |
| D19 | Enforcement of validation is per folder; the workspace-wide adoption flag is dropped. |
| D20 | Default search returns core baseline nodes, flags those below the trusted score, and excludes proposed edges unless asked. |
| D21 | Impact direction per vocabulary term is fixed (section 4.4); a catalog entry may declare `inverse: true`. |
| D22 | `kind_label` is renamed `type_label`. |
| D23 | American spelling throughout (organization, realization, catalog, modeling). |
| D24 | VS Code is the first Studio target; Cursor follows after v1. |
| D25 | "Vault" always means the root folder of the user's text and Markdown files. |
| D26 | The vault (local file system) is a configurable connector pointing at the vault root. |
| D27 | The platform's relation vocabulary is not described in-app in terms of an external framework; the design basis is noted once (Appendix E). The optional external element mapping and its query placeholder are dropped. |
| D28 | Starter models, hierarchy required or optional, notes outside domain roots, a label per node by rule, free-form diagram shapes, rebuild on model change, Obsidian as a reading surface, mail connector, PDF text extraction: all settled in the body (optional or not in v1); no longer open. |
| D29 | Autonomy enforcement moves to Phase 1; Graph explorer and the Workspace wizard are in Phase 3. |
| D30 | Systems and applications is a domain of its own in the reference set. |
| D31 | Confluence evidence may come from an agent's search in the linked spaces; there is still no sync, and nothing is copied into the vault (amends D14). The question-driven pipeline searches Confluence in its agent step and has no Confluence pull. |
| D32 | Evidence points to files in the vault; Git is how the vault is tracked, not an evidence kind. |
| D33 | The default domain views become domain dashboards in a Domains group of the side panel; they are not viewpoints. Organization uses an org chart explorer and Strategy a wiki-style browser. |
| D34 | The Studio follows the VS Code theme; `studio.highlight_color` sets the accent. |
| D35 | The Relation vocabulary view and the impact query are Phase 3 Studio scope. Slice has a node mode and a question mode. Edges missing evidence and Unmapped relations become health checks (23 in total). The Studio hands questions to the IDE's agent and never calls a model itself. Model proposals, entity retirement and the export conflict prompt get Studio surfaces. |
 
## Appendix D. Changelog
 
- **4.1 (Nov 19, 2026).** Domain views become domain dashboards in a Domains group of the side panel (Organization org chart, Strategy wiki browser, a read-only Relation vocabulary view with impact query); the default views leave the Viewpoints view. The Studio follows the VS Code theme with a `studio.highlight_color` setting. Confluence evidence may come from agent search, and the question-driven pipeline searches it in its agent step instead of pulling; evidence always names vault files, never Git. Slice lens has node and question modes; Matrix diagonal defined. Two new health checks (Edges missing evidence, Unmapped relations). Studio surfaces for model proposals, entity retirement and the export conflict prompt; the Studio hands questions to the IDE's agent. Decisions D31 to D35.
- **4.0 (Nov 19, 2026).** Restructured and de-duplicated the whole specification; added the settings reference, glossary, decision log and changelog; moved personal vault facts to the migration baseline document. Design changes: Confluence is link-only; the vault is a configurable connector; the CLI is reduced to an operational set with a full API and MCP mapping; autonomy is the single control and configurable from Settings; hierarchy declared in `domains.yaml` only; `type_label` replaces `kind_label`; `decisions.jsonl` added to the export; per-folder validation enforcement; explicit rules for retire versus delete, state versus cardinality, front matter versus graph, and impact direction; Studio targets VS Code first. All decisions are listed in Appendix C.
- **3.4.** Typed storage again: a node table per entity type and a relationship table per catalog relation, with generic Node and Edge projections; human-readable labels; vocabulary placeholders in the query layer.
- **3.3.** Viewpoints gain an editable diagram layout.
- **3.2.** Baseline and target `state`; configurable viewpoints; relation vocabulary and impact analysis; Completeness view gains matrix, slice and gap lenses; question-driven pipelines; ownership stays a relation.
- **3.1.** Domains: one folder tree and one hierarchy relation each, cross-domain references only by relations; domain skills; Domains view.
- **3.0.** The workspace owns the model; the engine ships methods instead of types.
## Appendix E. Prior art and design basis
 
The platform is not built on an existing agent-memory layer, because those layers extract free-form entities and own their store, while this platform needs a typed core defined by each workspace and a graph exported to Git. It adopts these ideas:
 
| System | Idea adopted | Where it lands |
| --- | --- | --- |
| Graphiti | Edges carry when a fact was true and when it was recorded; superseded facts stay; every fact traces to evidence | `valid_from`, `valid_to`, `recorded_at`, `evidence` (section 5.2); `as_of` queries (section 5.9) |
| Mem0 | A write is compared with existing memory and ends as add, update, supersede or ignore | Reconcile step (section 7.1) |
| Hindsight | Retrieval combines lexical and entity matching with vectors | Full-text index and reciprocal rank fusion (section 5.9) |
| Letta | Memory has tiers: stable core context and a larger searchable store | Core and working layers (section 4.6) |
| A-MEM | New memories are linked to existing ones and enrich them | Resolution against core, merge proposals, `related_entity_ids` (sections 5.5, 7.2) |
| Cognee | Extracted entities are checked against an ontology before they count | The classifier checks candidates against the workspace model's domains, types and relations before promotion (section 7.2) |
| Hermes built-in memory | Small, human-readable, curated memory the user can inspect | The Working memory view, with evidence on every item (section 9) |
 
**Design basis (informative).** The modeling method, the domain structure, the relation vocabulary and the viewpoints follow ArchiMate practice for describing an enterprise. The platform itself is framework-neutral and does not refer to ArchiMate in its model files, views or tools.
