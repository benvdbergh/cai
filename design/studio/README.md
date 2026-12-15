# CAI Studio design canvas

Source files of the "CAI Studio" design canvas (claude.ai Design artifact).

The Studio is the VS Code extension of CAI (→ `blueprint/00-product-core.md` · Terminology). The canvas
illustrates it; the blueprint is the source of truth. Views, navigation, interaction patterns and
appearance are specified in `blueprint/02-ux-design.md`; where the canvas and the blueprint differ,
the blueprint wins. Which canvas items are done or still open is tracked in
`blueprint/07-roadmap.md` · Design status.

Before drawing a new screen or redrawing one, follow *Designing a view* in `blueprint/02-ux-design.md`:
start from the decision the screen serves and an audit of what caid really returns for it, not from the
fields available.

The Graph explorer screen draws its 3D view with a small projection written in the prototype, so it needs no
library. It illustrates the behavior in FEAT-045 and FEAT-051 to FEAT-057, not the rendering.

Mock data uses short IDs such as `AP-0021` for readability. Real core IDs use the `XYZ-a1b2c3d4-e5f6` format from `blueprint/03-domain-data.md` · IDs (D42).

| File | What it is |
| --- | --- |
| `CAI Studio.html` | Studio, interactive prototype: the extension's views drawn inside a mock VS Code window (activity bar, side panel groups, editor tabs and all screens). |
| `VSCode.dc.html` | Extension map: each Studio region and the VS Code API that would implement it. |
| `migration-to-vscode-extension.temp.md` | Temporary extract of the old migration panel from `CAI Studio.html`. |
| `lib/dc-runtime.js` | Canvas runtime. |
| `lib/react.production.min.js` | Canvas runtime. |
| `lib/react-dom.production.min.js` | Canvas runtime. |

**No design system or token files.** The Studio follows the user's VS Code theme through the
editor's theme variables, with one accent setting, `studio.highlight_color` (D34, → 02 · Visual
language and appearance). The colors and fonts hard-coded in the prototype stand in for a dark
theme and are not a palette to implement.

**Mock data.** Domains, types, IDs and notes in the prototype are an example workspace. The engine  
ships no starter model, so none of it is engine content (→ 00 · Scope and boundaries).
