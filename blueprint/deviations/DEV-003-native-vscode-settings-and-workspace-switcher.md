---
id: DEV-003
title: Studio uses native VS Code Settings and QuickPick instead of custom Settings and Workspace views
status: open
blueprint_ref: 02 · Information architecture and navigation; 02 · Settings; 02 · Workspace; 06 · Configuration
review_by: Phase 3
---

## What the blueprint says

Document 02 defines a sixth side panel group named `Configure` with two custom Studio webview tabs: `Settings` (FEAT-041) and `Workspace`. Document 06 lists the workspace configuration keys in `workspace.yaml` and maps them to the Settings panel.

## What the code does

CAI Studio removes `studio/src/views/settings/` and `studio/src/views/workspace/` and removes the `Configure` group from the side panel. The side panel keeps five groups: `Workflow`, `Domains`, `Explore`, `Viewpoints`, and `Operate`.

1. `studio/package.json` exposes all configurable CAI settings in `contributes.configuration` across six native VS Code categories (`CAI Studio`, `CAI: Workspace & Folders`, `CAI: Confidence & Ranking`, `CAI: Autonomy`, `CAI: Ingest, Promotion & Working Layer`, `CAI: Providers & Ports`), while keeping `studio.highlight_color` and `cai.autoStart` unchanged.
2. `studio/package.json` adds `cai.openSettings` (`CAI: Open settings`) and a `$(settings-gear)` button in `menus["view/title"]` for `cai.views`. Running the command opens VS Code Settings filtered to `@ext:cai.cai-studio`.
3. `cai.switchWorkspace` (`CAI: Switch workspace`), triggered from the Command Palette or the sidebar workspace switcher card, opens a native VS Code `QuickPick` showing discovered/open workspaces, `Open folder...`, `Open workspace.yaml`, and `Open CAI settings`.

## Why

Custom webviews duplicated VS Code's native Settings editor and folder switcher, added fixture-only maintenance overhead, and broke native search, keyboard navigation, and theme integration. Using native VS Code configuration and `QuickPick` keeps the Studio thin and consistent with the IDE.

## Resolution plan

Review during Phase 3. Update the approved sections of 02 and 06 if the product owner confirms native VS Code Settings and `QuickPick` as the permanent design, and decide whether `caid` reads VS Code settings overrides or stays strictly on `workspace.yaml`.
