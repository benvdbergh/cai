---
id: FEAT-020
title: cai ingest run
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05]
source: Phase 1 task "caid service, single writer to the graph database" (07 · Phase 1 — Engine); FEAT-018 left `cai ingest run` to the ingestion task, and FEAT-013 did not add it
---

# FEAT-020 · `cai ingest run`

## Problem & outcome

04 · Change detection has the Git hooks and the OS scheduler call the CLI to ingest vault changes, and 04 · Single writer has the CLI use caid when it runs and otherwise run as a short-lived caid holding the database lock. caid serves `POST /ingest/run` (FEAT-013), but `cai ingest run` still answers "not available yet", so nothing outside caid can trigger ingestion. It is the one piece of the caid service task still missing in Phase 1.

Outcome: `cai ingest run [--full]` ingests what changed in the vault, through the running caid or one-shot.

## Scope

**In:** the `cai ingest run` command, with `--full` and `--workspace`; its output and exit codes.

**Out:** installing the Git hooks that call it (06 · Install and upgrade); the other ingest commands (`scan`, `plan`, `apply`, Phase 2).

## Behaviour

1. `cai ingest run` finds the workspace as every command does (FEAT-018). Any other `cai ingest` form is a usage error (exit 2) that says the other commands come with Phase 2.
2. When caid runs on the workspace (its session file names a live process), the command calls `POST /ingest/run`, with `{"full": true}` for `--full`, and prints caid's report.
3. Otherwise it runs one-shot: it reads `workspace.yaml` and the model as caid does, opens the store with `embedding.dimensions` and the database lock, runs the same ingestion with the configured embedding provider (FEAT-019), and closes the store.
4. It prints one summary line (Git or content-hash mode, full or not, added, updated, renamed, archived, chunks, embedded or not), the count of unlinked notes and of files that need text, and each finding as `<severity> <path> <rule>: <message>`.
5. Exit 0 when the run completes, front matter findings included, so a post-commit hook never fails on a note. Exit 1 when the run cannot complete: an invalid model or `workspace.yaml`, an unreadable vault, a locked database, or caid answering an error.

## Acceptance criteria

- AC-020.1: Given `cai ingest` without `run`, or with another subcommand, when it runs, then it exits 2 and the second says the other commands come with Phase 2.
- AC-020.2: Given a workspace without caid, when `cai ingest run` runs, then the vault is ingested one-shot and the lock released; given a running caid, then a new note is ingested through it; with `--full`, every note is re-read.
- AC-020.3: Given a note with a front matter finding, when `cai ingest run` runs, then the finding is printed and the exit code is 0; given an invalid model, then it exits 1.

## Open questions

- **Exit 0 on front matter findings.** Blocking bad front matter is `cai check --staged`'s job in the pre-commit hook (per-folder enforcement, Phase 2); ingestion runs after the commit and only reports.

## Implementation notes

Built in `cli/commands.ts` alongside this proposal (Nov 22, 2026); tests in `cli/cli.test.ts` name their `AC-020.n`. `ingest` leaves the CLI's list of commands not built yet.
