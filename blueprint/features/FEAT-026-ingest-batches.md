---
id: FEAT-026
title: Ingest batches and revert
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 05, 07]
source: Phase 2 task "Ingest items and batches with revert (decide Q9)" (07 · Phase 2 — Model and ingest)
---

# FEAT-026 · Ingest batches and revert

## Problem & outcome

01 · Items, batches and undo says an applied batch is one Git commit. The commit holds the file moves and the front matter changes. The trailer is `CAI-Batch: <id>`. A revert undoes that commit. The vault change check ingests the difference later.

This feature records each applied batch and reverts one batch. Confirm, reject, merge, reassign and ignore stay out.

## Scope

**In:**

- One record per applied batch in `.state/ingest-batches.json`.
- The graph changes of each batch, in that record.
- `GET /ingest/batches`.
- `POST /ingest/batches/{id}/revert`.
- The MCP tool `revert_ingest_batch`.

**Out:**

- Confirm, reject, merge, reassign and ignore. Ignore stays FEAT-021.
- A new database table. Items stay derived (01 · Items, batches and undo).
- A call to the ingest pipeline during revert.
- A decision on Q9. Q9 stays open.

## Behaviour

1. Commit the given file paths as one Git commit. The caller has already moved those files and changed the front matter. The commit message trailer is `CAI-Batch: <id>`.
2. Append `{ id, files, commit, graph, createdAt }` to `.state/ingest-batches.json`. Read that file when it exists. No file means an empty list.
3. `GET /ingest/batches` returns `{ batches }` in file order.
4. Do not revert a batch when a later record lists the same file. Return `conflict`. Change nothing. A reverted later record still blocks the revert.
5. `POST /ingest/batches/{id}/revert` reverts that commit when no later record lists the same file. Rename detection stays off for that revert. Set `revertedAt` on that record. Leave the other records in place.
6. Do not run the ingest pipeline. The vault change check ingests the difference later (01 · Items, batches and undo).
7. Do not run these Git commands in the CAI platform repository. Do not revert when a vault file has uncommitted changes. Return `conflict`. Change nothing.
8. An unknown id returns `not-found`. A second revert returns `conflict`.
9. The tool `revert_ingest_batch` calls `POST /ingest/batches/{id}/revert`.
10. Check an agent revert as `nodes.organize`, with the number of files in the batch. When the batch has more files than `ingest.bulk_limit`, the revert is `bulk.change`.
11. When the commit or the record write fails, append the record with `commit: null`. Keep the moved files. Report the failure.
12. `graph` lists each node and each edge that the apply created or changed. Each entry holds the id, the kind (`node` or `edge`) and the change (`created` or `updated`).
13. Apply writes `graph` in the same record as `files`. A record with `commit: null` also holds `graph`. A record without `graph` has an empty list.
14. `GET /ingest/batches` returns `graph` with each record. The batch history shows the files and the graph changes of each batch.
15. Revert does not write the graph. Revert keeps `graph` in the record. The vault change check updates the graph later (behaviour 6).

## Acceptance criteria

- AC-026.1: Given a fixture repository, a moved note and a front matter change, when the batch is recorded, then one new commit lists only those paths, its trailer is `CAI-Batch: <id>`, and `.state/ingest-batches.json` appends `{ id, files, commit, graph, createdAt }`.
- AC-026.2: Given that file, when `GET /ingest/batches` runs, then the body lists those records. Given no file, the body lists none.
- AC-026.3: Given an earlier batch and a later batch with no shared file, when `POST /ingest/batches/{id}/revert` runs for the earlier batch, then Git reverts that commit, the later file stays, the earlier record gains `revertedAt`, and the ingest pipeline does not run.
- AC-026.4: Given a later batch that lists the same file, when revert of the earlier batch is requested, then the code is `conflict`, the HEAD commit stays, and the batch file stays.
- AC-026.5: Given an unknown batch id, when revert is requested, then the code is `not-found` and the repository stays unchanged.
- AC-026.6: Given the revert tool, when its schema is read, then the name is `revert_ingest_batch` and the operation is `POST /ingest/batches/{id}/revert`.
- AC-026.7: Given a reverted batch, when revert is requested again, then the code is `conflict` and HEAD stays on the revert commit.
- AC-026.8: Given an uncommitted change to a vault file, when revert is requested, then the code is `conflict` and the batch commit stays.
- AC-026.9: Given the CAI platform repository, when a batch command runs, then the code is `conflict` and Git does not run there.
- AC-026.10: Given an apply that creates a note node, an entity node and a DESCRIBES edge, when the batch is recorded, then `graph` lists those three ids with kind and change, and `GET /ingest/batches` returns them.
- AC-026.11: Given a recorded batch with graph changes, when revert runs, then the graph stays unchanged and the record keeps `graph`.

## Open questions

- **Q9 stays open.** The default in 07 is: any past batch can be reverted when later changes do not conflict. This feature follows that default. It does not move Q9 to the decision log.

## Review notes

- **Deep C4 review (Nov 28, 2026).** Behaviours 10 and 11 follow points 9 and 22 of `architecture/analysis/28112026_deep-C4-analysis.md`. The code does not gate an agent revert yet. Apply still resets on a failed record write.
- **Batch history (Nov 28, 2026).** Behaviours 12 to 15 follow the product owner's decision on proposal P8 (option B) in that report. 01 § 7.2 and 02 § 4 list the graph changes in the batch history. The code does not record `graph` yet.
