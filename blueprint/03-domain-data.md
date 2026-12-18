---
id: "03"
title: Domain & Data Model
status: approved
owner: Architecture
last_reviewed: 2026-12-17
---

# 03 — Domain & Data Model

What exists in the graph, how it is related and identified, and how it changes state. The model itself belongs to the workspace: the engine imposes no domains, types, relations or folders.

## Node kinds and engine relations

The engine knows only these kinds and relations. Everything else is workspace data. A model with no domains and no types is valid; a new workspace starts that way.

| Kind | What it is | Layer |
| --- | --- | --- |
| Entity node | A typed enterprise entity (core) or a free-form item (working) | core or working |
| Note node | A vault file classified as a note | core |
| Source node | An external location, such as a web page, a dashboard or a Confluence page. A person or an agent can add one for a URL (FEAT-071) | core |

| Engine relation | Meaning |
| --- | --- |
| DESCRIBES (note → entity) | The note describes the entity, as its primary or a supporting note |
| HAS_SOURCE (entity → source) | The entity's detail lives at the source |

## Model files

The workspace declares its model in `model/`: `domains.yaml`, `types.yaml` (each type with an ID prefix, a domain, a label, an optional element kind, properties as JSON Schema, a template and a placement hint), `relations.yaml` (the relation catalog), `expectations.yaml`, domain overlays in `domains/`, saved viewpoints in `viewpoints/` and note templates in `templates/`. The file schemas are in `schema/model/`. Model changes follow propose, review, apply, with a version bump.

## Domains

A domain is a named part of the company's model with its own natural shape: the unit by which the model is browsed, sorted, checked and explained to agents.

**Domain rules**

1. Every entity type declares exactly one domain. Model load refuses a type without one.
2. Every domain owns exactly one folder root inside the vault. Roots never nest or overlap. A folder outside every root (inbox, journal, reviews) belongs to no domain.
3. A domain has at most one hierarchy relation (child to parent), declared only in `domains.yaml` (D11). Its endpoint types all lie in that domain. Hierarchies need not be clean trees. A domain without one is flat.
4. A node's domain is derived, never stored by hand: an entity takes its type's domain; a note takes the domain of its primary entity, or else of the root its file sits under, or else none. A source has no domain, and cross-domain derivation ignores a source end. Working nodes have no domain until promoted.
5. Adding, renaming or removing a domain is a model change that shows the affected nodes first.

**Reference domains** (guidance, not a model). The modeling method suggests seven starting domains, from why the company exists down to what it runs on: Strategy and governance, Customers and markets, Portfolio (what the company sells), Processes (how work happens), Organization (units, teams, roles; people link to roles), Data and information, and Systems and applications (D30). A workspace adopts, renames, merges, splits or drops them. Decisions, meetings and similar files are notes, not entities.

## Entity types

1. A type's `name` (such as `OrgUnit`) is a stable identifier for queries and validation. Its `label` is what people read ("Team", "Business unit"); a type can pick a label per node, for example by hierarchy level. Every node carries its label in `type_label`. Labels never decide validity (D22).
2. ID prefixes are unique and never collide with the engine's reserved prefixes.
3. A type may declare one **element kind** from a small, neutral vocabulary that the engine owns (D54). The element kind tells what sort of element the type is. The type name and label stay in the company's words. A type without an element kind is valid, and a check reports it.
4. The element kind sets the **element group** of the type. The engine derives the element group and does not store it. The element group is a filter and a grouping for viewpoints and checks. It never sets a domain, a folder or a layer.
5. A domain stays a business area. One domain can hold types of different element groups.

| Element group | Holds | Example element kinds |
| --- | --- | --- |
| strategy | what the company can do and the value it makes | capability, value stream |
| business | who acts, and what they use or sell | actor, business object, product |
| application | software and its data | application component, interface, data object |
| technology | the platforms that software runs on | device, system software |
| motivation | why: needs, aims and findings | stakeholder, driver, goal, requirement, assessment |
| implementation | change work and its results | work package, deliverable |
| common | behavior and structure that no one group owns | process, function, event, service, role, grouping, location |

The engine holds the full list of element kinds and the vocabulary terms that each element kind allows.

## Relations and the relation vocabulary

Every relation in `relations.yaml` names its allowed from and to types and a cardinality (`one` or `many`, counted within one state). Core edges that break the catalog are errors, whatever their confidence (FEAT-070). An end can also be `Note` or `Source`, the engine's note and source nodes (FEAT-071); both ends of such an edge are core, and the element-kind check skips those ends.

Relation names belong to the company (OWNED_BY, RUNS_ON), but each relation may declare a term from a small, framework-neutral **vocabulary** (D27). Agents pick the term first and the company name second, so catalogs stay small and consistent. A relation without a term is allowed but reported as unmapped. `inverse: true` marks a relation whose stored direction runs against the term's reading. When the element kinds of the end types do not allow the vocabulary term of a relation, the engine reports a warning, not an error.

| Term | Reads as (source to target) |
| --- | --- |
| composition, aggregation | is part of |
| assignment | is responsible for, performs |
| realization | implements something more abstract |
| serving | provides functionality to |
| access | reads or writes data |
| flow, triggering | passes information or control to |
| influence | affects a goal or element |
| specialization | is a kind of |
| association | is related (use sparingly) |

**Impact.** The `impact` query answers "what is affected if this node changes or is retired" by following the dependency-bearing terms: serving, realization, flow and triggering from source to target; access from the data object to what uses it; composition from whole to parts (D21). Ownership questions follow assignment. Impact does not pass through a note or a source.

## Cross-domain references

Domains connect only through relations in the graph.

1. Whether a relation crosses domains is derived from its endpoints, never stored or flagged.
2. Reference by node ID, never by path. Folder names, file names and note bodies carry no cross-domain meaning.
3. Link, don't copy: content lives once, in its own domain's folder tree.
4. One edge per fact, in the catalog's direction; the reverse reading is a query.
5. Cross-domain edges follow the same rules as any core edge.
6. A missing relation is a model change. Agents never invent a free-text core edge; free text stays in the working layer.

## Layers: core and working

Every entity node and edge belongs to one layer.

- **Core** is the company's architecture: typed nodes from the model, catalog relations, a domain and a state. It is stored in typed tables and mirrored in the generic tables. Core is retired, never silently deleted.
- **Working** is short-term and unproven knowledge: free-form labels and free-text relation phrases, IDs with the MEM- prefix, stored only in the generic tables, archived by the user and never expired.

**Layer rules**

1. A core edge connects two core nodes; a working edge may connect any two nodes.
2. Core never depends on working: archiving every working item changes no core node or edge.
3. A working item enters core only by promotion.

## Baseline and target

Every core node and edge has a `state`: `baseline` (what exists today, the default) or `target` (planned or desired). Dates and milestones live in notes, not the graph.

- Baseline never depends on target: removing every target element leaves the baseline unchanged.
- Default search, views, checks and agents see baseline only.
- Cardinality, expectations and checks evaluate within one state (D12).
- **Realization is proposed, not automatic.** When evidence shows a target element now exists, a realization candidate is queued. On confirmation its state flips to baseline and the engine stamps `valid_from`.
- **The gap is a query:** a target element with no baseline counterpart is still to be built; a baseline element that no target carries forward is a retirement candidate. Target-state edges carry the baseline forward (D51): every live target node is still to be built, a baseline node that a current target edge touches is unchanged, and any other baseline node in a domain that holds target elements is a retirement candidate.

## Expectations

An expectation says what a well-formed model looks like for one type: nodes of type X should reach at least N nodes of type Y along a path of up to three relations, possibly across domains. Every current, accepted edge counts, rated or unrated. An expectation can set its own `min_confidence`; then only edges at or above it count (`min` stays a count). Expectation paths do not pass through notes or sources. An expectation's score is the share of nodes that satisfy it. Expectations drive the Completeness view and the Expectations check.

## Viewpoint definition

A viewpoint is a YAML file in `model/viewpoints/` that answers one stakeholder question. It declares an optional `question`, a scope (domains, types, relations, depth, state, layer, filters, and a `min_confidence` for all relations or per relation), a layout (tree, list, graph, diagram, matrix, heatmap) and optionally a grouping and a measure from a small fixed set (D1). It stores no nodes; a diagram stores only the positions the user moved. The engine validates a viewpoint on save. Domain dashboards are generated, not viewpoint files.

## Storage structure

One database holds the graph, a vector index and a full-text index. It keeps two kinds of tables on purpose:

- **Typed tables** are the primary store of core entities and edges. One node table per entity type and one relationship table per catalog relation are generated from the model, so type-specific attributes are real, validated columns. Note and Source are fixed engine tables.
- **Generic Node and Edge tables** serve search and type-agnostic traversal. For core entities, notes and sources they are a projection written in the same transaction as the typed row, so the two cannot disagree (D8). Working items live only here. Embeddings and the search indexes live here and on the Chunk table (one row per heading section of a note).

The engine contains no company type: every typed table is generated from `model/`. The schema code is in `engine/store/`.

## Columns

Every node shares the common columns (identity, kind, layer, type and label, derived domain, state, title, summary, aliases, confidence, status, evidence, writer, timestamps and ranking values); every edge shares its own (endpoints, type, layer, state, confidence, validity, evidence, writer). The exact lists are in `engine/store/`. The meaning that matters:

- `status` is draft, active, deprecated or archived; `proposed` for a proposal, `rejected` for a rejected one, and `superseded` for the version an accepted change replaced (D53).
- `evidence` names vault file paths, source locators, NOTE- and SRC- node IDs or session IDs, never Git (D32).
- `last_modified` changes with content and drives staleness (D10); `last_seen` and `use_count` change with use; `priority` is derived.
- An edge is current while `valid_to` is empty. `valid_from`/`valid_to` say when a fact held in the world; `recorded_at` says when the graph learned it. Both are engine-managed.
- An edge's status is `proposed` while it waits for a person, `rejected` once a person rejects it, `superseded` for the version an accepted change replaced, otherwise empty. Default reads leave out proposed, rejected and superseded nodes and edges. Confidence says how strong and established the relation is, not whether a person has seen it. An edge with no confidence is unrated. When an accepted change or a successor closes an edge, the new edge stores `replaces` with the old edge's ID and the old edge keeps `superseded_by` with the new edge's ID.
- A proposal that changes a current item names it (`proposes`). Proposals are left out of every read unless it asks for them.

## IDs

Core IDs carry the type's prefix, such as `XYZ-a1b2c3d4-e5f6` (D42). Working IDs start with MEM-, notes NOTE-, sources SRC-, edges EDG-. IDs never change: a renamed or moved note keeps its ID. Legacy IDs go into `aliases`.

## Links and ownership

A note links to the entity it describes (DESCRIBES); an entity links to its sources (HAS_SOURCE) and to connector items through the relation named in the connector mapping; children link to parents through the domain's hierarchy relation; domains connect only through catalog relations. A note or a source can also have typed catalog relations, each with its own confidence and evidence, where the catalog lists `Note` or `Source` (FEAT-071).

Nodes have no owner, steward or reviewer field. Ownership is a relation to an organization node, so "who owns this" is a graph query that follows the org model.

## Front matter

Front matter describes the note and declares its links. It is an input to the graph, not a copy. Required: `title`, `note_kind` (`hub` is reserved for folder hubs), `status`, `summary`. A primary note adds `entity_id`; optional links are `related_entity_ids` and source references (`source_refs`, `jira_key`, `confluence`). There is no `domain` field and no typed edges in front matter (D3); those live in the graph. A note's typed catalog relations live only in the graph and are not written back. The tag `cai/vault-only` in `tags` marks a note as ignored by decision: it is indexed for search but never planned, classified or listed as unlinked.

**Rules between front matter and graph** (D18)

- Front matter is authoritative for the links it declares: removing a declared link supersedes its edge.
- Front matter governs the links in effect. A proposal on a note link is not a declared link, and ingest leaves it open. When the front matter declares a link that waits as a proposal, ingest applies that proposal.
- A note link proposal from an agent's ingest run waits for a person (FEAT-075). A later ingest, caid's catch-up too, does not apply it, and does not revive it when a person rejected it. A link change in the front matter that an agent's run proposed waits the same way.
- An agent changes a declared link through the graph as a write or a proposal, never by editing the key; the front matter follows when the change applies (D62).
- Everything else about a node is edited in the graph; a primary note supplies the node's title and summary.
- Links made, moved or closed in the graph are written back to the note: `entity_id` for a primary link, a `related_entity_ids` entry for any other. A closed link's entity ID is removed unless another current link to that entity remains.
- A rejected proposal stays rejected (D53), like an edge rejected before proposals existed: automation never proposes it again, but a person re-adding the link revives it.
- Legacy keys are read once on first ingest and then removed.

## Confidence

Confidence runs from 0 to 1 and means one thing (D53, D60): for a core edge it is the **strength** of the relation, and for an entity its **relevance**, from a passing mention in a note (about 0.1) to an organization-wide practice modeled to EA conventions (near 1). Notes and sources have no confidence. An entity or core edge with no value is **unrated**: nobody rated it yet. Front matter links and new entities start unrated unless a person or an agent sets a value. Evidence can raise or lower a value through a proposal, and a person can clear it back to unrated. No rubric defines the values.

Confidence is not a gate. Nothing is refused or turned into a proposal for being weak: pipelines always propose, and the autonomy level alone decides whether an agent's own core write applies. Thresholds belong to readers. Impact, the search flag, the explorer, the health check and expectations each take a minimum (`minimum_confidence.*` in `workspace.yaml`, overridable per request or expectation). Impact, a search confidence filter, expectations and viewpoints leave unrated edges out when their minimum is above 0, and take every edge at 0. Search does not flag an unrated node. The health check reports core edges below its minimum and unrated core edges. The explorer colours an edge below its minimum as low and an unrated edge as not rated; at 0 it colours nothing as low. A classifier score (domain, type, entity) is not confidence: the classifier's own settings (`classifier.min_type_score`, `classifier.sure_score`, `classifier.ambiguity_margin`, `classifier.auto_apply_score`) decide whether to propose a type and whether an item is ambiguous, and the score shows on the proposal, never as a node's confidence.

## Validation tiers

Validation never blocks a vault that is still being migrated.

- **Tier 0:** no usable front matter. The note is indexed as plain text and queued as unclassified. Never an error.
- **Tier 1:** entity notes. Errors (missing required field, duplicate ID, wrong prefix, dangling `entity_id`) are reported; warnings never block.

Enforcement is per folder (D19). A folder becomes enforced when it reaches its coverage target; from then on the commit gate blocks Tier 1 errors and new unlinked notes there.

## Lifecycle

- **Supersede, don't overwrite.** A fact that stops being true gets a `valid_to`, and its successor is added. Superseded edges stay. The successor names the edge it replaced (`replaces`), and the old edge keeps its earlier versions. A fact that stops holding with no successor is retired: a person accepts a retire proposal, and the edge gets a `valid_to`.
- **Reconciliation.** A new edge compared with the graph is added, updates the matching edge (as a proposed change when it is a proposal), supersedes a conflicting edge of a `one` relation in the same state (a proposal waits in review), or is ignored as a duplicate.
- **Retire versus delete.** Retiring (status deprecated or archived, edges superseded) is the normal removal (D2). Hard delete is an explicit action that agents can only propose.
- **Promotion** creates a typed core node (the working ID goes into its aliases and the working node is archived) or merges the working node into an existing core node. Working edges follow: when both ends are core, the classifier maps the phrase to a catalog relation; otherwise the edge stays working.

## Priority

`priority` is a derived ranking value per node. It is recomputed for every node daily, for the nodes an ingest run wrote after that run, and for the nodes a search returned when their use is written (caid buffers uses and writes them every few seconds). It decays with age (a longer half-life for core than working) and rises with use, and core has a high floor so stable architecture never fades. The formula and its parameters are workspace settings with defaults in `engine/search/rank.ts`.

## Workspace folder layout

One workspace is one folder tree and one Git repository:

```text
workspaces/<name>/
  workspace.yaml    settings and connectors
  model/            the company's model (domains, types, relations, expectations,
                    overlays, viewpoints, templates)
  vault/            the user's notes: one folder tree per domain root, an inbox,
                    and neutral folders that belong to no domain
  automations/      workspace workflows
  checks/           workspace health checks
  .state/           git-ignored: live database, caches, sessions, logs
  backups/          git-ignored: graph backups
```

The vault can also be opened as an Obsidian vault.

**Folder rules**

1. Below its root, a domain's tree follows the domain's own logic and mirrors its hierarchy relation. A level exists only when there is content for it.
2. The folder tree is a filing convenience. The relation in the graph is authoritative; where they differ nothing breaks, and a check reports the drift.
3. Cross-domain structure is never encoded in folder names or paths.
4. Reorganizing is cheap: moves and renames keep IDs and update links. Large moves need approval.
5. Every folder with notes has a hub note, `_{folder-name}.md` with `note_kind: hub`, stating its scope. Hubs need no entity link; their member lists are generated (D16).

## Terminology

- **Entity node:** a typed enterprise entity (core) or a free-form item (working).
- **Note node / source node:** a classified vault file; an external location.
- **Domain:** a named part of the model with its own types, one folder tree and at most one hierarchy relation.
- **Hierarchy relation:** the catalog relation a domain uses for its drill-down, child to parent.
- **Cross-domain relation:** a catalog relation whose endpoints are in different domains.
- **Catalog:** `relations.yaml`, the list of allowed relations.
- **Vocabulary term:** a framework-neutral relation kind (composition, serving and so on).
- **Expectation:** a rule saying what a well-formed model looks like for one type.
- **Viewpoint:** a saved view that answers one stakeholder question.
- **Change graph:** the drawing of a change to the graph as before and after, with what is added, changed and retired or removed marked apart from what stays.
- **Neighborhood snippet:** a drawing that starts from one node or one change and shows its direct context, outside the Graph explorer.
- **Resolved:** a note that is linked to an entity, queued for review, or ignored by decision.
- **Retire a node:** set a node to deprecated or archived and supersede its edges.
- **Retire an edge:** close an edge with `valid_to` and add no successor. The edge stays.
- **Note link:** a DESCRIBES edge from a note to an entity, primary (`entity_id`) or supporting (`related_entity_ids`).
- **Change set:** a list of proposals that an agent files in one call: new nodes, changes and new edges. It is reviewed as one batch.
- **Supersede:** close an edge with `valid_to` and add its successor, which names the old edge in `replaces`.
- **Strength:** the confidence of a core edge.
- **Relevance:** the confidence of an entity.
- **Unrated:** an entity or core edge with no confidence yet.
- **Source kind:** what an external location is, such as web, dashboard or confluence.
- **Locator:** where a source is, such as a URL; two sources with the same locator after trimming are the same source.
- **Hub note:** a folder's `_{folder-name}.md` note; needs no entity link.
- **Type label:** the human-readable name of a node's type, for people only.
- **Element kind:** a neutral term that tells what sort of element a type is, such as actor, process or work package.
- **Element group:** the group that an element kind belongs to, such as business or motivation. It is derived, never stored.

**Domain and layer.** In CAI, a domain is a business area of the model, and a layer is core or working. The modeling standard that the method follows (see 04) now uses "domain" for its former layers. CAI keeps its own meaning for both words. For the grouping of the standard, use "element group".

| Use | Avoid |
| --- | --- |
| type label (`type_label`) | kind label |
| retire | delete (for the normal removal) |
| element kind | kind (that is the node kind), element type |
| element group | layer, domain (for the derived group) |
