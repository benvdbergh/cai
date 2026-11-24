---
id: FEAT-028
title: Session recorder
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 05, 06]
source: Phase 2 task "Session recorder" (07 · Phase 2 — Model and ingest)
---

# FEAT-028 · Session recorder

## Problem & outcome

Ingest lists the notes from a session first (01 · Inputs). Agent hooks call `cai session record` (05 · Agent adapters and hooks). The command stores each touched path and each graph call name. Do not store note text in the log.

The outcome is one JSON line per event under `.state/sessions/`. `listSessionTouches` returns those paths for ingest, newest first. That path list is the Session sync touch-list (01 · Starter catalog).

## Scope

**In:**

- The command `cai session record` with paths and optional graph call names.
- One JSON line per event in `.state/sessions/touches.jsonl`.
- The reader `listSessionTouches` for a later ingest worker.

**Out:**

- The automation runner.
- Proposed nodes, edges, and working items from Session sync.
- A change to `cli/commands.ts`.
- Note text, prompts, and secrets.

## Behaviour

Register this argv:

```text
cai session record [--workspace <folder>] [--path <path>]... [--graph-call <name>]... [<path>...]
```

1. Pass the original argv to `run` in `cli/session-record.ts`.
2. Do not parse repeated `--path` or `--graph-call` in `cli/commands.ts`.
3. `parseArgs` keeps one value per flag.
4. Remove `session` from `PLANNED` when the dispatcher calls `run`.
5. Resolve the workspace from `--workspace`, then `CAI_WORKSPACE`, then the nearest `workspace.yaml`.
6. Do not open the graph database.
7. Do not read the note file.
8. Do not store note text.
9. Do not store a prompt.
10. Do not store a secret.
11. Store one JSON line for the event in `.state/sessions/touches.jsonl`.
12. Create `.state/sessions/` when the folder is missing.
13. The line has the keys `at`, `paths`, and `graph_calls`.
14. Store each path once.
15. Store each graph call once.
16. Remove spaces from both ends of a path.
17. Store the path relative to the workspace.
18. Use `/` in the stored path.
19. Do not store a path that leaves the workspace.
20. Do not store a path that contains a control character.
21. Do not store a path longer than 1024 characters.
22. A graph call name starts with a letter.
23. The other characters are letters, digits, `_`, or `-`.
24. A graph call name has 64 characters or fewer.
25. Do not print a rejected value in the error.
26. Exit 0 after a stored line.
27. Exit 2 on a usage error.
28. Exit 1 when the write fails.
29. The command prints the path count and the graph call count.
30. `listSessionTouches` returns each stored path once.
31. The newest event comes first.
32. Paths in one event keep the given order.
33. A line that is not JSON is skipped.
34. A missing log returns an empty list.

## Acceptance criteria

- AC-028.1: Given a note file, when the command records its path, then one JSON line stores that path and the line has no note text.
- AC-028.2: Given paths and a graph call, when one command runs, then one line stores those paths and that name and no other field.
- AC-028.3: Given several records, when `listSessionTouches` runs, then it returns each path once, newest first.
- AC-028.4: Given a prompt, a secret, a bad path, or a bad graph call, when the command runs, then it exits 2 and writes no line.
- AC-028.5: Given no session log, when `listSessionTouches` runs, then the list is empty.
- AC-028.6: Given no workspace, when the command runs, then it exits 2 and writes no log.
- AC-028.7: Given `CAI_WORKSPACE` or a parent `workspace.yaml`, when the command records a path, then the log is in that workspace.

## Open questions

- **Session sync remainder.** 01 also names proposed nodes, edges, and working items. This slice stores the touch-list only. The automation runner owns the rest.
- **Dispatcher.** `cli/commands.ts` still answers that `cai session` is not available. The integrator calls `run` with the original argv and removes `session` from `PLANNED`.
- **Log file name.** 05 names the folder `.state/sessions/` and does not name the file. This spec uses `touches.jsonl`.
- **Short path text.** A path of 1024 characters or fewer with no control character is stored. A hook must pass a path and not note text.
