---
id: "03"
title: Domain & Data
status: approved
owner: Architecture
last_reviewed: 2026-11-19
ai_workflows: [WF-03, WF-06]
---

# 03 — Domain & Data Model

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This document is the canonical source of truth for the domain model and data structures: what exists, how it is related, how it is identified, and how it changes state. How data is stored technically is in 04; how users see it is in 02; what users do with it is in 01.

## 1. Scope

Owns: node kinds, domains, entity types, relations and the relation vocabulary, cross-domain rules, layers, baseline and target, expectations, the viewpoint file format, the table and column structure, IDs, links, front matter, confidence, validation tiers, lifecycle and state rules, the priority value, the export format, the workspace folder layout.

**The model belongs to the workspace.** A company's architecture, processes and organization are unique, so the engine imposes no domains, types, relations, roots or folder structure. The workspace declares them in `model/`.

## 2. Node kinds and engine relations

The engine knows only these structural kinds and relations. Everything else is workspace data.

| Kind | What it is | Layer |
| --- | --- | --- |
| Entity node | A typed enterprise entity (core) or a free-form item (working) | core or working |
| Note node | One Markdown file | always core |
| Source node | An external location (for example a Confluence page link) | always core |

| Engine relation | From → to | Meaning |
| --- | --- | --- |
| DESCRIBES | note → entity | The note describes the entity (`role`: primary or supporting) |
| HAS_SOURCE | entity → source | The entity's detail lives at the source (direction: pulled, linked or both) |

Reserved ID prefixes: NOTE-, SRC-, MEM-, EDG- (→ IDs). Also built in: the mechanism of domains, the standard relation vocabulary, the common columns, and the baseline or target state. A model with no domains and no types is valid (a new workspace starts that way).

## 3. Model files

| File | Declares |
| --- | --- |
| `domains.yaml` | Domains: id, title, description, folder root, hierarchy relation, optional engine method and workspace overlay |
| `types.yaml` | Entity types: name, ID prefix, **domain**, human-readable label and optional label rule, description, type-specific properties (JSON Schema; each becomes a column), template, placement hint (where notes of this type live, relative to the domain's root) |
| `relations.yaml` | The relation catalog: name, allowed from and to types, cardinality, optional vocabulary term and `inverse` flag |
| `expectations.yaml` | Completeness rules |
| `domains/` | Workspace overlays for domain skills: one Markdown file per domain describing how this company works in that domain |
| `viewpoints/` | Saved viewpoints: one YAML file per viewpoint |
| `templates/` | Note templates referenced by types |

Folder structure below each domain root is the vault's own. A folder's purpose is described in its hub note and in the placement hints of the types it holds.

**Changing the model** follows propose, review, apply, with a version bump (workflow → 01 · Model). Removing or retyping a type that nodes use shows the affected nodes first.

## 4. Domains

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

**Domain rules** (normative)

1. Every entity type declares exactly one domain. Model load refuses a type without one, or with one that `domains.yaml` does not list.
2. Every domain owns exactly one folder root. Roots never nest or overlap. A folder outside every root (an inbox, a journal, a review folder) belongs to no domain.
3. A domain has at most one hierarchy relation, declared only in `domains.yaml` through `hierarchy_relation` (D11). It is a catalog relation that connects child to parent among that domain's own types (for example a team to its parent unit). Its from and to types must all lie in that domain. Hierarchies need not be clean trees: cardinality may be `many`, and matrix structures are allowed. A domain without a hierarchy relation is flat and still has its folder tree.
4. A node's domain is derived: an entity node takes the domain of its type; a note node takes the domain of the entity its primary DESCRIBES edge points to, or else the domain whose root contains the file, or else none. Working nodes have no domain until promoted, though a writer may add a domain hint in `props` that the classifier uses. A note with no usable front matter under a domain root takes that root's domain as a classification hint and as its derived domain.
5. A domain can be added, renamed or removed as a model change. Removing a domain, or moving a type into another, shows the affected nodes and notes first.

**Reference domains (informative modeling guidance).** The modeling method recommends seven domains as a starting point, ordered from why the company exists down to what it runs on. A workspace adopts, renames, merges, splits or drops them. Systems and applications is a domain of its own (D30).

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

## 5. Entity types and human-readable labels

A type's `name` is a stable identifier that the model, queries and the export use (for example `OrgUnit`). It is not always the word people use, so each type declares a human-readable `label`, and every node carries one in its `type_label` column. Views and agents' answers say "Business unit" or "Team", not `OrgUnit`.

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
3. Renaming a label or adding a rule is a model change that touches no identity, edge or type (D22: formerly `kind_label`).
4. Prefixes must be unique and must not collide with the reserved engine prefixes; model load enforces this.

## 6. Relations and the relation vocabulary

Every relation type in `relations.yaml` is one catalog entry naming the allowed from and to types and a cardinality (`one`: a node can have only one current edge of that type within one state; `many`: any number). Each entry becomes its own relationship table (→ Storage structure).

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

**Catalog checks.** From/to and cardinality checks run in the engine: a mismatch is a warning below confidence 0.7 and an error at 0.7 or above. A relation that a domain uses as its hierarchy is named in `domains.yaml`; `relations.yaml` does not repeat that fact.

**Relation vocabulary.** Relation names belong to the workspace, but the engine knows a small, framework-neutral vocabulary of relation kinds (D27). A catalog entry may declare its `vocabulary` term. The company's names stay its own (OWNED_BY, RUNS_ON); the term is what the engine and agents reason with. Agents pick the term first and a company name second, so catalogs stay small and consistent. A relation without a term is allowed but listed as unmapped. No term is stored on nodes or edges.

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

**Impact semantics.** The `impact` query answers "what depends on this node, so what is affected if it changes or is retired". It follows the dependency-bearing terms in the direction shown; the `direction` parameter flips the answer to "what does this node depend on". Ownership questions follow assignment. The defaults are to be confirmed in Phase 1 against the benchmark questions (D21; → 07).

| Term | `impact` travels |
| --- | --- |
| serving, realization, flow, triggering | source to target |
| access | target to source (data object to the processes that use it) |
| composition, aggregation | whole to parts (against the stored direction) |

How named queries use the vocabulary is in 04 · Query layer; the read-only view of the catalog by term is in 02 · Relation vocabulary.

## 7. Cross-domain references

Domains connect only through relations in the graph. These rules are normative; the agent procedure that applies them is in 01 · Cross-reference procedure.

1. **A cross-domain relation** is a catalog relation whose allowed from and to types lie in different domains (a process OWNED_BY a team, a team ORGANIZED_AROUND a product, an initiative SUPPORTS a strategy, a process RUNS_ON an application). The engine derives within-domain or cross-domain from the endpoints' domains; nothing is flagged by hand and nothing is stored.
2. **Reference by node ID, never by path.** Folder names, file names and note bodies carry no cross-domain meaning. A note that mentions an entity of another domain lists it in `related_entity_ids`, which becomes a supporting DESCRIBES edge or a proposed edge.
3. **Link, don't copy.** Content lives once, in the folder tree of its own domain. Other domains reach it through edges.
4. **One direction per fact.** A cross-domain fact is stored as one edge in the direction the catalog defines; the reverse reading is a query, not a second edge.
5. **Same confidence rules** as other core edges (→ Confidence). The classifier proposes cross-domain edges with confidence and evidence; they appear in the review queue below the trust threshold.
6. **A missing relation is a model change.** When two entities of different domains clearly relate but no catalog relation allows it, the agent proposes a model change; it does not invent a free-text core edge. Free-text relations stay in the working layer.
7. **Expectations may follow cross-domain paths** (→ Expectations).

## 8. Layers: core and working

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
3. A new working node is resolved against core first (→ 01 · Remember) and never duplicates a core node it can be matched to.
4. A working item moves into core only by promotion (→ Lifecycle).

## 9. Baseline and target

Every entity node and every edge has a `state`: `baseline` (what exists today, the default) or `target` (what is planned or desired). No dates are modeled; when something is planned for, and its milestones, live in the notes that describe it.

- Target elements are ordinary core nodes and edges with `state: target`; a target node gets its type's ID prefix like any other.
- A target edge may connect baseline and target nodes; a baseline edge connects baseline nodes only. **Baseline never depends on target**: removing every target element leaves the baseline unchanged.
- Default search, views, checks and agents see baseline only, as with working items. `include_target` and a viewpoint's `state` setting bring target elements in.
- **Cardinality, expectations and checks evaluate within one state** (D12). A baseline OWNED_BY edge and a target OWNED_BY edge on the same node are not a conflict, and a target edge never supersedes a baseline edge on its own. Expectations and health checks count baseline elements by default; a viewpoint or the Gap lens can evaluate target elements.
- **Realization is proposed, not automatic.** When ingestion finds baseline evidence that matches a target element (a note, a connector item), a realization candidate enters the review queue. When the user confirms it, the element's state flips to baseline and the engine stamps `valid_from` at that moment; nobody enters a date. If the element replaces a baseline edge, the old one is superseded (→ Lifecycle).
- **The gap is a query:** a target element with no baseline counterpart is to be built; a baseline element that no target element carries forward is a retirement candidate. The Gap lens shows both, plus the unchanged elements (→ 02 · Completeness).
- Working-layer items, notes and sources have no state. If several futures are needed later, `state` can become a named scenario; v1 has two values.

## 10. Expectations

An expectation says what a well-formed model looks like for one type. It feeds the Completeness view and the Expectations check (→ 01 · Health checks). Paths may stay inside a domain or cross into others.

```yaml
- id: capability-has-owner
  for: Capability          # node type
  path: [OWNED_BY]         # relation types to follow, up to 3 hops
  to: OrgUnit              # type that must be reached
  min: 1                   # default 1
  group_by: OrgUnit        # optional: type to group results by in the Completeness view
```

A node satisfies the expectation when it reaches at least `min` nodes of the target type along the path through current, confirmed edges of the evaluated state. Proposed and rejected edges do not count. The score of an expectation is the share of nodes of type `for` that satisfy it. The domains of `for` and `to` are derived, so the Completeness view can group expectations by domain and show which ones are cross-domain.

## 11. Viewpoint definition

A viewpoint is a saved, named view of the graph that answers one stakeholder question. It is a file in `model/viewpoints/`, so it is Git-tracked, diffable and part of the workspace. Behavior is in 01 · Viewpoints; rendering is in 02 · Viewpoint layouts.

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

- A viewpoint stores no nodes: it selects and arranges.
- **Measures** are a small fixed set: `count(RELATION)`, `has(RELATION)`, `share(expectation-id)` and a numeric property of the type, for example a `maturity` property (D1). The engine validates a viewpoint on save and reports errors inline.
- **Diagram positions.** A diagram viewpoint stores only the positions the user moved (x and y in pixels), never elements or relations:

```yaml
layout: diagram
diagram:
  positions:                 # only elements the user moved; x and y in pixels
    AP-0017: [120, 80]
    AP-0021: [380, 80]
```

  Positions for nodes that no longer exist are ignored and listed by the Viewpoint validity check. A diagram needs at least one relation to follow.
- **Domain dashboards are not viewpoints.** They are generated from `domains.yaml` and are not stored as viewpoint files (→ 01 · Viewpoints and dashboards).

## 12. Storage structure: typed tables and generic projections

One database holds a graph, a vector index and a full-text index (technology and adapters → 04). Every node and every edge has a real type, and every node shares the same common columns, so the database keeps two kinds of tables on purpose.

- **Typed tables are the primary store of core entities and edges.** At model load a node table is generated for each entity type (the common columns plus one column per declared property, with column types taken from the type's JSON Schema) and a relationship table for each catalog relation (spanning the from and to types it allows). Type-specific attributes are real, validated columns. Note and Source are fixed engine tables.
- **Generic Node and Edge tables serve search and type-agnostic traversal.** They hold one row per node or edge of any kind with the common columns only, the original type in `type`, and `props` (JSON). For core entities, notes and sources they are a projection, written in the same transaction as the typed row so the two cannot disagree (D8). **Working items have no typed table and live only in the generic tables.**
- **One vector index on `Node.embedding` and one on `Chunk.embedding`**, plus full-text indexes on Node (title, summary, aliases) and on Chunk, serve every type and domain. Embeddings live only in the generic tables.

The engine itself contains no company type: every table is generated from `model/`.

| Table | One row is | Columns |
| --- | --- | --- |
| One node table per entity type (generated) | An entity of that type | The common node columns plus one column per property declared for the type |
| Note, Source (engine, fixed) | A Markdown file; an external location | The common node columns, plus `path`, `content_hash` and front matter keys (notes) or `source_kind`, `locator`, `content_hash`, `last_synced` (sources) |
| Node (generic) | Any entity, note, source or working item | The common node columns, `type`, and `props`; holds `embedding` |
| One relationship table per catalog relation (generated), plus DESCRIBES and HAS_SOURCE | A directed relation of that type | The common edge columns plus one column per property declared for the relation |
| Edge (generic) | Any relation, including working edges | The common edge columns, `type`, and `props` |
| Chunk | One heading section of a note | `id`, `node_id` (the note node), `heading_path`, `text_ref` (file and line range), `embedding`, plus the IDs, types and domains of the entity nodes the note describes |

**The schema follows the model.** The typed schema is derived from `model/`, so it changes when the model changes. `graph/` stays the durable record in one generic format (a JSON line per node and edge, with `type` and `props`), so the export never changes shape and a rebuild from it always produces the current schema. How a model change is applied to a live database is in 04 · Schema generation and migration.

## 13. Columns

**Common node columns:** `id`, `kind` (entity, note, source), `layer` (core, working), `type`, `type_label`, `domain` (derived), `state` (baseline, target; empty for notes, sources and working nodes), `title`, `summary`, `aliases` (names and former IDs), `confidence`, `status`, `evidence`, `created_by`, `created_at`, `last_modified`, `last_seen`, `use_count`, `priority`. The generic table adds `embedding` and `props`.

- `status` is draft, active, deprecated or archived.
- `type_label` is the human-readable form of the type (→ Entity types). Derived, shown by the Studio and agents, not exported.
- `domain` is derived (→ Domains, rule 4), recomputed on load and when a type, link or file moves, and not exported. It is empty for working and source nodes and for notes that sit in no domain root and describe nothing.
- Type-specific attributes are columns of the type's own table; the generic Node row and the export carry the same values as `props` (JSON). Note nodes carry `path`, `content_hash` and the front matter keys; unknown front matter keys are kept in `props`.
- `evidence` lists the references that justify the node: vault file path (relative to the vault root), source locator (for example a Confluence page link an agent found, or a Jira key) or session ID, each counted once. Git is how the vault is tracked, never an evidence kind: evidence always names the file in the vault (D32).
- `last_modified` changes with content. It, not an `updated_at` or a front matter `confidence`, drives staleness (D10). `last_seen` and `use_count` change when a node is retrieved or mentioned. `priority` is derived (→ Priority).
- `embedding` comes from title and summary for entity and note nodes; source nodes have none.

**Common edge columns:** `id`, `from`, `to`, `type`, `layer`, `state` (baseline, target), `confidence`, `status` (proposed, confirmed, rejected), `valid_from`, `valid_to`, `recorded_at`, `evidence`, `created_by`. The generic table adds `props`.

- `valid_from` and `valid_to` say when the relation held in the real world; an edge is current when `valid_to` is empty. `recorded_at` says when the graph learned it; when `valid_from` is unknown it equals `recorded_at`. Both are engine-managed: superseding an edge and realizing a target element set them, and `as_of` queries read them.
- `props` carries the role (primary, supporting) on DESCRIBES edges and the direction (pulled, linked, both) on HAS_SOURCE edges.
- Whether an edge stays within a domain or crosses domains is derived from its endpoints and filterable in queries; it is not stored.

## 14. IDs

Core IDs carry the type's prefix, for example `XYZ-a1b2c3d4-e5f6` (prefix, 8 hex, 4 hex). Working IDs start with MEM-, notes with NOTE-, sources with SRC-, edges with EDG-. IDs never change; a renamed or moved note keeps its NOTE- ID (rename detection and the move tools), so a folder move leaves every reference intact. Legacy IDs go into `aliases`.

## 15. Links and ownership

| Link | Edge | Meaning |
| --- | --- | --- |
| Note to entity | DESCRIBES | `role` primary (defines the entity) or supporting. The primary link sets the note's domain |
| Entity to source | HAS_SOURCE | Direction pulled, linked or both |
| Entity to connector item (for example a Jira issue) | A relation named in the connector mapping | The item is a node of the type named in the mapping |
| Child to parent inside a domain | The domain's hierarchy relation | The domain's own drill-down; folder nesting mirrors it |
| Entity to entity across domains | A catalog relation between types of different domains | The only way domains connect (→ Cross-domain references) |

**Ownership and responsibility.** Nodes have no owner, steward or reviewer field. Who owns or is responsible for something is a relation to an organization node (for example OWNED_BY, vocabulary term assignment), so "who owns this process" is a graph query and follows the organization model when it changes. The user is the single maintainer of the model; `created_by` records the writer for traceability only.

## 16. Front matter

A note's front matter describes the note and declares links. It is an input to the graph, not a copy. Typed edges between entities are **not** written in front matter; they are written to the graph through caid (Studio, `set_edges`, classifier) and exported to `graph/` (D3).

| Field | Required | Meaning |
| --- | --- | --- |
| title, note_kind, status, summary | yes | Name, kind (defined by the workspace, for example `meeting`; `hub` is reserved for folder hubs), draft/active/deprecated/archived, one-line description |
| entity_id | for primary notes | The entity node this note defines; its prefix must match the node's type |
| related_entity_ids | optional | Weak links, including links to entities of other domains; become supporting DESCRIBES edges, or proposed edges when the target type is unclear |
| source_refs, jira_key, confluence | optional | References to external sources (URL, page ID, issue key). Each becomes a source node and a HAS_SOURCE link |
| tags, template/* | optional | Taxonomy and template classification |

There is no `domain` field: a note's domain follows from its primary entity or its folder, so it cannot disagree with the graph.

**Rules between front matter and graph** (D18)

- When a note changes, the links it declares (`entity_id`, `related_entity_ids`, `source_refs`, `jira_key`, `confluence`) are written to the graph as confirmed links. **Front matter is authoritative for the links it declares**: removing a declared link retires the corresponding confirmed edge (superseded).
- Everything else about a node (type, status, typed edges, layer, props) is edited in the graph. Where a node has a primary note, the node's title and summary follow that note.
- Links created in the graph by the classifier or the user are written back to the note as `entity_id`.
- A rejected proposal stays as a `rejected` edge. Automated classification never revives it; a person re-adding the link in front matter confirms it explicitly.
- Legacy keys `confidence`, `graph_table` and `classification_method` are read once during the first ingest, written to the graph, and removed from the front matter by the ingest apply step. Other unknown keys are warnings only.

## 17. Confidence

Scores run from 0 to 1. Defaults, tunable in the Settings panel:

- 0.7 and above (`confidence.trusted`) is trusted; agents use core items at this level by default.
- 0.4 (`confidence.floor`) up to 0.7 is created as proposed (edges) or flagged (nodes, classifications) and queued for validation.
- Below 0.4 is not created.
- An item is **ambiguous** when its two best candidates score within 0.1 (`confidence.ambiguity_margin`). Ambiguous items are not created; they go to the review queue. This applies to the choice of domain as well as of type.

The confidence filter applies to core items. How it shows in search is in 01 · Understand.

## 18. Validation tiers and enforcement

Validation never blocks a vault that is still being migrated. There are two tiers.

- **Tier 0**, no usable front matter: the note node is indexed as plain text, linked to no entity, and listed in the review queue as unclassified. Never an error. If the file sits under a domain root, that root is used as a classification hint.
- **Tier 1**, entity notes (with `entity_id`): errors (missing required field, duplicate ID, prefix not matching the type, dangling `entity_id`) are reported and, in enforced folders, block creating or changing the link. Warnings (unknown keys, status anomalies, stale `last_modified`) are indexed and reported. Hub notes (`note_kind: hub`) need no entity link.

**Enforcement is per folder** (D19). A new workspace enforces nothing: errors only warn, including in the commit gate. A folder is switched to enforced when it reaches `ingest.coverage_target` (graduation, → 01 · Ingest); the commit gate then blocks Tier 1 errors and unlinked new notes in that folder.

## 19. Lifecycle and state models

### 19.1 Node status

Status is one of `draft`, `active`, `deprecated` or `archived`; retiring sets it to `deprecated` or `archived` (section 19.4). Status is a column, edited in the graph (except where a primary note supplies title and summary).

### 19.2 Edge status and validity

An edge is `proposed`, `confirmed` or `rejected`. A fact that stops being true is **superseded**: its edge gets a `valid_to` and the newer edge is added. Superseded edges stay. Rejected edges stay and block automated revival (→ Front matter).

### 19.3 Reconciliation outcomes

When a new edge or node is compared with the graph, exactly one outcome follows (pipeline step → 04 · Ingestion pipeline):

- *Add:* nothing matching exists.
- *Update:* the same edge exists; evidence and confidence are updated.
- *Supersede:* the relation has cardinality `one` and a different current edge exists in the same state. At confidence 0.7 or above the old edge gets a `valid_to` equal to the new edge's `valid_from` and the new edge is added; below 0.7 the new edge is stored as proposed and the old one stays current until the user decides.
- *Ignore:* an identical edge exists with equal or higher confidence.

### 19.4 Retire versus delete

Retiring is the normal way to remove a core node (D2): its status becomes `deprecated` or `archived` and its edges get a `valid_to`. A hard delete (remove the node, its edges and its note links) exists only as an explicit action at autonomy level `propose` (→ 01 · Autonomy levels). Viewpoint diagram positions for a missing node are ignored and reported by the Viewpoint validity check.

### 19.5 Realization

A target element becomes baseline only when the user confirms a realization candidate (→ Baseline and target). The engine stamps `valid_from` at that moment and supersedes any baseline edge it replaces.

### 19.6 Promotion: what it does to the data

When a working item is promoted (rules and settings → 01 · Remember):

- **Create:** a new core node with the classified type (which fixes its domain) and typed ID, written to that type's table and mirrored in the generic Node table. The working ID goes into the new node's `aliases`; the working node is archived with `props.promoted_to`.
- **Merge:** the working node becomes an alias of an existing core node; its evidence is appended, it is archived, and `props.merged_into` records the target.
- **Working edges follow the item.** If both endpoints are now core, the classifier maps the free-text relation to a catalog relation allowed between the endpoint types (within a domain or across domains) and creates a core edge at its confidence (proposed below 0.7); the working edge is closed with a `valid_to` and `props.promoted_to`. If the other endpoint is still working, the edge stays working and is re-pointed.

## 20. Priority (derived ranking value)

`priority` is stored per node and recomputed after every ingest run and once a day. It rises with use and falls with age:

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

The core floor keeps stable architecture from decaying; the working floor lets unused items fade to a low but non-zero priority. Final rank is `fused_score × layer_weight × priority` (retrieval steps → 04 · Search and retrieval). Search returns current edges; `as_of` returns the edges valid on a date.

## 21. Export format (`graph/`)

The Git-tracked export is the durable record; the database is the live copy.

| File | Holds |
| --- | --- |
| `nodes.jsonl` | One node per line (entity, note, source, working), sorted by ID, with `type` and `props` |
| `edges.jsonl` | One edge per line, sorted by ID |
| `decisions.jsonl` | Review decisions: confirmed, rejected, merged and reassigned items, rejected promotion candidates (with the evidence count at rejection) and ignore marks (D17) |
| `version.json` | Export format version |

The export excludes embeddings, chunks, derived columns such as `domain` and `type_label`, and usage counters. `last_modified` is exported; `last_seen` and `use_count` are not. Write-through timing, reload and conflict handling are in 04 · Persistence and reload; recovery is in 06.

## 22. Workspace folder layout

One workspace is one folder tree and one Git repository (→ 04 · Architectural principles).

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

The **vault** is the root folder of the company's text and Markdown files; it can also be opened as an Obsidian vault and may contain other file types. The vault connector (→ 05) points at that root. By default the vault is the `vault/` folder inside the workspace repository. What lives in `.state/` and how it is backed up → 06 · Storage locations.

**Folder rules.** These make "hierarchy inside a domain, references across domains" concrete.

1. A folder tree is owned by exactly one domain, declared as its `root`. Below its root, the tree follows the domain's own logic: strategy drills down along strategy levels, the organization folder follows teams, the portfolio follows the product breakdown, processes follow frameworks and their steps. A level is created only when there is content for it.
2. The folder tree is a filing convenience that mirrors the domain's hierarchy relation. The relation in the graph is authoritative. Where they differ, nothing breaks; the Hierarchy drift check reports it.
3. Cross-domain structure is never encoded in folder names or paths.
4. Reorganizing a tree is cheap. `move_note` and `rename_note` keep IDs and update links, no edge changes. Moving more than 25 files in one action needs approval by default (→ 01 · Autonomy levels). Because no automation depends on folder shape, a domain whose structure is untidy still works for every other domain.
5. Folders outside the roots (inbox, reviews, journals) belong to no domain. Their notes link to entities in any domain through DESCRIBES edges. Folder names for the inbox and for review notes come from `workspace.yaml`, not from the engine.

**Folder hubs.** Every folder that contains notes has one hub note named `_{folder-name}.md` with `note_kind: hub`, stating the folder's scope (D16). A domain's root hub is also the domain's landing note: it states the domain's scope, its hierarchy levels and the overlay it uses. Hub notes need no entity link and are ignored by the entity-link checks. The engine generates the member list inside a hub from the graph so it cannot go stale. Templates use the same underscore prefix but live only in `model/templates/`.

## 23. Integrity constraints

Invariants the model upholds, each defined in the section named.

| Invariant | Section |
| --- | --- |
| Every type declares exactly one domain; every domain exactly one folder root; no root nested in another (model validation, 0 errors) | Domains |
| A hierarchy relation lies entirely within its domain | Domains |
| Prefixes are unique and never collide with engine prefixes | Entity types |
| IDs never change | IDs |
| Core never depends on working; baseline never depends on target | Layers, Baseline and target |
| Cardinality, expectations and checks evaluate within one state | Baseline and target |
| One edge per cross-domain fact, in the catalog's direction | Cross-domain references |
| Core edges respect the catalog's from, to and cardinality (a mismatch is a warning below confidence 0.7 and an error at 0.7 or above) | Relations |
| Generic rows equal the typed rows for core entities, notes and sources | Storage structure |
| Front matter is authoritative for the links it declares; rejected proposals are not revived | Front matter |
| Evidence names vault files, source locators or session IDs, never Git | Columns |
| Facts are superseded, not overwritten; core nodes are retired, not deleted | Lifecycle |
| The export never changes shape; embeddings, chunks and usage counters are never exported | Export format |
| Nodes have no owner field; ownership is a relation | Links and ownership |

## 24. Terminology

- **Entity node:** a typed enterprise entity (core) or a free-form item (working).
- **Note node / source node:** a Markdown file; an external location. Both belong to the engine, not the model.
- **Domain:** a named part of the model with its own types, one folder tree and at most one hierarchy relation.
- **Hierarchy relation:** the one catalog relation a domain uses for its drill-down, child to parent, declared in `domains.yaml`.
- **Cross-domain relation:** a catalog relation whose endpoints are in different domains.
- **Catalog:** `relations.yaml`, the list of allowed relations.
- **Vocabulary term:** a framework-neutral relation kind (composition, serving and so on) that a catalog relation may declare.
- **Expectation:** a rule stating what a well-formed model looks like for one type.
- **Viewpoint:** a saved, named view that answers one stakeholder question.
- **Retire:** set a node's status to deprecated or archived and supersede its edges; the normal way to remove a core node.
- **Hub note:** a folder's `_{folder-name}.md` note with `note_kind: hub`; needs no entity link.
- **Type label (`type_label`):** the human-readable name of a node's type, for people only.
- **Supersede:** close an edge with a `valid_to` and add its successor; the old edge stays.

## 25. Settings owned by this document

| Key | Default | Meaning |
| --- | --- | --- |
| `confidence.trusted` | 0.7 | Trusted threshold; also the "apply all trusted" cut-off |
| `confidence.floor` | 0.4 | Below this nothing is created |
| `confidence.ambiguity_margin` | 0.1 | Two best candidates within this are ambiguous |
| `validation.enforced_folders` | none | Folders where Tier 1 errors block |
| `ranking.*` | table in Priority | Layer weight, half-life, floor, bonuses |

## 26. Decisions owned by this document

| # | Decision |
| --- | --- |
| D1 | Viewpoint measures may use a numeric property of the type. |
| D2 | Retire is the normal removal; hard delete exists only as an explicit action at autonomy level `propose`. |
| D3 | Typed edges are written to the graph through caid; front matter carries only entity, related-entity and source links. |
| D8 | The generic Node and Edge tables are a projection for core entities, notes and sources and the native store for working items. |
| D10 | Staleness uses `last_modified`; `updated_at` and front matter `confidence` are not used. |
| D11 | A domain's hierarchy is declared only in `domains.yaml`; `hierarchy_of` is dropped from `relations.yaml`. |
| D12 | Cardinality, expectations and checks evaluate within one state; baseline by default. |
| D16 | Hub notes (`note_kind: hub`) are exempt from entity-link checks; their member lists are generated. |
| D17 | Review decisions are exported in `graph/decisions.jsonl`. |
| D18 | Front matter is authoritative for the links it declares; rejected proposals are not revived by automation. |
| D19 | Enforcement of validation is per folder; the workspace-wide adoption flag is dropped. |
| D21 | Impact direction per vocabulary term is fixed (see Relations); a catalog entry may declare `inverse: true`. |
| D22 | `kind_label` is renamed `type_label`. |
| D27 | The platform's relation vocabulary is not described in-app in terms of an external framework; the design basis is noted once (→ 04). The optional external element mapping and its query placeholder are dropped. |
| D30 | Systems and applications is a domain of its own in the reference set. |
| D32 | Evidence points to files in the vault; Git is how the vault is tracked, not an evidence kind. |
| D42 | Core IDs keep the `XYZ-a1b2c3d4-e5f6` format (prefix, 8 hex, 4 hex); short IDs in the Studio prototype are illustrative only. |
