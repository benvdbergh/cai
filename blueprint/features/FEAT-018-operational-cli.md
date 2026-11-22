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

## Behaviour

1. `cai help` (or `--help`) prints the commands with their usage; `cai` alone prints the same and exits 2. An unknown command, an option the command does not take, or a value option (`--workspace`, `--port`) given without its value is a usage error (exit 2) that names it.
2. A command of 05 · Operational CLI that is not built yet exits 2 with "cai `<command>` is not available yet; it comes with `<task>`."
3. `cai serve [--workspace <folder>] [--port <port>]` starts caid (FEAT-005), prints where it serves and where the token is, and stops cleanly on SIGINT or SIGTERM (exit 0). A refused start prints the failing step and reason and exits 1. A bare folder argument (`cai serve <folder>`) is accepted too.
4. `cai check` reads `workspace.yaml` (port, autonomy, ranking and backup settings) and loads the model. Each model finding is printed as `<severity> model/<file>[:<line>] (<item>): <message> [<rule>]`, errors on stderr and warnings on stdout, then a summary line. Any error exits 1; warnings alone exit 0.
5. `cai check --staged` checks the staged versions of `workspace.yaml` and `model/`, copied out of the Git index, so the pre-commit hook judges what is being committed rather than the working tree. Outside a Git repository it exits 1 and says so.
6. `cai backup` asks the running caid for a backup when one runs on the workspace (04 · Single writer), and otherwise opens the store itself; either way it prints the counts and the folder.
7. `cai restore [<backup>]` refuses while caid runs on the workspace (exit 1, "Stop it before restoring"), and otherwise restores the named backup or the newest (FEAT-009).

## Acceptance criteria

- AC-018.1: Given the CLI, when `cai help` runs, then every command is listed; when no command, an unknown command, an unknown option or a value option without its value is given, then it exits 2 and names the problem.
- AC-018.2: Given a command of 05 that is not built yet, when it runs, then it exits 2 and says it is not available yet.
- AC-018.3: Given a valid workspace, when `cai check` runs, then it exits 0; given a model error or an invalid `workspace.yaml`, then it prints the error and exits 1.
- AC-018.4: Given a workspace in Git with a broken but unstaged model file, when `cai check --staged` runs, then it exits 0; once the broken file is staged, it exits 1; outside Git it says a repository is needed.
- AC-018.5: Given a workspace without caid, when `cai backup` runs, then it takes a backup one-shot; given a running caid, then the backup goes through caid and `cai restore` refuses; once caid stops, `cai restore` restores.
- AC-018.6: Given a workspace, when `cai serve` runs, then caid answers on the configured port, and on SIGTERM it stops, removes its session file and exits 0. (Windows has no SIGTERM, so there the check is that a caid ended without a clean stop counts as not running.)

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **`cai backup` and `cai restore` in 05.** FEAT-009 named them; this spec adds them to 05 · Operational CLI as an inventory update.
- **Exit code for commands not built yet.** 2, like a usage error, so a hook that calls `cai ingest run` early fails visibly rather than silently succeeding.
