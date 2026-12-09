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

## Acceptance criteria

- AC-014.1: Given question set v1, when the runner runs, then every company is ingested, backed up, its `.state/` deleted and restored before any question is asked, and caid search scores at least the keyword baseline's 80 of 90 (the Phase 1 exit gate).
- AC-014.2: Given a search result whose nodes and passages interleave by rank, with an entity, its primary note and a passage of the same note, when the top 5 are read, then they are ordered by rank, a passage comes before a node of equal rank, and the note is counted once.
- AC-014.3: Given a question file that differs from the one the keyword baseline recorded, when the runner runs, then it stops before ingesting anything, with an error naming the frozen set.
