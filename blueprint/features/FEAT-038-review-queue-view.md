---
id: FEAT-038
title: Review queue view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-28
docs: [02, 05]
source: Phase 3 task "Review queue view (including model proposals)" (07 · Phase 3 — Studio v1)
---

# FEAT-038 · Review queue view

## Problem & outcome

The Studio needs a screen for the review queue. The queue is a query over the graph (FEAT-027). A person sees each waiting item and sends a decision to caid.

## Scope

**In:** The Review queue screen. One chip for each queue kind. A diff before a write. One accept label for each kind. Open the note. Bulk-accept above a chosen confidence. Fixture data when caid is down.

**Out:** A second queue store. A new caid route. A change to FEAT-027. Ignore. The Notifications list. A subscription to server-sent events.

## Behaviour

1. Load the list with GET /review.
2. Send one decision with POST /review/{id}/decide.
3. Show an edge, an unlinked note, an unclassified note, and an ambiguous classification.
4. Show a promotion, a merge, a model proposal, and a realization candidate.
5. Sort the open items by confidence.
6. Show the open count beside the title.
7. Filter the list with one chip for each kind.
8. Mark a cross-domain edge on the row.
9. Show a diff before a write.
10. Write an accepted edge to the graph.
11. Do not write front matter for an edge.
12. Set the accepted edge confidence to 1.
13. Label a normal edge Accept edge.
14. Label a successor edge Accept and retire old edge.
15. Label a promotion Promote to core.
16. Label a merge Merge nodes.
17. Label a realization Confirm realization.
18. Label a model proposal Apply.
19. Show the model-file diff before Apply.
20. Call POST /model/apply when the proposal has an id.
21. Call confirm after a successful apply.
22. Keep a held proposal in the queue.
23. Do not send confirm for a held proposal.
24. Hide confirm for an unlinked note.
25. Hide reject for an unlinked note.
26. Label an unlinked note Reassign.
27. Label an unclassified note Classify.
28. Label an ambiguous note Assign domain.
29. Send reassign with the chosen domain.
30. Write that domain on the note.
31. Do not link the note from this screen.
32. Show Open the note when the item has a path. The host opens the note only when its real path is inside the vault root. The host warns and opens nothing for another path.
33. Show the confidence choices 0.80, 0.85, and 0.90.
34. Start the chosen confidence at 0.85.
35. Label the bulk action with the chosen confidence and the qualifying count.
36. Send id bulk and decision confirm with min_confidence set to that choice.
37. Leave a note out of that bulk confirm.
38. Leave a model proposal out of that bulk confirm.
39. Leave a lower item in the list.
40. Show fixture data when caid does not answer.
41. Use a core id of the form XYZ-a1b2c3d4-e5f6 in that fixture.
42. Show a loading state while the list loads.
43. Show an empty state when the queue has no items.
44. Show an error state when caid returns an error.
45. Use American spelling on each label.
46. Place the list and the detail side by side.
47. Give the detail about half of the width.
48. Keep a minimum width so the chips stay readable.
49. Put a space between a chip name and its count.
50. Label an ambiguous item Classification.
51. Label a successor edge row Supersede.

## Acceptance criteria

- AC-038.1: Given caid is down, when the view opens, then each review kind is listed with a core id of the form XYZ-a1b2c3d4-e5f6.
- AC-038.2: Given a model proposal, when the user selects it, then the view shows a model-file diff and the label Apply.
- AC-038.3: Given an edge, when the user selects it, then the label is Accept edge.
- AC-038.4: Given that same edge, when the diff is shown, then the diff says the write goes to the graph.
- AC-038.5: Given that same edge, when the diff is shown, then the diff says front matter stays unchanged.
- AC-038.6: Given a successor edge, when the user selects it, then the label is Accept and retire old edge.
- AC-038.7: Given a promotion, a merge, and a realization, when each is selected, then the labels are Promote to core, Merge nodes, and Confirm realization.
- AC-038.8: Given an unlinked note, when the user selects it, then Open the note is shown and confirm and reject are absent.
- AC-038.9: Given an ambiguous note, when the user assigns a domain, then the view sends reassign with that domain.
- AC-038.10: Given items above and below the chosen confidence, when the user accepts all above that confidence, then bulk confirm uses that threshold and the lower item stays.
- AC-038.11: Given a model proposal id, when the user applies it, then the view calls model apply and then confirm.
- AC-038.12: Given a held model proposal, when the user applies it, then the item stays and confirm is not sent.
- AC-038.13: Given an empty queue, when the view opens, then the empty state is shown.
- AC-038.14: Given an error from caid, when the view opens, then the error state is shown and the fixture list stays hidden.
- AC-038.15: Given a list that has not returned, when the view opens, then the loading state is shown.

## Open questions

- **Session token.** The browser preview cannot read `.state/caid.json`. caid sends no CORS headers. The preview shows fixtures until a host supplies the call. The Studio host forwards each call to the session in `.state/caid.json`. The token stays in the extension host.
- **Threshold.** GET /workspace does not return `confidence.trusted`. The Trusted band uses 0.7. The bulk control offers 0.80, 0.85, and 0.90. The screen starts at 0.85.
- **Detail fields.** GET /review does not return a domain, a type, a layer, or an author. The screen shows those facts only when the proposal carries them.
- **Edit.** No review call stores a new type, folder, or link. Edit stays inactive.
- **Model files.** FEAT-027 confirm applies the stored proposal. A second apply of an applied proposal keeps the version (FEAT-022 behaviour 16). This screen calls POST /model/apply first, so it can show a held proposal before confirm.
- **Events.** GET /events is not in the operation registry. This screen does not subscribe.
- **Bulk kinds.** The engine confirms an edge, a promotion, a merge, and a realization. A note and a model proposal stay for inspection.

## Review notes

- **Deep C4 review (Nov 28, 2026).** The *Model files* note follows point 4 of `architecture/analysis/28112026_deep-C4-analysis.md`. The engine does not keep the version on a second apply yet.
