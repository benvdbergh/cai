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

## Behavior

1. Read `cai.autoStart` from the IDE settings. Do not store it in `workspace.yaml`.
2. Treat a missing value as true.
3. On activation, resolve the workspace. Walk each open folder and at most 8 parent folders for `workspace.yaml`.
4. Prefer the workspace that contains the active editor. When the active editor is outside every match, use the first match. Leave every other folder open.
5. Do not select a workspace when the open folder is only a parent of that workspace. Select it when the open folder is the workspace or a folder inside it.
6. Do not start caid when the window is untrusted. Do not start caid when `cai.autoStart` is false. Do not start caid when `.state/caid.json` has a live pid for this workspace.
7. Do not start caid when another workspace holds this workspace's caid port. The default port is 7421.
8. Start caid with the existing detached starter. Wait until the session file is live. The wait is at most 60 seconds. Write the log to `.state/logs/caid.log`.
9. In a checkout, start `cli/main.ts` with Node. Outside the editor, use the current executable. Inside the editor, use the Node binary on PATH. Do not use the editor executable. The arguments are `serve` and `--workspace`. The parent of the extension folder is a checkout when it contains `cli/main.ts`.
10. In an installed extension, start `cai serve --workspace <workspace>` when `cai` is on PATH.
11. Starting `cli/main.ts` from a checkout is temporary. A later public package can replace that command. This feature does not add a package registry.
12. Show `CAI: <name> · caid running` or `CAI: <name> · caid unreachable`. Say running only when the pid is alive and `GET /workspace` returns 200.
13. When another workspace holds the port, name that workspace. Do not stop that process.
14. A click on the status item opens Start, Stop, Restart, and Problems. Problems runs `workbench.action.problems.focus`.
15. Start does nothing when this workspace already has a live pid. A second caid on the same workspace still refuses through the database lock.
16. Restart stops caid and starts it again. Use the existing VS Code reload for an extension rebuild. Do not add a Reload Window command.
17. Stop sends a graceful stop and waits up to 5 seconds. On Windows, send `POST /control/stop` to `127.0.0.1` with the session token. Do not use `SIGTERM` for that stop. On other systems, send `SIGTERM`.
18. When the pid is still alive, kill the process. Wait up to 2 seconds. When the pid is gone, delete a leftover `.state/caid.json`. Do not delete the file while the pid is alive. Do not delete the database lock. The next start reclaims a dead lock.
19. Use this folder stops the other caid and starts this workspace. Do not start this workspace when the other pid is still alive.
20. Register MCP for the resolved workspace. Pass `--workspace` for that path. Do not pass the first open folder when it is not that workspace. Do not pass `--no-start`.
21. In a checkout outside the editor, register the current executable and `mcp/main.ts`. Inside the editor, register the Node binary on PATH and `mcp/main.ts`. Do not use the editor executable. In an installed extension, register `cai-mcp`. cai-mcp still starts caid on the first tool call when no session exists.

## Acceptance criteria

- AC-048.1: Given a trusted window, `cai.autoStart` true, and no live pid, when the Studio activates, then it starts caid for the resolved workspace.
- AC-048.2: Given `cai.autoStart` false, when the Studio activates, then it does not start caid.
- AC-048.3: Given a live pid for this workspace, when the Studio activates, then it does not start another caid.
- AC-048.4: Given an untrusted window, when the Studio activates, then it does not start caid.
- AC-048.5: Given one workspace, one other workspace, and a folder that is not a workspace, when the active editor is inside one workspace, then the Studio selects that workspace and leaves the other folders open.
- AC-048.6: Given the active editor outside every workspace, when the Studio resolves a workspace, then it selects the first matching root.
- AC-048.7: Given an open parent of a workspace, when the Studio resolves a workspace, then it does not select that workspace. Given the workspace folder or a folder inside it, then it does.
- AC-048.8: Given a checkout outside the editor, when the Studio starts caid, then the command is the current executable and the arguments are `cli/main.ts`, `serve`, and `--workspace`.
- AC-048.9: Given an installed extension, when the Studio starts caid, then the command is `cai serve` with `--workspace`.
- AC-048.10: Given the status item, when the user selects it, then the actions are Start, Stop, Restart, and Problems.
- AC-048.11: Given Problems, when the user selects it, then the Problems panel receives focus.
- AC-048.12: Given another workspace on port 7421, when the status item refreshes, then it names that workspace and does not stop that caid.
- AC-048.13: Given Use this folder, when the user selects it, then the Studio stops the other caid and starts this workspace. It does not start this workspace when the other pid stays alive.
- AC-048.14: Given a graceful stop that leaves the pid alive, when Stop runs, then the Studio kills the process.
- AC-048.15: Given a dead pid and a leftover session file, when Stop finishes, then the Studio removes `.state/caid.json`.
- AC-048.16: Given a live pid, when Stop has not ended that process, then the Studio does not remove `.state/caid.json`.
- AC-048.17: Given a checkout and a resolved workspace, when the Studio registers MCP, then the command is the current executable plus `mcp/main.ts` and the args contain `--workspace` for that path.
- AC-048.18: Given an installed extension and a resolved workspace, when the Studio registers MCP, then the command is `cai-mcp` and the args are `--workspace` for that path. The args do not contain `--no-start`.
- AC-048.19: Given the extension manifest, when a user has not changed the setting, then `cai.autoStart` defaults to true.
- AC-048.20: Given Windows, when the Studio stops a caid it can reach, then it sends `POST /control/stop` with the session token and does not send `SIGTERM` as the graceful stop. A wrong token gets 401. The path is not an MCP tool.
- AC-048.21: Given a checkout inside the editor, when the Studio starts caid or registers MCP, then the command is the Node binary on PATH and not the editor executable.

## Open questions

The product owner approved this feature on 2026-11-28.

`GET /health` does not exist.
The status item shows reachability.
02 and 06 record that fact.

## Document changes

These edits are in the blueprint.

**05 · HTTP API and MCP tools.** `POST /control/stop` is a Studio route.
The caller sends the session token.
The call runs `caid.stop()`.
The route has no MCP tool.

**06 · Processes and start-up.** The Studio starts caid on IDE start when the window is trusted and `cai.autoStart` is true.
On Windows the Studio stops caid with `POST /control/stop`.
After the pid is gone, the Studio removes a leftover `.state/caid.json`.

**02 · Editor integration.** The status item shows the active workspace and caid reachability.
A click opens Start, Stop, Restart, and Problems.

**01 · Capability overview.** The feature inventory lists FEAT-048 as implemented.
