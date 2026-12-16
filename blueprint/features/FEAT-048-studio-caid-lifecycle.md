---
id: FEAT-048
title: Studio caid lifecycle
status: approved
owner: Ben (product owner)
last_reviewed: 2026-11-28
docs: [01, 02, 05, 06]
source: Product owner, 2026-11-28. Start the Studio caid lifecycle.
---

# FEAT-048 · Studio caid lifecycle

## Problem & outcome

The Studio can see caid.
The Studio starts and stops caid.
06 says the Studio starts caid on IDE start.
This feature is that start.
The product owner approved it on 2026-11-28.

The user can see the workspace name and whether caid is reachable.
The user can start, stop, and restart caid from the status item.
A trusted window starts caid when `cai.autoStart` is true.
An untrusted window does not start caid.

## Scope

**In:**

- The IDE setting `cai.autoStart`. The default is true.
- Start caid on extension activation when the window is trusted, the setting is true, and the workspace has no live pid.
- Resolve one workspace from the open folders.
- Status actions Start, Stop, Restart, and Problems.
- Show the other workspace when it holds the caid port. Offer Use this folder.
- A graceful stop that runs `caid.stop()`. Kill the process when that stop does not end it.
- Remove a leftover `.state/caid.json` only after the pid is gone.
- Register cai-mcp with the same workspace path.
- `POST /control/stop` on loopback. The caller sends the session token. The call runs `caid.stop()`. It is not an MCP tool.

**Out:**

- Do not add a login item.
- Do not add `cai setup` or `cai migrate`.
- Do not add `POST /workspace/activate`.
- Do not add the health score. `GET /health` does not exist.
- Do not add a custom Reload Window command.
- Do not add a package registry.
- Do not set the vault root from the open folder.
- Do not search child folders for `workspace.yaml`.
- Do not stop another workspace unless the user selects Use this folder.
- Do not delete `.state/caid.json` while its pid is alive.

## Acceptance criteria

- AC-048.1: Given a trusted window, `cai.autoStart` true, and no live pid, when the Studio activates, then it starts caid for the resolved workspace.
- AC-048.2: Given `cai.autoStart` false, when the Studio activates, then it does not start caid.
- AC-048.3: Given a live pid for this workspace, when the Studio activates, then it does not start another caid.
- AC-048.4: Given an untrusted window, when the Studio activates, then it does not start caid.
- AC-048.5: Given one workspace, one other workspace, and a folder that is not a workspace, when the active editor is inside one workspace, then the Studio selects that workspace and leaves the other folders open.
- AC-048.6: Given the active editor outside every workspace, when the Studio resolves a workspace, then it selects the first matching root.
- AC-048.7: Given an open parent of a workspace, when the Studio resolves a workspace, then it does not select that workspace. Given the workspace folder or a folder inside it, then it does.
- AC-048.8: Given a checkout outside the editor, when the Studio starts caid, then the command is the current executable and the arguments are `cli/main.ts`, `serve`, and `--workspace`.
- AC-048.9: Given an installed extension, when the Studio starts caid and the installed package's script can be found from `cai` on PATH, then the command is node, that script, `serve` and `--workspace`. When it cannot, the command is `cai serve` with `--workspace`.
- AC-048.10: Given the status item, when the user selects it, then the actions are Start, Stop, Restart, and Problems.
- AC-048.11: Given Problems, when the user selects it, then the Problems panel receives focus.
- AC-048.12: Given another workspace on port 7421, when the status item refreshes, then it names that workspace and does not stop that caid.
- AC-048.13: Given Use this folder, when the user selects it, then the Studio stops the other caid and starts this workspace. It does not start this workspace when the other pid stays alive.
- AC-048.14: Given a graceful stop that leaves the pid alive, when Stop runs, then the Studio kills the process.
- AC-048.15: Given a dead pid and a leftover session file, when Stop finishes, then the Studio removes `.state/caid.json`.
- AC-048.16: Given a live pid, when Stop has not ended that process, then the Studio does not remove `.state/caid.json`.
- AC-048.17: Given a checkout and a resolved workspace, when the Studio registers MCP, then the command is the current executable plus `mcp/main.ts` and the args contain `--workspace` for that path.
- AC-048.18: Given an installed extension and a resolved workspace, when the Studio registers MCP and the installed package's script can be found from `cai-mcp` on PATH, then the command is node and that script, and the args are `--workspace` for that path. When it cannot, the command is `cai-mcp` with the same args. The args do not contain `--no-start`.
- AC-048.19: Given the extension manifest, when a user has not changed the setting, then `cai.autoStart` defaults to true.
- AC-048.20: Given Windows, when the Studio stops a caid it can reach, then it sends `POST /control/stop` with the session token and does not send `SIGTERM` as the graceful stop. A wrong token gets 401. The path is not an MCP tool.
- AC-048.21: Given a checkout inside the editor, when the Studio starts caid or registers MCP, then the command is the Node binary on PATH and not the editor executable.

## Open questions

The product owner approved this feature on 2026-11-28.

`GET /health` does not exist.
The status item shows reachability.
02 and 06 record that fact.
