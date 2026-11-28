---
id: FEAT-029
title: Inbox classification
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 05]
source: Phase 2 task "Inbox classification" (07 · Phase 2 — Model and ingest)
---

# FEAT-029 · Inbox classification

## Problem & outcome

01 · Everyday sorting classifies a file in a watched folder and lists it. The Inbox is a filtered view. Items are derived, not stored (01 · Items, batches and undo).

This slice lists those files. The caller supplies the classify function. Each item shows the classifier result. Do not move a file in this slice.

## Scope

**In:** A text file in a watched folder is one inbox item. The default folder list is `["TO BE SORTED"]`. `GET /ingest/items` returns the ranked list. `POST /ingest/items` writes pasted text as a new markdown file in the first watched folder, then returns the list. The MCP tool is `list_ingest_items`.

**Out:** File moves. Decide and apply. The review queue. Ignore (FEAT-021). A module under `engine/ingest/classify/`. A stored inbox row. A change to FEAT-021.

## Behaviour

1. Pass the watched folders as an argument. When the argument is absent and a parsed workspace document is present, read `folders.inbox`. When that key is absent, read `ingest.watch_folders`. When both keys are absent, use `["TO BE SORTED"]`. `readWorkspace` does not return this setting.
2. A text file under a watched folder is one item. A text file ends in `.md`, `.markdown` or `.txt`. A file outside the watched folders is not an item. Skip a file or folder whose name starts with a dot.
3. Do not move a file. Do not write a proposal cache. Do not write a graph row for the item.
4. Call the classify function once for each item. Pass the vault path and the file text. Copy domain, type, folder, entity, confidence and evidence from the result.
5. Sort the list by confidence, highest first. When two items have the same confidence, sort by path.
6. `GET /ingest/items` returns `{ items }`.
7. `POST /ingest/items` takes `{ text }`. Write that text in the first watched folder as a new markdown file. Then return the same list. Blank text writes no file.
8. `list_ingest_items` mirrors `GET /ingest/items`. The tool is read-only. 05 names no tool for the POST.
9. Refuse a watched folder when the folder, or a folder along its path, is a symbolic link or a junction.

## Acceptance criteria

- AC-029.1: Given a text file in `TO BE SORTED`, a non-text file there, and a text file outside it, when the list runs with no folder argument, then the list holds only the text file in `TO BE SORTED`.
- AC-029.2: Given a folder list argument, when the list runs, then the list holds only text files in those folders.
- AC-029.3: Given `folders.inbox` or `ingest.watch_folders` on a parsed workspace document, when the folder argument is absent, then those folders are watched. `readWorkspace` does not return the setting.
- AC-029.4: Given a watched text file, when the classify function returns domain, type, folder, entity, confidence and evidence, then the item shows those values.
- AC-029.5: Given two items, when the list runs, then the higher confidence is first. Equal confidence follows path order.
- AC-029.6: Given a watched file and a file outside the inbox, when the list runs, then each file stays in its folder.
- AC-029.7: Given pasted text, when `POST /ingest/items` runs, then a new markdown file in the first watched folder holds that text and the list includes that file.
- AC-029.8: Given watched files, when `GET /ingest/items` runs, then the answer is the ranked list.
- AC-029.9: Given blank text, when `POST /ingest/items` runs, then no file is written.
- AC-029.10: Given the list operation, when the MCP tools for this feature are read, then `list_ingest_items` is read-only and it maps to `GET /ingest/items`.

## Open questions

- **Non-text files.** 01 · Inputs lists a non-text file as "needs text" and does not classify it. This slice leaves that file off the list.
- **Ignored notes.** 01 · Items, batches and undo does not propose an ignored item again. Ignore stays FEAT-021. This slice does not read `props.ignored`.
- **Note nodes and the cache.** 01 · Items, batches and undo also derives items from unlinked note nodes and from `.state/cache/`. This slice derives items from files in the watched folders.
- **Paste tool.** 05 names `list_ingest_items`. 05 names no MCP tool for `POST /ingest/items`.
- **Workspace loader.** `readWorkspace` does not return `folders.inbox` or `ingest.watch_folders`. Pass the folder list, or pass a parsed workspace document.

## Review notes

- **Deep C4 review (Nov 28, 2026).** Behaviour 9 follows point 5 of `architecture/analysis/28112026_deep-C4-analysis.md`. The code does not refuse a linked watched folder yet. 05 § 9 holds the same rule (proposal P1, accepted).
