---
id: FEAT-007
title: Vault connector with change detection
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05, 06]
source: Phase 1 task "Vault connector with change detection" (07 · Phase 1 — Engine)
---

# FEAT-007 · Vault connector with change detection

## Problem & outcome

Ingestion needs to know which vault files changed since it last ran. 04 · Key mechanisms describes a Git-first check with a content-hash fallback, and 05 · Connectors names the vault connector that runs it, but nothing implements either.

Outcome: a library in `connectors/vault/` that reads the vault settings, lists what changed since the last saved check (added, modified, deleted, renamed, each with a content hash), and reads one vault file. Ingestion (the next Phase 1 task) consumes the list.

## Scope

**In:**

- Reading `connectors.vault.root` (default `vault/`, relative to the workspace or absolute) and `excluded_folders` (relative to the vault root) from `workspace.yaml` (05 · Providers).
- Git mode for a vault inside a Git repository, its own or the workspace's (05 · Connectors, D36): the last indexed commit in `.state/last-commit`, `git diff -M <last> HEAD` and `git status` scoped to the vault.
- Hash mode for a vault outside any Git repository: a content-hash scan.
- Rename detection, so a moved note keeps its node (04 · Key mechanisms).
- A cursor that advances only when the caller says the changes were handled.
- Reading one vault file with its content hash ("fetch an item", 05 · Connectors).

**Out:**

- Parsing, classifying and writing note nodes: Ingestion.
- Triggers: the Git hooks calling the CLI, the 5-second poll while the Studio is open, the check on caid start, and the optional file watcher. They call this check and come with the CLI, caid's ingestion wiring and the Studio.
- The "needs text" split of non-text files: the Parse step of ingestion (04 · Key mechanisms). The connector lists every file.
- Remote connectors and the shared connector registry (Phase 4).

## Acceptance criteria

- AC-007.1: Given a `workspace.yaml` with `connectors.vault.root` and `excluded_folders`, when the settings are read, then the root and the normalized folders are returned; a missing root or an excluded folder outside the vault is refused.
- AC-007.2: Given a vault and no saved cursor, when the check runs, then it is full and lists every file as added with a content hash, without excluded or dot folders.
- AC-007.3: Given a saved check and no change since, when the check runs again, then it lists nothing.
- AC-007.4: Given a saved check, when files are added, modified and deleted, then the next check lists exactly those changes.
- AC-007.5: Given a saved check, when a file is moved without changing its content, then the next check lists one rename with the old and the new path.
- AC-007.6: Given a check whose `save()` was not called, when the check runs again, then it lists the same changes.
- AC-007.7: Given a saved check, when the check runs with `full: true`, then every file is listed again as added.
- AC-007.8: Given a vault in Git, when a file is edited and saved but not committed, then the next check lists it, the one after lists nothing, committing it unchanged lists nothing, and reverting it lists it as modified.
- AC-007.9: Given a vault in a subfolder of a Git repository, when several commits land, then one check lists all their vault changes, ignores changes outside the vault, and records HEAD in `.state/last-commit`.
- AC-007.10: Given a Git repository without commits, when the check runs, then it lists the files, and after the first commit it lists only what that commit added.
- AC-007.11: Given a vault outside any Git repository, when the check runs, then it uses hash mode, and AC-007.2 to AC-007.7 hold there as in Git mode.
- AC-007.12: Given a vault file, when it is read, then its bytes and SHA-256 are returned; a path outside the vault or a missing file is refused.
