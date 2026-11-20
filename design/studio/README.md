# CAI Studio design canvas

Source files of the "CAI Studio" design canvas (claude.ai Design artifact).

The Studio is the VS Code extension of CAI (→ `blueprint/00-product-core.md` · Terminology). The canvas
illustrates it; the blueprint is the source of truth. Views, navigation, interaction patterns and
appearance are specified in `blueprint/02-ux-design.md`; where the canvas and the blueprint differ,
the blueprint wins. Which canvas items are done or still open is tracked in
`blueprint/07-roadmap.md` · Design status.

Mock data uses short IDs such as `AP-0021` for readability. Real core IDs use the `XYZ-a1b2c3d4-e5f6` format from `blueprint/03-domain-data.md` · IDs (D42).

| File            | What it is                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
|                 |                                                                                                                                                         |
| CAI Studio.html | Studio, interactive prototype: the extension's views drawn inside a mock VS Code window (activity bar, side panel groups, editor tabs and all screens). |
|                 |                                                                                                                                                         |

**No design system or token files.** The Studio follows the user's VS Code theme through the
editor's theme variables, with one accent setting, `studio.highlight_color` (D34, → 02 · Visual
language and appearance). The colors and fonts hard-coded in the prototype stand in for a dark
theme and are not a palette to implement.

**Mock data.** Domains, types, IDs and notes in the prototype are an example workspace. The engine  
ships no starter model, so none of it is engine content (→ 00 · Scope and boundaries).
