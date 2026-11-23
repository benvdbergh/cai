---
id: FEAT-014
title: Benchmark runner for caid search
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [07]
source: Phase 1 task "Benchmark runner in tools/ that scores caid search against the synthetic benchmark's answer key" and the Phase 1 exit gate (07 · Phase 1 — Engine, D43)
---

# FEAT-014 · Benchmark runner for caid search

## Problem & outcome

Phase 0 recorded a keyword baseline on the synthetic benchmark: 80 of 90 top-5 hits on question set v1 (`tests/fixtures/benchmark/v1/keyword-baseline.json`). Phase 1's exit gate asks that, after restoring a graph backup, caid search reach at least that hit rate on the same question version (D43). Nothing scores caid search yet.

Outcome: one command runs the whole benchmark through caid, the way a user would recover from a lost `.state/`, and reports hits per company and category next to the keyword baseline. It fails when caid search falls short of the baseline, so the gate is checked on every test run.

## Scope

**In:**

- A runner in `tools/benchmark/` (`npm run benchmark:caid`, `--version`, `--write`).
- For each company: a scratch copy of its fixture workspace; caid started on it; `POST /ingest/run`; `POST /graph/backup`; caid stopped; `.state/` deleted; the backup restored; caid started again; one `POST /search` per question.
- Scoring with the keyword baseline's rules: the top 5 notes per question, a hit when one of them is a known answer note, hits per company, per category and overall.
- The comparison with the keyword baseline of the same question version, and a refusal when the question file changed since that baseline (the set is frozen).
- A test that runs the benchmark and fails below the baseline.

**Out:**

- Tuning ranking defaults against the benchmark (A8 is tuned on the real vault, in Phases 2 and 3). The runner measures; it changes no setting.
- Vector search: no embedding provider exists yet, so this run is full-text only (nodes and passages). The runner needs no change when one is added.
- New question versions and the email replay on the real vault (Phase 2).

## Behaviour

1. The runner reads every question file of the version (`tests/fixtures/benchmark/<version>/*.yaml`) and the version's `keyword-baseline.json`. A question file whose SHA-256 differs from the one the baseline recorded, or that the baseline does not list, stops the run before anything is ingested.
2. Each company runs in a fresh scratch folder outside this repository, so the vault check uses its content-hash scan, and the folder is removed afterwards. The fixtures are never written to.
3. Daily backups and the catch-up ingestion on start are off for the runner's caid; the runner asks for both steps itself, so the order is fixed.
4. Each question is sent as `POST /search` with its text and `limit: 20`, and nothing else: default visibility, no filters.
5. **Reading the result.** Nodes and passages are read as one list ordered by rank, a passage before a node at equal rank. A passage counts as its note, a note node as itself and an entity node as the note whose `entity_id` names it (03 · Front matter: its primary note). Each note counts once; the first five are the question's top 5. A hit is at least one answer note among them.
6. The report gives hits per company and per category, the overall hits, the keyword baseline's overall hits, whether the gate is met (caid hits ≥ baseline hits), the ingestion counts and the graph's row counts after the restore. The command exits with 1 when the gate is not met.
7. `--write` records the report, without timings, as `tests/fixtures/benchmark/<version>/caid-search.json`.

## Acceptance criteria

- AC-014.1: Given question set v1, when the runner runs, then every company is ingested, backed up, its `.state/` deleted and restored before any question is asked, and caid search scores at least the keyword baseline's 80 of 90 (the Phase 1 exit gate).
- AC-014.2: Given a search result whose nodes and passages interleave by rank, with an entity, its primary note and a passage of the same note, when the top 5 are read, then they are ordered by rank, a passage comes before a node of equal rank, and the note is counted once.
- AC-014.3: Given a question file that differs from the one the keyword baseline recorded, when the runner runs, then it stops before ingesting anything, with an error naming the frozen set.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **How to read nodes and passages as one top 5.** Search returns them as two ranked lists (04 · Search and retrieval). The runner reads them side by side by rank. The keyword baseline ranked whole notes, so some merge is needed; this one adds no weighting of its own.
- **An entity counts as its primary note.** The answer key names note paths; 07 says each path maps to its note node or entity node, and an entity's primary note is the one that defines it.
- **The recorded result is not frozen.** Unlike the keyword baseline, `caid-search.json` is re-recorded whenever search changes, so it tracks the engine rather than the questions.

## Implementation notes

Built in `tools/benchmark/caid.ts` (runner) and `tools/benchmark/caid-cli.ts` (`npm run benchmark:caid`) alongside this proposal (Nov 21, 2026); tests in `tools/benchmark/caid.test.ts` name their `AC-014.n`. The first run on question set v1 scored 83 of 90 (Kestrel Bay Ferries 27, Marrowfield Water 28, Pellucid Labs 28), recorded in `tests/fixtures/benchmark/v1/caid-search.json`.
