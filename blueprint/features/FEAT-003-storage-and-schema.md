---
id: FEAT-003
title: Storage adapters and generated tables
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [03, 04]
source: Phase 1 tasks "Storage adapters", "Typed node and relationship tables generated from the model" and "Generic Node and Edge tables" (07 · Phase 1 — Engine)
---

# FEAT-003 · Storage adapters and generated tables

## Problem & outcome

FEAT-002 loads and checks a workspace's model, but nothing stores anything yet. Ingestion, search, the `impact` query and backups all need the database and its tables. 03 · Storage structure and 04 · Storage architecture describe the tables and the two interfaces; this feature builds them.

Outcome: from a valid loaded model, the engine creates the full database schema in `.state/db/`: one typed node table per entity type, one relationship table per catalog relation, the fixed engine tables, the generic Node and Edge tables, the Chunk table and the indexes. The engine writes a node or edge to its typed table and its generic projection in one transaction, and reads them back through the GraphStore and VectorStore interfaces.

## Scope

**In:**

- The GraphStore and VectorStore interfaces (04 · Storage architecture), and their first implementation on LadybugDB (`@ladybugdb/core`).
- Schema generation from a loaded model (03 · Storage structure, 03 · Columns):
  - one node table per entity type: the common node columns plus one column per declared property, with the column type taken from the property's JSON Schema type;
  - the fixed Note and Source tables;
  - one relationship table per catalog relation, spanning the from and to types it allows, plus DESCRIBES (Note → any entity type) and HAS_SOURCE (any entity type → Source);
  - the generic Node and Edge tables (common columns, `type`, `props`; Node adds `embedding`) and the Chunk table;
  - a vector index on `Node.embedding` and on `Chunk.embedding`, and a full-text index on Node (`title`, `summary`, `aliases`).
- Writing and reading core entity, note and source nodes and their edges, with the typed row and its generic projection in one transaction (D8). Working nodes and edges are written to the generic tables only.
- Loading the vector and full-text extensions when the database opens. The extensions download from the vendor's server on first use (07 · A9, accepted for now).
- Refusing to open a second writer on the same `.state/db/` (04 · Single writer).

**Out:**

- Applying a model change to a live database: migrations, rebuilds, regenerating projections (a later task; 04 · Schema generation and migration). This feature builds a schema for a new, empty database, and refuses to open a database whose schema was built from a different model.
- Search and ranking, named queries, the vocabulary expansion, the `impact` query.
- Ingestion, reconciliation, embedding, chunking of notes.
- Graph backups and restore.
- The Projection in sync health check (it reads what this feature writes; it is built with the health checks).

## Behaviour

1. `openStore(workspaceDir, model)` opens or creates `.state/db/` for a valid loaded model and returns a GraphStore and a VectorStore. It refuses an invalid model, a second writer, and a database built from a different model, each with a message that says why.
2. Generated table names are the type names and relation types from the model. A type or relation whose name collides with an engine table or relation (Node, Edge, Chunk, Note, Source, DESCRIBES, HAS_SOURCE) is refused when the schema is generated.
3. A property's JSON Schema type maps to a column type: `string` → string (with `format: date` or `date-time` → date or timestamp), `integer` → integer, `number` → double, `boolean` → boolean, an array of a scalar type → a list of that type. Any other schema (objects, mixed types) is stored as JSON text in the column. The generic row carries all properties in `props`.
4. Writing a core entity, note or source writes the typed row and the generic Node row in one transaction. If either write fails, neither is kept. The same holds for edges and the generic Edge row.
5. Writing a node of a type the model does not declare, or an edge whose endpoints are not allowed by its catalog entry, is refused. (The confidence-dependent warning or error of 03 · Relations belongs to reconciliation, not to storage.)
6. Reading a node by ID returns the same values from the typed table and from the generic projection.
7. The VectorStore returns the nearest nodes or chunks to a query vector, ordered by distance, optionally filtered by domain, kind and layer.
8. The adapters hide the database: no code outside the adapter imports `@ladybugdb/core` or writes Cypher.

## Acceptance criteria

- AC-003.1: Given each fixture workspace's model, when the store is opened on an empty folder, then the database has one node table per type, one relationship table per catalog relation, the Note, Source, Node, Edge and Chunk tables, DESCRIBES and HAS_SOURCE, and the vector and full-text indexes.
- AC-003.2: Given a type with properties of each JSON Schema type in behaviour 3, when the schema is generated, then each property is a column of the mapped type.
- AC-003.3: Given a core entity with properties, when it is written and then read by ID, then the typed row and the generic Node row hold the same common columns, and the generic row's `props` holds the properties.
- AC-003.4: Given a write whose generic projection fails, when the transaction ends, then neither the typed row nor the generic row exists.
- AC-003.5: Given an edge between two entities, when it is written, then it is in its relationship table and in the generic Edge table with the same common columns.
- AC-003.6: Given a node of an undeclared type, or an edge whose from or to type its catalog entry does not allow, when it is written, then the write is refused and nothing is stored.
- AC-003.7: Given a working node, when it is written, then it is in the generic Node table only.
- AC-003.8: Given nodes with embeddings in two domains, when the VectorStore is queried with a domain filter, then only nodes of that domain are returned, ordered by distance.
- AC-003.9: Given a model with a type named `Node` or a relation named `DESCRIBES`, when the store is opened, then it refuses, naming the clash.
- AC-003.10: Given a store open on a workspace, when a second store is opened on the same workspace, then the second refuses and the first keeps working.
- AC-003.11: Given a database built from one model, when it is opened with a model that has a different set of types or relations, then the store refuses and says the model changed.

## Decisions

Answered by the product owner on Nov 20, 2026, before approval (the proposed defaults):

- **Embedding size.** A setting `embedding.dimensions` (06 · Settings), default 768, fixed when the database is created.
- **Relation properties.** Catalog relations have no properties in v1; 03 · Storage structure is corrected to match. DESCRIBES and HAS_SOURCE keep their `role` and `direction`.
- **Full-text index on Chunk.** Left to the chunking task, which decides whether chunk text is stored. This feature builds the Node full-text index only.

## Implementation notes

Implemented in `engine/store/` (Nov 20, 2026); tests in `engine/store/store.test.ts` name their `AC-003.n`.

- A type's `properties` may be a JSON Schema object (`{type: object, properties: {...}}`) or a map of property name to schema; both give the same columns. A property named like a common node column is refused, as are relation and type names that share a table name.
- DESCRIBES and HAS_SOURCE are created once the model has at least one type: the database cannot create a relationship table without endpoint pairs. An empty model gets the engine node tables only.
- The single-writer guard is a lock file, `.state/db.lock`, because opening the same database twice in one process crashes it. A lock left by a process that ended is taken over; a lock file without a readable owner counts as held for 10 seconds, since its owner may still be writing it (Nov 22, 2026).
- `replaceNode` keeps a node's embedding when the input has none, so rewriting a node does not drop its vector (Nov 22, 2026).
- `GraphStore.atomic(fn)` runs several store calls as one transaction, for the graph operations of FEAT-010 to FEAT-012 (Nov 22, 2026, D49). Calls made inside join it; calls from outside wait. Named queries (`readQuery`) are refused inside it, because a write transaction cannot be made read-only.
- Every query result is closed after it is read: with LadybugDB (seen on `lbug` 0.14.3), a result still open when the database closes crashes the process at exit.
- The generic Node table has a helper column `aliases_text` (aliases joined by spaces), because the full-text index takes text columns only.
- Package: the first build used the `lbug` npm package (0.14.3), a stale name whose extension builds the vendor's server no longer serves (404). The engine now uses LadybugDB's current package, `@ladybugdb/core` 0.22.3, whose `INSTALL` downloads the vector and fts extensions from `extension.ladybugdb.com` as behaviour expects (07 · A9). `CAI_LBUG_EXTENSION_DIR` points the engine at local builds instead.
