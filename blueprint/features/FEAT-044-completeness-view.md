---
id: FEAT-044
title: Completeness view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [02, 03]
source: Phase 3 Studio task "Completeness view with matrix, slice and gap lenses"
---

# FEAT-044 · Completeness view

## Problem & outcome

The user cannot see whether the model meets its expectations.
The Completeness view shows that health measure in the Studio.
The user sees met expectations, failing nodes, and the baseline gap.

## Scope

**In:**

- The Completeness screen in the Studio.
- The By type lens and the Grouped lens.
- The Matrix lens as a domain health measure.
- The Slice lens in node mode and in question mode.
- The Gap lens with an Unchanged row.
- The bands ok, warn, and fail.
- A jump link on a failing cell.
- Fixture data until caid serves completeness.
- The module `studio/src/views/completeness/View.tsx`.

**Out:**

- A new caid route.
- The viewpoint matrix layout.
- A write to the vault or the graph.
- The Health overview screen.

## Behaviour

1. Open Completeness.
2. Show four counts at the top.
3. Count met expectations, failing nodes, expectations below target, and types with no expectation.
4. Open By type.
5. Show one row for each type in a domain.
6. Show satisfied over total in each expectation cell.
7. Mark each scored cell ok, warn, or fail.
8. Leave a cell empty when the type has no nodes.
9. Open Grouped for an expectation with group_by.
10. Group the rows by the reached node.
11. Put nodes that reach none in the last row.
12. Open Matrix.
13. Use domains as the rows and the columns.
14. Treat Matrix as the domain health measure.
15. Show the hierarchy parent share on the diagonal.
16. Count the roots of a flat domain as populated.
17. Show the cross-domain link share in each other cell.
18. Mark 70 percent or more as ok.
19. Mark 40 percent and below 70 percent as warn.
20. Mark below 40 percent as fail.
21. Put a jump link on each failing cell.
22. Open the failing node from that link.
23. Open Slice in node mode.
24. Trace one start node across domains.
25. Mark the hop where the trace breaks.
26. Open Slice in question mode.
27. Pick a viewpoint that names a question.
28. Show a funnel of the types in that question.
29. Mark the weakest link in the funnel.
30. Offer the question-driven pipeline.
31. Open Gap.
32. List elements to build.
33. List retirement candidates.
34. Show an Unchanged row for baseline elements that stay.
35. Show model-agnostic facts when the model declares no expectations.
36. Show an empty state when the workspace has no domains and no types.
37. Show a loading state while the report loads.
38. Show an error state with Retry when the report fails.
39. Show a proposed stub when the user chooses Create stubs.
40. Keep the stub in the view.
41. Jump to `model/expectations.yaml` when the user chooses that file.
42. Note realization candidates when the user chooses that action.

## Acceptance criteria

- AC-044.1: Given declared expectations, when Completeness opens, then met, failing nodes, below target, and types with no expectation appear.
- AC-044.2: Given the By type lens, when a type has nodes, then each cell shows satisfied over total and a band.
- AC-044.3: Given a type with no nodes, when By type shows that type, then the expectation cell is empty.
- AC-044.4: Given an expectation with group_by, when the user opens Grouped, then the last row lists nodes that reach none.
- AC-044.5: Given the Matrix lens, when the user reads the diagonal, then the cell shows the hierarchy parent share.
- AC-044.6: Given the Matrix lens, when the user reads an off-diagonal cell, then the cell shows the cross-domain link share.
- AC-044.7: Given a failing cell, when the user activates its jump link, then the link names a failing node.
- AC-044.8: Given Slice node mode, when the user picks a start node, then the view marks a broken hop or shows a complete trace.
- AC-044.9: Given Slice question mode, when the user picks a question, then the view marks the weakest link and shows the pipeline button.
- AC-044.10: Given the Gap lens, when the user reads it, then the view shows to build, retirement candidates, and an Unchanged row.
- AC-044.11: Given no declared expectations, when Completeness opens, then the view shows model-agnostic facts.
- AC-044.12: Given no domains and no types, when Completeness opens, then the view shows an empty state.
- AC-044.13: Given a failed load, when Completeness opens, then the view shows an error state with Retry.
- AC-044.14: Given a load in progress, when Completeness opens, then the view shows a loading state.
- AC-044.15: Given a failing expectation, when the user chooses Create stubs, then the view shows a proposed stub.
- AC-044.16: Given Completeness, when the user chooses Open expectations.yaml, then the jump target is model/expectations.yaml.
- AC-044.17: Given the Gap lens, when the user chooses Propose realization candidates, then the view notes the candidates for review.

## Open questions

1. When will caid serve completeness, so this view can leave the fixture?
2. Does Create stubs write a note now, or wait for a later operation?
3. Does the pipeline button start an automation now, or only note the request?
4. Should the capability map and the roadmap list this feature before approval?

Proposed defaults:

1. The view reads fixture data until a completeness operation exists.
2. Create stubs shows the proposal and does not write.
3. The pipeline button notes the request and does not start an automation.
4. Leave 01 and 07 unchanged until the product owner approves this spec.
