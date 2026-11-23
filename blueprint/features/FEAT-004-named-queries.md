---
id: FEAT-004
title: Named query catalog with vocabulary expansion
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [03, 04, 05]
source: Phase 1 task "Chunk table and vocabulary-aware Cypher templates" (07 · Phase 1 — Engine)
---

# FEAT-004 · Named query catalog with vocabulary expansion

## Problem & outcome

FEAT-003 stores nodes and edges, but nothing reads the graph beyond a lookup by ID. The `impact` query, the Completeness view, domain dashboards, viewpoints and `POST /graph/query` all need graph queries that work on any workspace's model. 04 · Query layer says how: a named catalog of parameterized, read-only Cypher templates, written once in terms of the relation vocabulary and expanded per workspace.

Outcome: the engine has a query catalog. A template names relations by vocabulary term (`{term:serving}`), not by the workspace's relation names; the engine expands it against the loaded model into Cypher for that workspace's tables, caches the expansion, and runs it read-only through the store. A first set of templates proves the mechanism.

The Chunk table itself was built by FEAT-003 (table, vector index, `writeChunk`, `nearestChunks`). What the chunk rows hold and the Chunk full-text index are decided with chunking, under Ingestion, as FEAT-003 already recorded.

## Scope

**In:**

- The template format: a name, a description, declared parameters, and one Cypher text with placeholders.
- Placeholders, expanded from the loaded model:
  - `{term:<term>}` in a directed relationship pattern: the relationship tables whose catalog entry declares that term, with the arrow reversed for entries with `inverse: true`. Several terms join with `|` (`{term:serving|realization}`).
  - `{hierarchy:<domain>}`: the domain's hierarchy relation.
  - `{types:<domain>}` in a node pattern: the typed node tables of the domain's types.
  - Each takes a literal (`{term:serving}`) or a structural parameter (`{term:$term}`), whose value is checked against the vocabulary or the model.
- Running a named query read-only, with its value parameters passed as query parameters, never pasted into the text.
- Caching the expansion per catalog, model fingerprint and structural parameter values.
- Seed templates: `neighborhood` (generic tables, no expansion), `related` (one hop over a vocabulary term) and `domain-tree` (a domain's hierarchy).

**Out:**

- `impact`, `completeness`, `gap` and the viewpoint queries: built with their own tasks (the vocabulary and `impact` task; health checks; Phase 3 views). They are added as templates in this catalog.
- `POST /graph/query` and the MCP tools (caid service, MCP server tasks).
- Chunk text, chunk full-text search and chunking of notes (Ingestion).
- Filters on state and validity time (`as_of`); the baseline or target task adds them.

## Behaviour

1. A catalog is prepared for one loaded model: `prepareQueries(model, templates?)`. It checks every template once and refuses a template that has an unknown placeholder, an undeclared parameter, a literal term that is not a standard vocabulary term, or a write clause (CREATE, MERGE, SET, DELETE, REMOVE, DROP, ALTER, COPY, INSTALL, LOAD). The seed templates are used when none are given.
2. **Term expansion.** In `(a)-[r:{term:t}]->(b)` the pattern reads in the term's direction: `a` is the source of the term's reading (03 · Relations and vocabulary). Entries without `inverse` keep the arrow; entries with `inverse: true` are matched with the arrow reversed, so `a` and `b` keep their meaning. When a term has both kinds of entries, the query runs as one branch per arrow direction and the rows are merged. Relation names are sorted, so the expansion is deterministic.
3. A placeholder that expands to nothing (a term no relation declares, a domain with no types) means the query cannot match; it returns no rows rather than an error. `{hierarchy:d}` for a domain without a hierarchy relation is refused with a message naming the domain.
4. Parameters are declared with a kind: `string`, `number`, `boolean` or `string[]` for values, `term` or `domain` for structural ones, and may have a default. A missing required parameter, a value of the wrong kind, an unknown term, an unknown domain or an undeclared parameter is refused before anything runs.
5. A named query runs inside a read-only transaction, so even a template that slips past behaviour 1 cannot write.
6. Rows come back as plain values: integers as numbers, timestamps as ISO 8601 strings. A template may declare the columns its rows are sorted by; rows merged from several branches are sorted by them.
7. The expansion of a template for given structural values is computed once per prepared catalog and reused. A different model is a different catalog.
8. The query catalog is the only place outside `engine/store/` that holds Cypher (04 · Query layer); it reaches the database only through the store's read-only query method.

## Acceptance criteria

- AC-004.1: Given a model where one relation declares `serving` without `inverse` and another declares it with `inverse: true`, when a template with `(a)-[r:{term:serving}]->(b)` is expanded, then it matches the first relation with the stored arrow and the second with the arrow reversed.
- AC-004.2: Given that model with entities and edges stored, when `related` runs for a node with term `serving`, then it returns the nodes the node serves in the term's reading, through both relations, and not the nodes that serve it.
- AC-004.3: Given two workspaces that name their `serving` relations differently, when the same template runs on each, then each returns its own serving neighbours with no change to the template.
- AC-004.4: Given a term no relation in the model declares, when a query over that term runs, then it returns no rows and no error.
- AC-004.5: Given a domain with a hierarchy relation and stored entities, when `domain-tree` runs for that domain, then each entity of the domain is returned with its parent's ID, once per parent, or once with no parent for a top-level entity.
- AC-004.6: Given a domain without a hierarchy relation, when `domain-tree` runs for it, then it is refused with a message naming the domain.
- AC-004.7: Given a template with a write clause, an unknown placeholder or an undeclared parameter, when the catalog is prepared, then it is refused, naming the template and the problem.
- AC-004.8: Given a named query, when it is run with a missing required parameter, an unknown term, an unknown domain or a value of the wrong kind, then it is refused before it reaches the database.
- AC-004.9: Given a value parameter holding Cypher text, when the query runs, then the text is matched as a value and the graph is unchanged.
- AC-004.10: Given a statement that writes, when it is run through the store's read-only query method, then it is refused and nothing is stored.
- AC-004.11: Given a prepared catalog, when the same template is expanded twice with the same structural values, then the second expansion is the cached one; and two catalogs prepared from the same model give identical Cypher.
- AC-004.12: Given a stored node with core and working neighbours, when `neighborhood` runs, then it returns the core neighbours with the edge type and direction, and the working ones only when `include_working` is true.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Templates live in code.** The seed templates are TypeScript objects in `engine/query/`, versioned with the engine, rather than `.cypher` files. Workspaces cannot add templates; viewpoints select from the catalog (01 · Viewpoints).
- **Mixed directions run as branches.** A term whose relations run in both stored directions is run as separate branches whose rows the engine merges, because the database cannot follow a relationship pattern in a direction chosen per relation table. Templates are limited to 64 branches.

## Implementation notes

Built in `engine/query/` alongside this proposal, for review together (Nov 21, 2026); tests in `engine/query/query.test.ts` name their `AC-004.n`.

- `GraphStore.readQuery(cypher, params)` (in `engine/store/`) runs one statement inside `BEGIN TRANSACTION READ ONLY`; a write is refused with the error code `read-only`.
- Placeholders are recognized only in a label position, right after a colon (`[r:{term:serving}]`, `(n:{types:$domain})`), so a Cypher map such as `{id: $id}` is never mistaken for one.
- `{types:d}` expands to the domain's node tables joined with `:`, which LadybugDB matches as any of them.
- An empty expansion (behaviour 3) applies to the whole query, including a template that has its own `UNION ALL`.

