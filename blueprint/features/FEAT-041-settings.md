---
id: FEAT-041
title: Native CAI settings
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-12
docs: [02, 06]
source: D50, which replaced the Settings and Workspace views
---

# FEAT-041 · Native CAI settings

## Problem & outcome

The maintainer changes workspace settings in VS Code's own Settings editor, not in a custom Studio view.
caid reads only `workspace.yaml`, so the Studio writes each change there. The CLI, the MCP server and the Studio then see the same values.

## Scope

**In:**

1. Declare the workspace settings as native `cai.*` settings in `studio/package.json`.
2. `CAI: Open settings` and the side panel gear open VS Code Settings filtered to the extension.
3. When a `cai.*` setting changes, offer Save and Show diff, then write it to its key in `workspace.yaml`, keeping comments. A reset removes the key so the engine default applies, which is also the undo.
4. Offer to restart caid after a write.
5. `CAI: Switch workspace` opens a QuickPick with the found workspaces, Open folder, Open `workspace.yaml` and Open CAI settings.
6. `cai.workspace.path` picks the workspace folder when set.

**Out:**

1. A Settings view, a Workspace view or a workspace wizard.
2. Reading `workspace.yaml` back into VS Code settings.
3. Reading `cai.folders.reviews`, `cai.working.extractFromNotes` and `cai.agent.provider` in the engine; they are stored and not read yet. A hand edit to the file stays as it is until that setting changes in VS Code.
4. Creating, archiving or wiping workspaces from the Studio; the CLI runs the workspace lifecycle (01).

## Acceptance criteria

- AC-041.1: Every `cai.*` setting except `cai.autoStart` and `cai.workspace.path` maps to one `workspace.yaml` key. camelCase segments become snake_case, and autonomy classes stay keys of the `autonomy` map.
- AC-041.2: Changing a setting writes its value to `workspace.yaml` only after the person chooses Save, and keeps the file's comments. Show diff opens the current file beside the proposed one.
- AC-041.3: Resetting a setting removes its key, and an empty parent map with it.
- AC-041.4: `cai.autoStart`, `cai.workspace.path` and `studio.highlight_color` never go into `workspace.yaml`.
- AC-041.5: `CAI: Open settings` opens native Settings filtered to `@ext:benvdbergh.cai-studio`.
- AC-041.6: In an untrusted window, nothing is written.

## Decisions

- D50: native settings and a QuickPick replace the Settings and Workspace views. caid applies a saved `workspace.yaml` from its next request; `ports.caid`, `embedding.*` and `backup.*` still take a restart (06 · Configuration).
