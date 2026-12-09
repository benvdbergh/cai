---
id: FEAT-034
title: Studio shell
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-09
docs: [02, 04, 05]
source: Phase 3 task "Studio shell" (07 · Phase 3 — Studio v1)
---

# FEAT-034 · Studio shell

## Problem & outcome

The Studio is the VS Code extension. Phase 3 needs a shell before the views. The shell opens each view. Vault logic stays in caid.

## Scope

**In:** The shell registers the activity bar, the side panel, the editor tabs, the commands, the theme classes, the preview, MCP, and the Problems collection.

**Out:** View content stays with the view owners. Phase 4 owns Connectors and Automations. The shell does not read the workspace model. The shell does not meet the Phase 3 exit gate.

## Acceptance criteria

- AC-034.1: Given the extension, when the activity bar opens, then the activity bar shows one CAI icon.
- AC-034.2: Given the side panel, when the webview opens, then the groups are Workflow, Domains, Explore, Viewpoints, and Operate.
- AC-034.3: Given Explore and Operate, when the user reads the entries, then Connectors and Automations are disabled.
- AC-034.4: Given an open tab, when the user opens the same view id, then the shell reveals that tab.
- AC-034.5: Given the preview, when the view query names a view id, then the preview loads that view.
- AC-034.6: Given a primary control, when the shell draws it, then the accent is the highlight variable or the focus border.
- AC-034.7: Given the browser preview, when the page loads, then a dark stand-in supplies the theme variables.
- AC-034.8: Given activation, when the extension starts, then the extension calls registerStatusBar.
- AC-034.9: Given the command CAI: Open settings, when the user runs it, then VS Code opens native Settings filtered to `@ext:cai.cai-studio`.
- AC-034.10: Given the command CAI: Switch workspace, when the user runs it, then VS Code opens a native QuickPick with discovered workspaces and workspace actions.

## Open questions

- The side panel webview reads live workspace, domain, ingest, and review counts from caid when available, and falls back to fixture data when offline.
- The Run check command opens Health overview. The health view runs the check.
- The shell calls an empty registerStatusBar. The status text waits in that module.
- The Viewpoints group offers a Create new viewpoint action and lists viewpoints; clicking opens the Viewpoints editor tab.
- The shell starts the cai-mcp command. Install puts that command on the path.
