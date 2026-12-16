---
id: FEAT-054
title: Graph explorer layouts and display
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-11
docs: [02]
source: Graph explorer design review, Dec 11, 2026 (design/studio/CAI Studio.html)
---

# FEAT-054 · Graph explorer layouts and display

## Problem & outcome

A 3D force layout shows clusters, but nodes hide each other and domains blur together. The user switches to a layout that suits the question.
Builds on FEAT-045.

## Scope

**In:**

- Layouts: 3D force; domain layers (one plane per domain, in the model's domain order, labeled); 2D.
- Color by domain, by state or by low confidence, with a legend.
- Labels automatic, all or off.
- A spread control.

**Out:**

- Moving nodes by hand, and keeping positions.
- Layouts that viewpoints already offer (tree, matrix, heatmap).

## Acceptance criteria

- AC-054.1: Given the domain layers layout, when it renders, then each domain's nodes share one labeled plane.
- AC-054.2: Given a model with any number of domains, when domain layers renders, then there is one plane per shown domain.
- AC-054.3: Given the 2D layout, when the user drags, then the view pans and does not rotate.
- AC-054.4: Given a selection, when the layout changes, then the selection and the filters stay.
- AC-054.5: Given a color choice, when it changes, then the legend matches the colors shown.
- AC-054.6: Given automatic labels, when nothing is selected, then only the most connected nodes are labeled.

> **Changed by FEAT-062 (D55).** The layouts and color choices stay, and the 2D layout stays on 3d-force-graph. Colors, shapes and the legend wording come from the shared graph vocabulary.

## Open questions

- **Colors** (D34). The Studio follows the VS Code theme, which has few chart colors for an open number of domains. Default: use the theme's chart colors, repeat them when domains outnumber them, and rely on labels and layers to tell domains apart. The prototype's colors are stand-ins.
