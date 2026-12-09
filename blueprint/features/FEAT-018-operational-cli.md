---
id: FEAT-018
title: Operational CLI (first commands)
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05, 06]
source: Phase 1 task "Operational CLI" (07 · Phase 1 — Engine)
---

# FEAT-018 · Operational CLI (first commands)

## Problem & outcome

Hooks, the OS scheduler, install and tests need a command line, since they cannot speak MCP (05 · Operational CLI, D15). Until now caid, backups and restore had npm stand-in scripts (FEAT-005, FEAT-009), and nothing checked a model before a commit.

Outcome: a `cai` command with the commands whose engine parts exist: `serve`, `check`, `backup` and `restore`. Each uses a running caid where that matters and otherwise runs one-shot. The other commands of 05 answer that they are not available yet and name the task that brings them.

## Scope

**In:**

- `cai serve`: start caid on the workspace and serve until SIGINT or SIGTERM (replaces `engine/caid/main.ts`).
- `cai check [--staged]`: check `workspace.yaml` and the model as caid's start-up does, and exit 1 on an error; with `--staged`, check the files staged in Git, for the pre-commit hook.
- `cai backup` and `cai restore [<backup>]` (FEAT-009; replace `engine/backup/main.ts`): backup through the running caid's `POST /graph/backup`, or one-shot; restore only with caid stopped.
- Finding the workspace: `--workspace`, else `CAI_WORKSPACE`, else the nearest folder up with a `workspace.yaml`.
- Exit codes: 0 success, 1 failure (including a failed check), 2 usage errors and commands not available yet.
- `package.json` `bin` entries for `cai` and `cai-mcp`, and the npm scripts `cai`, `cai-mcp`, `caid`, `backup` and `restore` pointing at the CLI.

**Out:**

- `cai setup`, `migrate`, `workspace new|use|archive|wipe`, `ingest run`, `run <automation>`, `test`, `sync-agents` and `session record`: each comes with its task (ingestion, the workspace lifecycle, the automation runner, fixture tests, agent adapters, the session recorder). They are listed as not available yet.
- Note validation in `cai check` (front matter rules): it joins with `validate_notes` (Phase 2).
- Installing the Git hooks that call the CLI.
- Machine-readable output (`--json`).

## Acceptance criteria

- AC-018.1: Given the CLI, when `cai help` runs, then every command is listed; when no command, an unknown command, an unknown option or a value option without its value is given, then it exits 2 and names the problem.
- AC-018.2: Given a command of 05 that is not built yet, when it runs, then it exits 2 and says it is not available yet.
- AC-018.3: Given a valid workspace, when `cai check` runs, then it exits 0; given a model error or an invalid `workspace.yaml`, then it prints the error and exits 1.
- AC-018.4: Given a workspace in Git with a broken but unstaged model file, when `cai check --staged` runs, then it exits 0; once the broken file is staged, it exits 1; outside Git it says a repository is needed.
- AC-018.5: Given a workspace without caid, when `cai backup` runs, then it takes a backup one-shot; given a running caid, then the backup goes through caid and `cai restore` refuses; once caid stops, `cai restore` restores.
- AC-018.6: Given a workspace, when `cai serve` runs, then caid answers on the configured port, and on SIGTERM it stops, removes its session file and exits 0. (Windows has no SIGTERM, so there the check is that a caid ended without a clean stop counts as not running.)
