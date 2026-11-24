---
id: FEAT-013
title: Ingestion of vault changes, with chunking
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 03, 04, 05, 06]
source: Phase 1 task "Ingestion" (07 · Phase 1 — Engine); chunk text search deferred to it by FEAT-003, FEAT-004 and FEAT-008
---

# FEAT-013 · Ingestion of vault changes, with chunking

## Problem & outcome

The vault connector (FEAT-007) lists what changed in the vault, and the store (FEAT-003) and search (FEAT-008) are ready, but nothing turns a vault file into graph content. caid search therefore finds nothing in a real workspace, and the benchmark runner (FEAT-014) has nothing to score. The Chunk table exists without text to search, because FEAT-003 left the decision on chunk text and the Chunk full-text index to this task.

Outcome: caid ingests what the vault check reports, on start and on request. Every in-scope text note becomes a note node, linked to the entities its front matter declares, and is split into one chunk per heading section that full-text search (and vector search, once an embedding provider exists) can find. Search returns those passages next to the nodes.

## Scope

**In:** the deterministic steps of 04 · Ingestion pipeline for the vault:

- Step 1, detect: the vault check (FEAT-007), its cursor saved only after a run succeeds.
- Step 3, parse: front matter, title, summary and the validation tier (03 · Validation tiers); non-text files listed as "needs text"; excluded folders skipped (by the connector).
- Step 4, link: a note with `entity_id` is linked to that entity by a primary DESCRIBES edge; `related_entity_ids` become supporting DESCRIBES edges.
- Step 5, reconcile, for these links: front matter is authoritative for the links it declares (03 · Front matter, D18).
- Step 7, embed: notes, entities and chunks, through an `embed` function when one is given.
- Chunking: one chunk per heading section (03 · Storage structure), the Chunk full-text index, and passages in search (step 2 of 04 · Search and retrieval).
- `POST /ingest/run` and `GET /ingest/run` in caid, and a catch-up run when caid starts (04 · Change detection).

**Out:**

- Step 4's classifier for notes without `entity_id`, ingest items, batches and revert, the review queue, inbox classification and per-folder enforcement: Phase 2. This feature reports unlinked notes and front matter errors. This feature does not decide those notes. A note already marked props.ignored is left out of unlinked.
- Step 2, normalize, and step 6 for connector keys and `source_refs`, `jira_key`, `confluence` (source nodes, HAS_SOURCE): the connector interface and source link tasks (Phase 4). Typed edges between entities are never in front matter (D3).
- Step 8, emit: the event stream does not exist yet.
- The embedding provider itself (05 · Providers): its own task. caid passes no `embed` function, so embeddings stay empty for now.
- Writing back to notes (legacy keys, `entity_id` from a graph link), hub member lists, the hooks and the Studio poll that trigger a check (the CLI and the Studio tasks).
- Retiring an entity whose primary note is deleted: retiring is a person's decision (03 · Retire versus delete).

## Behaviour

1. **Text and needs text.** Files ending in `.md`, `.markdown` or `.txt` are text notes. Other files are listed in the run's report as `needs_text` and get no node.
2. **Parse.** YAML front matter between `---` lines is read when it is a mapping; otherwise the note is tier 0 and a front matter that cannot be used is reported as a warning. The title is front matter `title`, else the first level-1 heading, else the file name. The summary is front matter `summary`.
3. **Note nodes.** Each text note is one note node (`NOTE-` ID) holding its vault path, content hash, `note_kind` and front matter, with status from front matter (default `active`), confidence 1 and the path as evidence. A modified note keeps its node and ID; a renamed note keeps its ID and takes the new path. A deleted note's node is archived, its open DESCRIBES edges get a `valid_to` and its chunks are removed. A note's domain is the domain of its primary entity, else the domain whose root holds the file, else none (03 · Domains, rule 4).
4. **Primary link.** A note whose `entity_id` starts with a model type's prefix is that entity's primary note: the entity is created when it does not exist (core, baseline, that type, confidence 1, written by `ingest`, the note path as evidence), and its title and summary follow the note when it does (03 · Front matter). A primary DESCRIBES edge links the note to it.
5. **Supporting links.** Each `related_entity_ids` entry that names an existing entity becomes a supporting DESCRIBES edge. Supporting links are resolved after every note in the run, so the order of files does not matter. An entry whose entity does not exist yet is reported; when a later run creates that entity, the notes that named it (found from their stored front matter) are linked and re-chunked in that run and listed as `relinked`, without waiting for the note to change.
6. **Reconcile.** After a note is ingested, its open DESCRIBES edges are exactly the links its front matter declares: an edge the front matter no longer declares, or declares with another role, gets a `valid_to`; a missing one is added at confidence 1. An unchanged link is left as it is. Every added link goes through the edge rules (FEAT-010, `proposeEdge`) as a person's write, in the state of the entity it describes (baseline, or target for a target entity), so the catalog checks apply; a link the rules refuse is reported as a `link.refused` warning. An entity ID that this run's rewritten notes no longer declare does not count as defined: moving an `entity_id` from one note to another in one run makes no duplicate. Rewriting a note keeps its aliases, `last_seen`, `use_count` and `priority`.
7. **Findings.** The run reports, per path, without blocking anything (a new workspace enforces nothing, 03 · Validation tiers): missing required front matter (an error for notes with `entity_id`, a warning for others), an unknown status, an `entity_id` with no model prefix, an entity ID that another note already defines, an `entity_id` that names a note or source node, and a `related_entity_ids` entry that names no entity.
8. **Unlinked notes.** A note linked to no entity is listed as `unlinked`. A hub is left out. A note with `props.ignored` set to true is left out. An ignored note is resolved (01 · Items, batches and undo). Phase 2 lists the unlinked notes as unclassified.
9. **Chunks.** A note is split at its Markdown headings (`#` to `######`, outside fenced code; a fence is three or more backticks or tildes and closes only on the same character, at least as long; a `#` closing run counts only after a space, so "C#" keeps its `#`). Each section is one chunk with its heading path (outermost first), and the text before the first heading is a chunk with an empty heading path when it holds text. A chunk's `text_ref` is the vault path and line range (`fleet/mv-eider.md#L8-L14`, lines counted in the file). It carries the IDs, types and domains of the entities the note describes. A changed note's chunks are replaced.
10. **No note bodies in the graph.** A chunk stores its section's words for the full-text index as `terms`: lowercased, split at everything that is not a letter or digit, and sorted, with the note's title (and its summary, on the first section) in front of the section's own heading path and text. Repeats are kept, so the index still weighs word frequency, but the order is gone and the section cannot be read back from the graph (00 · Boundaries). The text itself stays in the note, found through `text_ref`.
11. **Embed.** When an `embed` function is given, entities and notes are embedded from title and summary and chunks from their heading path and text, in batches of 16 chunks (04 · Embedding).
12. **Passages in search.** `POST /search` returns `chunks`: full-text matches on the Chunk index, and vector matches when the query is embedded, fused by reciprocal rank fusion (k = 60) like nodes. A passage is returned only when its note passes the request's visibility rules and filters, and ranks as `fused_score × layer_weight × priority` with its note's priority. Each passage carries its ID, note ID, note path and title, heading path, `text_ref`, entity IDs, `matched_by`, `fused_score`, `priority` and `rank`; at most `limit` are returned.
13. **caid.** `POST /ingest/run` (body empty or `{"full": true}`) runs the vault check and ingests what it lists, then answers `{"ingest": report}`; `full` re-reads every file. One run goes at a time; a request that arrives during a run waits for it and then checks again. An unreadable vault answers `409 vault-unreadable`; a bad body `400`. When caid starts it runs a catch-up ingestion behind the listening service; `GET /ingest/run` returns the last run's report or error.
14. **Cursor.** The vault check's cursor is saved only when every change in the run is written, so a failed run is repeated at the next check.

## Acceptance criteria

- AC-013.1: Given a fixture workspace, when it is ingested, then every text note has one note node with its vault path, every `entity_id` with a model prefix has an entity of that type with the note's title and summary, a primary DESCRIBES edge links each such note to it, and each note's domain is its entity's domain or else the domain whose root holds the file.
- AC-013.2: Given a note with front matter, a preamble, nested headings and a fenced block holding `#` lines, when it is parsed, then each section is one chunk with its heading path and line range, the fenced lines stay inside their section, and the title falls back to the first level-1 heading and then the file name.
- AC-013.3: Given an ingested note, when its chunks are read from the graph, then their `terms` are the section's words in sorted order (with title and summary), no chunk or node column holds the section's text in reading order, and `text_ref` points at the section's lines.
- AC-013.4: Given an ingested note, when its text changes and one `related_entity_ids` entry is removed and another added, then the note keeps its ID, its chunks are replaced, the removed link's edge gets a `valid_to`, the new link is added and the unchanged primary link is left as it was.
- AC-013.5: Given an ingested note, when it is renamed, then the same note node carries the new path; when a note is deleted, its node is archived, its DESCRIBES edges are closed, its chunks are gone and search no longer returns it.
- AC-013.6: Given a non-text file and a file in an excluded folder, when the vault is ingested, then the first is listed as needs text and neither has a node.
- AC-013.7: Given notes with a missing required key, an unknown prefix, an entity ID defined twice, and a related ID that names no entity, when they are ingested, then each is reported as the finding behaviour 7 names, no second primary link is made, and notes linked to nothing (hubs and ignored notes excepted) are listed as unlinked.
- AC-013.8: Given ingested notes in two domains, when a word of a section is searched, then the passage is returned with its `text_ref` and note path; a domain filter returns only the passages of notes in that domain, and an archived note's passages are not returned.
- AC-013.9: Given an `embed` function, when notes are ingested, then notes, entities and chunks get vectors, chunks are sent in batches of at most 16, and a search with that function finds a passage by vector.
- AC-013.10: Given a running caid, when `POST /ingest/run` is sent, then the vault is ingested and the report returned; a body with an unknown key is refused with `400 bad-param`; a caid started on a workspace with vault changes catches up without a request, and `GET /ingest/run` shows that run.
- AC-013.11: Given a vault outside the workspace folder, referenced by an absolute `connectors.vault.root`, in its own Git repository or in no repository, when it is ingested twice with a change in between, then both runs index it and the second ingests only the change (07 · A6).

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Chunk text is stored as a sorted word list (`Chunk.terms`).** 03 · Storage structure names a Chunk full-text index, and 00 · Boundaries says the graph never stores note bodies. A sorted list of a section's words serves the index without holding readable text. Alternatives: store the section text (simplest, but a note body in the graph), or keep a separate index outside the database.
- **A primary note creates its entity.** 03 · Front matter calls `entity_id` "the entity node this note defines", and a fresh graph has no entities, so without this every entity note would be a dangling-ID error until Phase 2. The entity's type comes from its ID prefix.
- **Indexing declared links is not an ingest item.** These links are written by a person in front matter (D18), so ingesting them does not go through *Apply ingest items* (01 · Autonomy levels); classifier proposals in Phase 2 will.
- **Passages do not change node ranking.** 04 keeps nodes (step 1) and passages (step 2) as separate lists, and this feature keeps it so. In a trial on the benchmark, adding a note's passage matches into its node's fused score did worse (72 of 90) than reading the two lists side by side by rank (83 of 90), so step 1 stays as 04 describes it.
- **The schema version moves to 2.** The Chunk table gains `terms` and the `chunk_text` index, so databases and backups made before this feature need a rebuild (re-ingest), which loses nothing but fixture data at this stage.

## Implementation notes

Built in `engine/ingest/` alongside this proposal, for review together (Nov 21, 2026); tests in `engine/ingest/ingest.test.ts` name their `AC-013.n`.

- `parseNote` and `termsOf` (`engine/ingest/parse.ts`) are pure; `ingestVault(store, model, workspace, options)` (`engine/ingest/ingest.ts`) runs one ingestion and returns its report.
- The store gains `GraphStore.replaceNode` (a full rewrite of a node's columns, next to FEAT-010's `updateNode` patch), `deleteChunks` and `getChunks`, `VectorStore.textChunks`, the `Chunk.terms` column and the `chunk_text` full-text index; chunk embeddings are optional.
- Search (`engine/search/`) fills `chunks`; caid serves `POST /ingest/run` and `GET /ingest/run` and catches up on start (`ingestOnStart: false` turns that off for a run). Both endpoints are operations `ingest.run` and `ingest.last` in the FEAT-016 registry (`engine/api/operations.ts`), with no MCP tool (05 names none for them), and the registry gains the error code `vault-unreadable` (409); the search operation's `chunks` now has a schema.
