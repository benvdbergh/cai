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

## Behaviour

1. Register one CAI icon on the activity bar.
2. Show five collapsible groups in one side panel webview.
3. Use the group order Workflow, Domains, Explore, Viewpoints, Operate.
4. Open an enabled entry in an editor tab.
5. Reuse the tab when that view id is already open.
6. Do not open a view for a disabled entry.
7. Show Connectors as a disabled entry.
8. Show Automations as a disabled entry.
9. Leave Connectors and Automations for Phase 4.
10. Register the command CAI: Run check.
11. Register the command CAI: Switch workspace.
12. Register the command CAI: Open domain.
13. Register the command CAI: Open settings and show a gear action in the side panel title bar.
14. Open Health overview for Run check.
15. Open a native VS Code QuickPick for Switch workspace with discovered workspaces, Open folder, Open workspace.yaml, and Open CAI settings.
16. Open Domains for Open domain.
17. Open VS Code native Settings filtered to `@ext:cai.cai-studio` for Open settings.
18. Call registerStatusBar during activation.
19. Register cai-mcp in the IDE.
20. Register an empty Problems collection named cai.
21. Serve the preview on 127.0.0.1 port 5190.
22. Select the preview view with the view query.
23. Load `studio/src/views/<id>/View.tsx` with a dynamic import.
24. Do not add view files in this shell.
25. Read shared colors from VS Code theme variables.
26. Use the highlight variable or the focus border as the accent.
27. Give the preview a dark stand-in for those variables.
28. Do not treat the stand-in as the product palette.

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

## Implementation notes

The extension host lives in `studio/src/host/`. The preview lives in `studio/src/preview/`. View modules stay in `studio/src/views/<id>/View.tsx`. This shell does not add those files. Run the shell tests with the studio test script. Run the preview with the studio preview script. The preview URL is `http://127.0.0.1:5190/`. Add a view query to select a view. This task does not update document 01. This task does not update document 07.
