---
id: FEAT-013
title: Ingestion of vault changes, with chunking
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-17
docs: [01, 03, 04, 05, 06]
source: Phase 1 task "Ingestion" (07); chunk text search deferred to it by FEAT-003, FEAT-004 and FEAT-008
---

# FEAT-013 · Ingestion of vault changes, with chunking

## Problem & outcome

The vault connector (FEAT-007) lists what changed in the vault, and the store (FEAT-003) and search (FEAT-008) are ready, but nothing turns a vault file into graph content. caid search therefore finds nothing in a real workspace, and the benchmark runner (FEAT-014) has nothing to score. The Chunk table exists without text to search, because FEAT-003 left the decision on chunk text and the Chunk full-text index to this task.

Outcome: caid ingests what the vault check reports, on start and on request. Every in-scope text note becomes a note node, linked to the entities its front matter declares, and is split into one chunk per heading section that full-text search (and vector search, once an embedding provider exists) can find. Search returns those passages next to the nodes.

## Scope

**In:** the deterministic steps of 04 for the vault:

- Step 1, detect: the vault check (FEAT-007), its cursor saved only after a run succeeds.
- Step 3, parse: front matter, title, summary and the validation tier (03); non-text files listed as "needs text"; excluded folders skipped (by the connector).
- Step 4, link: a note with `entity_id` is linked to that entity by a primary DESCRIBES edge; `related_entity_ids` become supporting DESCRIBES edges.
- Step 5, reconcile, for these links: front matter is authoritative for the links it declares (03, D18).
- Step 7, embed: notes, entities and chunks, through an `embed` function when one is given.
- Chunking: one chunk per heading section (03), the Chunk full-text index, and passages in search (search in 04).
- `POST /ingest/run` and `GET /ingest/run` in caid, and a catch-up run when caid starts (04).
- Write-back of a note link made in the graph (03, D18): a note link that a review confirm or `set_edges` makes current is declared in the note's front matter, and one that they close is removed, so the next ingest keeps the graph's links.

**Out:**

- Step 4's classifier for notes without `entity_id`, ingest items, batches and revert, the review queue, inbox classification and per-folder enforcement: Phase 2. This feature reports unlinked notes and front matter errors. This feature does not decide those notes. A note already marked props.ignored is left out of unlinked.
- Step 2, normalize, and step 6 for connector keys and `source_refs`, `jira_key`, `confluence` (source nodes, HAS_SOURCE): the connector interface and source link tasks (Phase 4). Typed edges between entities are never in front matter (D3).
- Step 8, emit: the event stream does not exist yet.
- The embedding provider itself (05): its own task. caid passes no `embed` function, so embeddings stay empty for now.
- Writing back legacy keys, hub member lists, the hooks and the Studio poll that trigger a check (the CLI and the Studio tasks).
- Retiring an entity whose primary note is deleted: retiring is a person's decision (03).
- Retiring an entity does not remove it from the front matter of the notes that declare it (07 tracks this as a gap).

## Acceptance criteria

- AC-013.1: Given a fixture workspace, when it is ingested, then every text note has one note node with its vault path, every `entity_id` with a model prefix has an entity of that type with the note's title and summary, a primary DESCRIBES edge links each such note to it, and each note's domain is its entity's domain or else the domain whose root holds the file.
- AC-013.2: Given a note with front matter, a preamble, nested headings and a fenced block holding `#` lines, when it is parsed, then each section is one chunk with its heading path and line range, the fenced lines stay inside their section, and the title falls back to the first level-1 heading and then the file name.
- AC-013.3: Given an ingested note, when its chunks are read from the graph, then their `terms` are the section's words in sorted order (with title and summary), no chunk or node column holds the section's text in reading order, and `text_ref` points at the section's lines.
- AC-013.4: Given an ingested note, when its text changes and one `related_entity_ids` entry is removed and another added, then the note keeps its ID, its chunks are replaced, the removed link's edge gets a `valid_to`, the new link is added and the unchanged primary link is left as it was.
- AC-013.5: Given an ingested note, when it is renamed, then the same note node carries the new path; when a note is deleted, its node is archived, its DESCRIBES edges are closed, its chunks are gone and search no longer returns it.
- AC-013.6: Given a non-text file and a file in an excluded folder, when the vault is ingested, then the first is listed as needs text and neither has a node.
- AC-013.7: Given notes with a missing required key, an unknown prefix, an entity ID defined twice, and a related ID that names no entity, when they are ingested, then each is reported as a validation finding, no second primary link is made, and notes linked to nothing (hubs and ignored notes excepted) are listed as unlinked.
- AC-013.8: Given ingested notes in two domains, when a word of a section is searched, then the passage is returned with its `text_ref` and note path; a domain filter returns only the passages of notes in that domain, and an archived note's passages are not returned.
- AC-013.9: Given an `embed` function, when notes are ingested, then notes, entities and chunks get vectors, chunks are sent in batches of at most 16, and a search with that function finds a passage by vector.
- AC-013.10: Given a running caid, when `POST /ingest/run` is sent, then the vault is ingested and the report returned; a body with an unknown key is refused with `400 bad-param`; a caid started on a workspace with vault changes catches up without a request, and `GET /ingest/run` shows that run.
- AC-013.11: Given a vault outside the workspace folder, referenced by an absolute `connectors.vault.root`, in its own Git repository or in no repository, when it is ingested twice with a change in between, then both runs index it and the second ingests only the change (07 · A6).
- AC-013.12: Given a note link that a review confirm or `set_edges` makes current, when the write ends, then the note's front matter declares it: `entity_id` for a primary link, a `related_entity_ids` entry for any other (a link with no role is supporting). Only that key's line changes; the other front matter lines and the body stay byte for byte. A note without front matter gains a block that holds only that key. An `entity_id` that names another entity is left as it is, and the response reports the link as skipped.
- AC-013.13: Given a note link that a review confirm or `set_edges` closes, because the accepted change gives it a new end or relation, when the write ends, then the note's front matter no longer declares the old entity and declares the new one. The old ID stays when another current link from that note to that entity remains. Only the changed key lines change, and the response reports each removal. *(Added Dec 17, 2026.)*
- AC-013.14: Given a current note link whose entity ID the front matter declares under the other key, when the link is written back, then the ID moves to the key of the link's role, and the front matter declares it once. *(Added Dec 17, 2026.)*
- AC-013.15: Given an open proposal on a note link (for example a new end), when the note is ingested again, then ingest does not close the proposal, and it stays in the review queue. *(Added Dec 17, 2026.)*
- AC-013.16: Given a current note link with no role, and front matter that declares its entity in `related_entity_ids`, when the note is ingested again, then the link stays current: ingest does not close it and add a copy. *(Added Dec 17, 2026.)*
