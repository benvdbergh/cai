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

The live graph is the database (04 · Persistence). Review decisions and working items exist nowhere else, so losing `.state/` loses them. 04 and 06 · Backup and recovery promise daily or manual backups and a restore; the product core's Graph recovery goal asks that a restore bring back 100% of nodes, edges, review decisions and working items, with only usage counters reset.

Outcome: a running caid takes a backup of the graph once a day and on request, old daily backups are pruned, and with caid stopped one command restores the graph from a backup, even after `.state/` is deleted.

## Scope

**In:**

- A backup format: one folder per backup holding one Parquet file per node table and per endpoint pair of each relationship table, and `manifest.json` (format, time, trigger, schema fingerprint, embedding size, row counts).
- Daily backups while caid runs: at start, and on an hourly check, caid takes one when the newest backup is a day old or there is none.
- Manual backups: `POST /graph/backup` on a running caid, or `npm run backup -- <workspace>` one-shot when caid is stopped (now `cai backup`, FEAT-018).
- Restore: `npm run restore -- <workspace> [<backup>]`, the newest backup by default, with caid stopped (now `cai restore`, FEAT-018).
- Retention of daily backups, and the settings `backup.dir`, `backup.keep` and `backup.daily` (06 · Settings).

**Out:**

- Restoring a backup taken with a different model (a model migration's job, 04 · Model changes).
- The `cai` commands (`cai backup`, `cai restore`) and the CLI deferring to a running caid: the operational CLI task. The npm scripts stand in until then.
- Scheduling backups with the OS scheduler while caid is not running.
- `cai workspace archive`, which will include a backup (01 · Workspace lifecycle).
- Usage counters (`.state/usage.jsonl`): they reset, as the product core allows.

## Behaviour

1. Backups live in `backup.dir` (default `backups/` in the workspace folder). Each is a folder `graph-<UTC time>-<daily|manual>`. The first backup writes a `.gitignore` there so backups stay out of the workspace's Git history. `backup.dir` may not be inside `.state/`.
2. A backup runs between other store calls, so it is consistent; a graph operation of several writes is one store call (`GraphStore.atomic`, FEAT-010), so a backup never sees half of one. Backups into one folder run one after another, so pruning never removes a backup still being written. It is written to `<name>.partial` and renamed when its manifest is written; an unfinished folder is never listed or restored, and is deleted at the next backup.
3. After each backup, daily backups beyond the newest `backup.keep` (default 7) are deleted. Manual backups are kept until the user deletes them.
4. `backup.daily: false` turns off the daily backup. A failed daily backup is reported and retried at the next hourly check.
5. `POST /graph/backup` takes a manual backup and returns `{"backup": {name, path, created_at, trigger, nodes, edges, chunks}}`.
6. A restore refuses: while caid (or any store) holds the database lock; when the backup's schema fingerprint differs from the current model's; when the manifest is missing or unreadable, or a data file is missing. In each case the live database is left as it was.
7. A restore builds the new database beside the live one (`.state/db.restoring`): the tables from the model, then every row from the backup, then the vector and full-text indexes over the loaded rows. It checks each table's row count against the manifest. Only then does it replace `.state/db`; the replaced database is kept as `.state/db.replaced` until the next restore. If the swap itself fails, the live database is put back.

## Acceptance criteria

- AC-009.1: Given a graph with core entities, a note, a source, working items, chunks and edges of each kind, when it is backed up, `.state/` is deleted and the backup restored, then every node and edge reads back the same through the generic and typed rows, every chunk is back, and vector search, filtered vector search, full-text search and caid search (FEAT-008) return the same results as before.
- AC-009.2: Given a live database with writes after the last backup, when the backup is restored, then the graph is the backup's and the replaced database is in `.state/db.replaced`.
- AC-009.3: Given an open database, when a restore starts, then it is refused with `locked` and the database is unchanged.
- AC-009.4: Given a backup taken with a different model, when it is restored, then it is refused with `model-changed` and the live database is kept.
- AC-009.5: Given a backup with a missing data file, when it is restored, then it is refused with `bad-backup` and the live database still opens with its data.
- AC-009.6: Given a running caid with no backup less than a day old, then it takes a daily backup at start; `POST /graph/backup` adds a manual one; with a backup less than a day old, or with `backup.daily: false`, no daily backup is taken.
- AC-009.7: Given more daily backups than `backup.keep`, plus manual and unfinished ones, when the backups are pruned, then only the newest `backup.keep` daily backups and all manual ones remain, and the newest complete backup is the default for a restore.
- AC-009.8: Given a `backup.keep` below 1, a `backup.daily` that is not true or false, or a `backup.dir` inside `.state/`, when the settings are read, then they are refused naming the setting.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Where backups live.** In the workspace folder (`backups/`, Git-ignored), so `cai workspace archive` picks them up and they survive losing `.state/`. They do not survive losing the whole folder; pointing `backup.dir` at another disk covers that.
- **Retention.** Seven daily backups; manual backups are never pruned.
- **Format.** Parquet per table rather than a copy of the database file, so a backup does not depend on LadybugDB's storage format. LadybugDB's own `EXPORT DATABASE` cannot be used: 0.22.3 refuses relationship tables with several endpoint pairs, which DESCRIBES and HAS_SOURCE always have.
- **The exit gate.** The Phase 1 exit gate runs caid search on a restored graph against the synthetic benchmark. The benchmark runner is another Phase 1 task; AC-009.1 makes sure caid search on a restored graph returns exactly what it returned on the original, so the gate depends only on search itself.
