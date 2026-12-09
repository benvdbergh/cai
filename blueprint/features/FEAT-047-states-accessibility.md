---
id: FEAT-047
title: States and accessibility
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [02]
source: 'Phase 3 task "Design and build empty, error and loading states and accessibility criteria (G4)" (07 · Phase 3 — Studio v1)'
---

# FEAT-047 · States and accessibility

## Problem & outcome

The Studio has no shared empty state, error state, or loading state.
02 · States leaves four cases open.
The four cases are an empty view, an unreachable caid, an invalid model, and a long-running task.
02 · States asks for a keyboard path, a screen reader name, and tint contrast.
Gap G4 tracks these missing states.
This feature gives every view one empty state, one error state, and one loading state.
A screen reader can read each button name and each status.

## Scope

**In:**

- `studio/src/ui/states.tsx` shows the empty state, the error state, and the loading state.
- `studio/src/ui/a11y.ts` builds the button name and the status role.
- The four cases use fixed copy.
- The focus outline uses `var(--cai-highlight, var(--vscode-focusBorder))`.
- `studio/src/ui/states.test.tsx` checks the acceptance criteria.

**Out:**

- Health bands stay in `theme.css`. Do not set a band color here.
- Do not change a view, except for labeling fixture rows as sample data. Each view task wires these states.
- Validation diagnostics stay as 02 · States specifies them.
- Viewpoint errors stay inline on save, as 02 · States specifies.
- A model with no domains and no types is valid. Do not show an error for that model.
- Do not close gap G4 in this change.
- Do not change `studio.highlight_color`. The setting stays in 02 · Views.
- Other error codes have no Studio copy yet. See Open questions.

## Acceptance criteria

- AC-047.1: Given an empty view, when EmptyState shows with no action, then the title and the detail show and no button shows.
- AC-047.2: Given an empty view with an action, when the user activates the button, then onAction runs once.
- AC-047.3: Given an unreachable caid, when ErrorState shows that case, then the title and the detail use the unreachable copy.
- AC-047.4: Given an invalid model, when ErrorState shows that case, then the title says caid refused to start and the detail quotes the first model error.
- AC-047.5: Given an error with onRetry, when the user activates Try again, then onRetry runs once.
- AC-047.6: Given a long-running task, when LoadingState shows, then the label is inside a status region.
- AC-047.7: Given a state button, when a screen reader reads it, then the accessible name comes from buttonName and joins the action and the title.
- AC-047.8: Given keyboard focus on a state button, when the button style is read, then the outline uses the highlight variable and the outline stays.
- AC-047.9: Given any shared state, when it shows, then text colors use VS Code theme variables and the markup sets no hex color.
- AC-047.10: Given a blank actionLabel, when EmptyState shows, then no button shows.
- AC-047.11: Given an invalid model with no finding text, when the copy is built, then the detail tells the user to fix the model.
- AC-047.12: Given a long-running task with no task name, when the copy is built, then the label says that the task is still running.

## Open questions

Proposed defaults apply until the product owner decides.

- **Retry after a bad model.** Does Try again start caid? Does Try again open the model file? Default: the view owns `onRetry`. This component only runs that callback.
- **First view.** Which view shows the empty state first? Default: follow Q4. This feature does not choose a view.
- **Other errors.** Which other error codes get Studio copy? Default: only an unreachable caid and an invalid model.
- **Domain tints.** Where does tint contrast live? Default: the bands stay in `theme.css`. These states set no tint.
