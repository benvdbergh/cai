---
id: FEAT-046
title: Status bar and diagnostics
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [02, 05, 06]
source: Phase 3 task "Status bar and diagnostics" (07 · Phase 3 — Studio v1)
---

# FEAT-046 · Status bar and diagnostics

## Problem & outcome

The Studio has no status item for caid.
The user cannot see whether caid is reachable.
The user cannot see a hosted-provider indicator.
Model problems and workspace problems do not appear in the Problems panel.

The status item shows caid reachability and the hosted-provider indicator.
The Problems panel shows model findings and workspace problems.
The extension does not add an engine route.
FEAT-048 starts and stops caid.

## Scope

**In:**

- One status item in the VS Code status bar.
- Reachability from `.state/caid.json` and `GET /workspace`.
- A hosted-provider indicator from `embedding.provider` and `agent.provider`.
- Model findings from the model loader, in the Problems panel, with the rule.
- Workspace problems for `workspace.yaml`, `ports.caid`, and `embedding.provider`.
- Default status text in American spelling.

**Out:**

- Do not start or stop caid. FEAT-048 owns start and stop.
- Do not delete the session file from a status refresh. FEAT-048 may remove a leftover session file after the pid is gone.
- Do not add an engine route.
- Do not read notes in the vault.
- Do not show the health score.
- Do not show front matter diagnostics.
- Do not open a webview for this feature.
- Do not check autonomy, search, graph, or backup keys in `workspace.yaml`.

## Behavior

1. Do not read notes in the vault.
2. Search the open folder and at most 8 parent folders for `workspace.yaml`.
3. Do not start caid from a status refresh.
4. Do not delete the session file from a status refresh.
5. Treat caid as reachable only when the session process is alive and `GET /workspace` returns 200.
6. Show the hosted-provider indicator when `embedding.provider` or `agent.provider` is not `local` and not `none`.
7. Set the status text to the workspace name, the reachability, and the indicator when it applies.
8. Use these default texts: `CAI: no workspace`, `CAI: <name> · caid unreachable`, `CAI: <name> · caid running`, and append ` · hosted provider` when the indicator applies.
9. Show each model finding in the Problems panel with its rule.
10. Show an error when `workspace.yaml` cannot be parsed.
11. Show an error when `ports.caid` is not a whole number from 1 to 65535.
12. Show an error when `embedding.provider` is not `local` or `none`.
13. Show a warning when `agent.provider` names a hosted model provider.
14. Refresh the status item when the folder changes, when a model file or `workspace.yaml` is saved, and every 5 seconds.
15. Open the service actions when the user selects the status item. FEAT-048 lists the actions. Problems focuses the Problems panel.
16. Dispose the status item and the diagnostics with the extension.

## Acceptance criteria

- AC-046.1: Given an open workspace and no live caid session, when the status item refreshes, then it says that caid is unreachable.
- AC-046.2: Given a live session and a 200 response from `GET /workspace`, when the status item refreshes, then it says that caid is running.
- AC-046.3: Given `embedding.provider` or `agent.provider` set to a hosted value, when the status item refreshes, then the text shows the hosted-provider indicator.
- AC-046.4: Given a model finding, when diagnostics refresh, then the Problems panel shows the finding and its rule.
- AC-046.5: Given a `workspace.yaml` file that does not parse or a bad `ports.caid` value, when diagnostics refresh, then the Problems panel shows that problem.
- AC-046.6: Given a note in the vault, when diagnostics refresh, then the extension does not read that note.
- AC-046.7: Given no open workspace, when the status item refreshes, then the text says no workspace.
- AC-046.8: Given a refresh, when the status item shows default text, then that text uses American spelling.
- AC-046.9: Given the status item, when the user selects it, then the service actions open. When the user selects Problems, then the Problems panel receives focus.

## Open questions

Proposed defaults, used by this build unless the product owner decides otherwise:

- The health score stays off the status item until `GET /health` exists. The item shows reachability (02 · Editor integration, 06 · Live status).
- A click opens the service actions from FEAT-048. Problems focuses the Problems panel. The Health overview view is a later Phase 3 task.
- Front matter diagnostics stay out of this feature. They need note text, and this feature does not read the vault (02 · Editor integration).
- A hosted `embedding.provider` is an error, because caid refuses it (D40, FEAT-019). A hosted `agent.provider` is a warning.
- The extension reads model findings with the model loader. caid does not start on an invalid model, so `GET /model` cannot supply those findings (FEAT-005).
