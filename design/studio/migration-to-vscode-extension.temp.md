Temporary extract from the former "Migration to a VS Code extension" panel in CAI Studio.html.

# Migration to a VS Code extension

Migration map

## The Studio shell is already a VS Code layout

Every region of the web app has one VS Code counterpart. The views themselves are plain web pages that talk to the engine over HTTP, so they move into webviews unchanged.

## Region map

| Web app region | VS Code extension | What changes |
| --- | --- | --- |
| Activity bar | `viewsContainers.activitybar`<br>One CAI icon. VS Code supplies Explorer, Search and Source Control. | Remove the bar and the two icons that duplicate built-ins. |
| Sidebar, CAI views | `views + TreeDataProvider`<br>The grouped list becomes a tree view with badges from the engine. | Rows become tree items. Clicking runs a command that opens the tab. |
| Sidebar, vault files | `Built-in Explorer`<br>No code. Optionally hide non-vault folders with files.exclude. | Delete the custom file tree. |
| Editor tabs | `createWebviewPanel`<br>Each view is one webview panel, keyed by view id so it reopens in place. | Delete the tab strip. VS Code draws tabs, close buttons and groups. |
| Notes | `Text editor + custom panel`<br>Markdown opens in the normal editor with a linked-node side panel. | Replace the note preview with the real editor. |
| Status bar | `window.createStatusBarItem`<br>Workspace name and health score, click to open Health overview. | Delete the footer. Keep the data. |
| Title bar search | `commands.registerCommand`<br>CAI: Run check, CAI: Switch workspace and CAI: Open domain. | Delete the mock search box. |
| Domains view | `TreeDataProvider + createWebviewPanel`<br>Seven domain nodes in the CAI tree, plus Relation vocabulary as a sibling of the domain entries; each domain opens a webview with the hierarchy, entities by type and cross-domain links. | Drift markers link to the built-in Explorer to move the folder after an edge change. |
| Viewpoints | `Tree view button + webview panel`<br>A Create new viewpoint button in the sidebar group, above the viewpoints; the Edit query panel is a webview above the viewpoint view. | Save writes model/viewpoints/\<id\>.yaml; Open as YAML uses the normal text editor. |
| Completeness lenses | `createWebviewPanel`<br>Matrix, Slice and Gap join By type and Grouped as lenses of one webview. | Cell clicks run commands that open nodes in the Graph explorer panel. |
| Automations question panel | `Webview + commands`<br>The question-driven pipeline shows its question, target viewpoint and missing evidence in the Automations webview. | Run ingest-for-question is a command palette entry as well as a button. |
| Health checks | `DiagnosticCollection`<br>Errors and warnings appear in the Problems panel and as squiggles in notes. | Keep the Health tab as the summary view. |

## The file browser switch

In both the web app and VS Code the switch is the activity bar: the CAI icon shows the CAI views and the Explorer icon shows the vault tree. There is no second toggle in the sidebar, so the web app already behaves the way the extension will.

Notes opened from either side use the normal text editor. The graph node linked to the note shows in a side panel contributed by the extension, so the Markdown stays editable with all of VS Code's tooling.

## Design rules that keep the move cheap

- Views read their data only from the engine API and the event stream, never from the page they sit in.
- Colors come from theme variables, so webviews follow the user's VS Code theme.
- Tabs never hold state the engine does not know about, so closing and reopening a tab loses nothing.
- Problems, status bar and command palette entries are plain data from the health endpoint, with no UI of their own in the web app beyond a mock.
