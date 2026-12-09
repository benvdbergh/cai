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

FEAT-003 stores nodes and edges, but nothing reads the graph beyond a lookup by ID. The `impact` query, the Completeness view, domain dashboards, viewpoints and `POST /graph/query` all need graph queries that work on any workspace's model. 04 · Key mechanisms says how: a named catalog of parameterized, read-only Cypher templates, written once in terms of the relation vocabulary and expanded per workspace.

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
