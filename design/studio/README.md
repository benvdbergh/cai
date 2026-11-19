# CAI Studio design canvas

Source files of the "CAI Studio" design canvas (claude.ai Design artifact), copied verbatim.

| File | What it is |
| --- | --- |
| `canvas.json` | Canvas index: artboards, their frames, order and pages. |
| `Main.dc.html` | Studio, interactive prototype (the full live demo: shell, sidebar views, tabs and all screens). |
| `VSCode.dc.html` | Migration map from the web app to a VS Code extension. |

Each `.dc.html` file is a Design Component page. It loads `./support.js`, the
canvas runtime that claude.ai serves next to the files, so the files render
inside the Design canvas rather than when opened directly from disk.
