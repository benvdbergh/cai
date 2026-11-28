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
02 · Accessibility asks for a keyboard path, a screen reader name, and tint contrast.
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
- Do not change a view, except for the fixture rules in behaviour 32. Each view task wires these states.
- Validation diagnostics stay as 02 · States specifies them.
- Viewpoint errors stay inline on save, as 02 · States specifies.
- A model with no domains and no types is valid. Do not show an error for that model.
- Do not close gap G4 in this change.
- Do not change `studio.highlight_color`. The setting stays in 02 · Settings.
- Other error codes have no Studio copy yet. See Open questions.

## Behavior

1. Call `emptyViewContent` for a view with no items.
2. Pass that title and that detail to `EmptyState`.
3. Show one button when `actionLabel` has text.
4. Run `onAction` when the user activates that button.
5. Do not show a button when `actionLabel` is absent or blank.
6. Call `caidUnreachableContent` when the Studio cannot reach caid.
7. Pass that title and that detail to `ErrorState`.
8. Call `invalidModelContent` when caid refuses an invalid model.
9. Pass the first model error into `invalidModelContent`.
10. Show Try again when `onRetry` is set.
11. Do not show Try again when `onRetry` is absent.
12. Run `onRetry` when the user activates Try again.
13. Call `longRunningContent` for a long-running task.
14. Pass that label to `LoadingState`.
15. Give `LoadingState` the role from `statusRole`.
16. Set `aria-live` to polite on `LoadingState`.
17. Set `aria-busy` to true on `LoadingState`.
18. Build each button name with `buttonName`.
19. Join the action and the title in that name.
20. Do not remove the focus outline.
21. Draw the focus outline with `var(--cai-highlight, var(--vscode-focusBorder))`.
22. Draw the button border with `var(--cai-highlight, var(--vscode-focusBorder))`.
23. Use a button element for each action.
24. Tab moves focus to that button.
25. Enter activates the button.
26. Space activates the button.
27. Do not copy the prototype palette.
28. Do not set a hex color in these states.
29. Use a VS Code theme variable for the text, the surface, and the button.
30. Use American spelling in every string.
31. Show the state title as a heading.
32. Show a sample label above fixture rows. Do not show fixture rows with a live label. When a live call fails, show the error and not the fixture.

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

## Review notes

- **Deep C4 review (Nov 28, 2026).** Behaviour 32 follows points 34 and 36 of `architecture/analysis/28112026_deep-C4-analysis.md`. Graph explorer, front matter, notifications and health do not label their fixture rows yet. 02 § 8 holds the same rule (proposal P7, accepted).
