---
id: FEAT-009
title: Graph backups and restore
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05, 06]
source: Phase 1 task "Daily or manual graph backups and restore" (07 · Phase 1 — Engine)
---

# FEAT-009 · Graph backups and restore

## Problem & outcome

The live graph is the database (04 · Key mechanisms). Review decisions and working items exist nowhere else, so losing `.state/` loses them. 04 and 06 · Backup and recovery promise daily or manual backups and a restore; the product core's Graph recovery goal asks that a restore bring back 100% of nodes, edges, review decisions and working items, with only usage counters reset.

Outcome: a running caid takes a backup of the graph once a day and on request, old daily backups are pruned, and with caid stopped one command restores the graph from a backup, even after `.state/` is deleted.

## Scope

**In:**

- A backup format: one folder per backup holding one Parquet file per node table and per endpoint pair of each relationship table, and `manifest.json` (format, time, trigger, schema fingerprint, embedding size, row counts).
- Daily backups while caid runs: at start, and on an hourly check, caid takes one when the newest backup is a day old or there is none.
- Manual backups: `POST /graph/backup` on a running caid, or `npm run backup -- <workspace>` one-shot when caid is stopped (now `cai backup`, FEAT-018).
- Restore: `npm run restore -- <workspace> [<backup>]`, the newest backup by default, with caid stopped (now `cai restore`, FEAT-018).
- Retention of daily backups, and the settings `backup.dir`, `backup.keep` and `backup.daily` (06 · Configuration).

**Out:**

- Restoring a backup taken with a different model (a model migration's job, 04 · Key mechanisms).
- The `cai` commands (`cai backup`, `cai restore`) and the CLI deferring to a running caid: the operational CLI task. The npm scripts stand in until then.
- Scheduling backups with the OS scheduler while caid is not running.
- `cai workspace archive`, which will include a backup (01 · Workspace lifecycle).
- Usage counters (`.state/usage.jsonl`): they reset, as the product core allows.

## Acceptance criteria

- AC-009.1: Given a graph with core entities, a note, a source, working items, chunks and edges of each kind, when it is backed up, `.state/` is deleted and the backup restored, then every node and edge reads back the same through the generic and typed rows, every chunk is back, and vector search, filtered vector search, full-text search and caid search (FEAT-008) return the same results as before.
- AC-009.2: Given a live database with writes after the last backup, when the backup is restored, then the graph is the backup's and the replaced database is in `.state/db.replaced`.
- AC-009.3: Given an open database, when a restore starts, then it is refused with `locked` and the database is unchanged.
- AC-009.4: Given a backup taken with a different model, when it is restored, then it is refused with `model-changed` and the live database is kept.
- AC-009.5: Given a backup with a missing data file, when it is restored, then it is refused with `bad-backup` and the live database still opens with its data.
- AC-009.6: Given a running caid with no backup less than a day old, then it takes a daily backup at start; `POST /graph/backup` adds a manual one; with a backup less than a day old, or with `backup.daily: false`, no daily backup is taken.
- AC-009.7: Given more daily backups than `backup.keep`, plus manual and unfinished ones, when the backups are pruned, then only the newest `backup.keep` daily backups and all manual ones remain, and the newest complete backup is the default for a restore.
- AC-009.8: Given a `backup.keep` below 1, a `backup.daily` that is not true or false, or a `backup.dir` inside `.state/`, when the settings are read, then they are refused naming the setting.
