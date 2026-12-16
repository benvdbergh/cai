---
id: FEAT-023
title: Scan, plan and apply
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-15
docs: [01, 04, 05]
source: Phase 2 task "Scan, plan and apply" (07)
---

# FEAT-023 · Scan, plan and apply

## Problem & outcome

Ingestion already links a note that declares `entity_id` (FEAT-013). Cold start still needs a scan, a dry-run plan and an apply (01).

Outcome: caid inventories every in-scope note. caid proposes a domain, a type, a placement, front matter and links. A person can write the approved notes.

## Scope

**In:**

- A scan of every text note. The scan reports parseable front matter, missing keys, legacy aliases, `entity_id`, folder and template tags. Excluded folders are skipped.
- A plan for each note. The plan proposes a domain, minimal front matter, a type from that domain, a placement and links. Each proposal has a confidence and evidence. The plan is a dry-run diff.
- Apply by folder follows the `ingest.apply` gate.
- Apply moves the note into the domain tree. A linked note outside its type's domain root, of a type with no placement hint, goes to that root (01 · Where extracted content goes). A note already in its type's placement folder, or in a subfolder of it, keeps its path.
- Scan, plan and apply can select single notes by vault path, so a fix can move only the notes it names.
- Apply writes `entity_id` and the missing front matter.
- Apply creates the note node, the entity node and the links.
- Apply records one Git commit. The trailer is `CAI-Batch: <id>`.
- One batch record in `.state/ingest-batches.json` stores that commit id and the graph changes.
- `POST /ingest/scan`, `POST /ingest/plan` and `POST /ingest/apply`. Apply is a dry run by default.
- MCP tools `ingest_plan` and `ingest_apply`.

**Out:**

- The domain classifier past the folder default. Another task owns `engine/ingest/classify/`. This feature calls a classify function.
- Git revert of a batch. FEAT-026 owns revert.
- `POST /notes/{id}/rename` and `POST /notes/{id}/move`. G5 owns those endpoints.
- `POST /graph/traverse`, node create, update and delete, and note rename and move.
- FEAT-013 catch-up ingest, chunking and embeddings. FEAT-021 ignore.
- Review decisions. Ambiguous notes are listed. They are not written.
- A catalog edge between two entities. A cross-domain link in this slice is a supporting DESCRIBES edge.

## Acceptance criteria

- AC-023.1: Given notes inside and outside an excluded folder, when the vault is scanned, then every in-scope text note reports parseable front matter, missing keys, legacy aliases, `entity_id`, folder and template tags, the excluded note and a dot-folder note are absent, and a non-text file is needs text.
- AC-023.2: Given a note under a domain root, when a plan is built, then the plan proposes a domain, minimal front matter, a type, a placement and links, each with confidence and evidence, and the note file is unchanged.
- AC-023.3: Given a loaded model, when the default classifier reads a path under a domain root, then it proposes that domain with confidence 0.5 and method `folder`; a path outside every root has domain null, ambiguous true and confidence 0.
- AC-023.4: Given an ambiguous note, when the plan is built and a user applies with `dry_run` false, then the note is on the review list, its diff is empty, and the file is unchanged.
- AC-023.5: Given a planned note, when apply runs with `dry_run` omitted or true, then nothing is written. When a user applies with `dry_run` false, the file moves into the domain tree, the file gains `entity_id` and the missing front matter keys, the graph has a note node, an entity node and a link, and `.state/ingest-batches.json` gains one record whose `commit` is that Git commit.
- AC-023.6: Given a planned note, when an agent applies with `dry_run` false at the default level, then the file stays unchanged and the answer is queued.
- AC-023.7: Given notes in two folders, when a user applies one folder, then only notes in that folder change.
- AC-023.8: Given an existing front matter key, when a plan is built, then the diff does not replace that key; a legacy alias is a removal in the diff, and apply removes only that key.
- AC-023.9: Given linked, planned and ambiguous notes, when the plan is built, then the counts per folder and per domain name linked, planned and review.
- AC-023.10: Given a classify function that assigns a domain, when the plan uses it, then that domain is proposed; when no function is given, the folder default is used.
- AC-023.11: Given the operation list, when it is read, then it contains `POST /ingest/scan`, `POST /ingest/plan` and `POST /ingest/apply`, apply defaults `dry_run` to true, and the MCP tools are `ingest_plan` and `ingest_apply`.
- AC-023.12: Given a hub note and an ignored note, when a user applies, then the hub gains no `entity_id` and no entity node, and the ignored note is not changed.
- AC-023.13: Given a linked note outside the domain root of its `entity_id` type, and the type has no placement hint, when a plan is built, then the placement is the file name at that domain root with method `domain-root`; a linked note already under that root keeps its path.
- AC-023.14: Given `paths`, when a plan is built or a user applies, then only the notes at those vault paths are planned, written and recorded in the batch; other notes, hubs included, and their graph nodes stay unchanged; a path that leaves the vault is refused.
- AC-023.15: Given a note of a type with a placement hint, when a plan is built, then a note already in the placement folder or in a subfolder of it keeps its path with method `path`; a note outside that folder gets the file name in the placement folder with method `placement`.

## Open questions

Proposed defaults, used by this slice until the product owner decides:

- **One type in the domain is the proposal.** Several types use a single placement match. Otherwise the note is ambiguous.
- **A missing `note_kind` becomes `note`.** A file whose name starts with `_` becomes `hub`.
- **A missing `summary` becomes the title.**
- **Apply does not chunk or embed.** The next FEAT-013 run does that.
- **A folder argument includes its subfolders.**
