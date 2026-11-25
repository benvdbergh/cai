---
id: FEAT-023
title: Scan, plan and apply
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 04, 05]
source: Phase 2 task "Scan, plan and apply" (07 · Phase 2 — Model and ingest)
---

# FEAT-023 · Scan, plan and apply

## Problem & outcome

Ingestion already links a note that declares `entity_id` (FEAT-013). Cold start still needs a scan, a dry-run plan and an apply (01 · Cold start).

Outcome: caid inventories every in-scope note. caid proposes a domain, a type, a placement, front matter and links. A person can write the approved notes.

## Scope

**In:**

- A scan of every text note. The scan reports parseable front matter, missing keys, legacy aliases, `entity_id`, folder and template tags. Excluded folders are skipped.
- A plan for each note. The plan proposes a domain, minimal front matter, a type from that domain, a placement and links. Each proposal has a confidence and evidence. The plan is a dry-run diff.
- Apply by folder. The call writes only when `dry_run` is false and the actor is a user. Apply creates note nodes, entity nodes and links. Apply writes `entity_id` and the missing front matter.
- `POST /ingest/scan`, `POST /ingest/plan` and `POST /ingest/apply`. Apply is a dry run by default.
- MCP tools `ingest_plan` and `ingest_apply`.
- One batch record in `.state/ingest-batches.json` when apply writes files.

**Out:**

- The domain classifier past the folder default. Another task owns `engine/ingest/classify/`. This feature calls a classify function.
- Git revert of a batch. Another task owns revert. This feature stores `commit` as null.
- File moves and note rename. The plan shows the placement. Apply leaves the path. G5 owns the move.
- `POST /graph/traverse`, node create, update and delete, and note rename and move.
- FEAT-013 catch-up ingest, chunking and embeddings. FEAT-021 ignore.
- Review decisions. Ambiguous notes are listed. They are not written.
- A catalog edge between two entities. A cross-domain link in this slice is a supporting DESCRIBES edge.

## Behaviour

1. Scan reads the vault. Scan skips excluded folders and dot folders (FEAT-007). Scan lists other files as needs text. Scan does not write and does not move the vault cursor.
2. A note with a YAML mapping has parseable front matter. A note with no front matter is parseable and misses the required keys. A note whose front matter is not a mapping is not parseable.
3. Missing keys are `title`, `note_kind`, `status` and `summary` when the value is empty. Legacy aliases are `confidence`, `graph_table` and `classification_method`. Template tags are `tags`, `template` and `template/*` keys.
4. Plan calls the classify function for each note. The default function is `defaultClassify` in `engine/ingest/plan/default-classify.ts`. A path under a domain root gets that domain, confidence 0.5 and method `folder`. Any other path gets domain null, ambiguous true and confidence 0. The method stays `folder`.
5. A note with a valid `entity_id` keeps that id. The type comes from the id prefix. The domain comes from that type. The folder classifier does not replace it.
6. A note with no `entity_id` takes the classified domain. One type in that domain is the proposal. Several types use one placement match. No single match makes the note ambiguous.
7. Minimal front matter adds only missing required keys and a new `entity_id`. The diff lists each add. The diff lists each removal of a legacy alias. An existing key is not replaced. A missing `note_kind` becomes `note`, or `hub` when the file name starts with `_`. A missing `summary` becomes the title.
8. Ambiguous notes, and notes whose front matter cannot be parsed, go on the review list. Their diff is empty. Apply does not write them.
9. A hub note (`note_kind` hub, or a file name that starts with `_`) gets no entity and no link.
10. A note whose generic props hold `ignored: true` is not planned and not listed for review. Apply does not write it.
11. The plan reports counts per folder and per domain. The counts are linked, planned and review. Hubs and ignored notes stay out of those counts.
12. Apply writes only when `dry_run` is false and the actor is `user`. Any other call returns the plan and writes nothing. Omitted `dry_run` means true.
13. A `folder` argument limits the notes. The folder includes its subfolders. An omitted folder means the whole vault.
14. Apply writes the front matter in the diff, then creates the note node, the entity node and the DESCRIBES links for that approved note. An existing node is kept. Apply does not move the file.
15. When apply writes one or more files, it appends one record to `.state/ingest-batches.json`. The record has `id`, `files`, `commit` null and `createdAt`. Apply does not commit Git.

The classify function and the batch record have this shape:

```ts
type ClassifyFn = (note: ClassifyNote, model: ModelLoadResult) => DomainClassification | Promise<DomainClassification>;

interface DomainClassification {
  domain: string | null;
  confidence: number;
  method: string;
  ambiguous: boolean;
  evidence: string[];
}

interface IngestBatchRecord {
  id: string;
  files: string[];
  commit: null;
  createdAt: string;
}
```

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

## Open questions

Proposed defaults, used by this slice until the product owner decides:

- **Apply moves the file.** The plan shows the placement. Apply moves the note into that folder and records one Git commit.
- **Apply uses the ingest.apply gate.** The default level is propose. At auto, an item at or above `confidence.auto` is applied. The rest are queued. A user apply executes.
- **One type in the domain is the proposal.** Several types use a single placement match. Otherwise the note is ambiguous.
- **A missing `note_kind` becomes `note`.** A file whose name starts with `_` becomes `hub`.
- **A missing `summary` becomes the title.**
- **Apply does not chunk or embed.** The next FEAT-013 run does that.
- **The batch file is a JSON list** at `.state/ingest-batches.json`. `commit` is the Git commit id. Revert stays FEAT-026.
- **A folder argument includes its subfolders.**

## Implementation notes

Built beside this proposal for review. Tests name `AC-023.n`.

- `scanVault`, `planVault` and `applyVault` live in `engine/ingest/plan/`. `defaultClassify` is the folder default.
- `feat023Operations` lives in `engine/api/feat-023.ts`. `feat023Handlers` lives in `engine/caid/routes-023.ts`. `feat023Tools` lives in `mcp/tools-023.ts`.
- The live registry and `engine/caid/service.ts` include these operations. cai-mcp lists `ingest_plan` and `ingest_apply` from the registry.
