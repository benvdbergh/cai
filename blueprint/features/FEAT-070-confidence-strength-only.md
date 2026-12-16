---
id: FEAT-070
title: Confidence means strength only; thresholds belong to views
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [00, 01, 03, 05, 07]
source: Product owner comments of Dec 16, 2026 after an audit of how confidence is documented and used (project thread "Confidence system investigation")
---

# FEAT-070 · Confidence means strength only; thresholds belong to views

## Problem & outcome

FEAT-060 (D53) made confidence mean strength for core edges and entities. The code still uses the same column for three other jobs:

- **An existence flag.** Notes, front matter links (DESCRIBES), entities made from a note's `entity_id`, and `create_node` without a value get confidence 1. Edges accepted under D49 also hold 1. That 1 only says that the item exists.
- **Classifier certainty.** Bulk apply, promotion and extraction routing write a classifier score as the item's confidence. The score is also a gate. An automated edge below `confidence.trusted` becomes a proposal, a promotion below `confidence.floor` is refused, and a catalog finding is a warning or an error by confidence.
- **Global thresholds.** `confidence.floor` and `confidence.trusted` decide what impact follows, what search flags, what the explorer colours, what expectations count and what the health check reports.

**Outcome.** Graph confidence has one meaning:

- On an edge, it is how strongly the relation holds in the organization.
- On an entity, it is how relevant the entity is to the organization.
- A note or a source has no confidence of its own. Its relations carry the meaning (FEAT-071).

Status alone says if an item exists or waits for review. There is no rubric. An agent or a person sets the value from evidence, and the values settle with use. Each view or query sets its own threshold as a filter.

**Product owner decisions (Dec 16, 2026), proposed as D60:**

- Confidence is never an existence flag of 0 or 1.
- The graph has no separate field for classifier certainty. An automated proposal can carry its estimate as the proposed strength. A person sees the value and can edit it before accepting. A certainty on the proposal itself can come later.
- No rubric defines the values.
- The low-confidence health check stays. Read it as "how well the organization is modelled". A low score can come from thin evidence or from how the organization works.
- Nothing is accepted automatically until automations are built. A person accepts one change, a batch or a filtered set (FEAT-069).
- When an edge is replaced, the new edge names the edge it replaced. The version history stays on the old edge.

## Scope

**In:**

- **Unrated.** A core edge or entity can have no confidence, which means that nobody rated it yet. Front matter links and entities made from a note's `entity_id` start unrated. `create_node` and `set_edges` without a confidence store an unrated item.
- **No confidence on notes and sources.** New notes and sources store none. A one-time migration clears the confidence of existing notes and sources. It also clears the engine's default 1 on DESCRIBES edges and on entities that ingest made. A value that a person or an agent set stays.
- **Pipeline scores only in proposals.** Ingest, bulk apply, extraction routing, promotion and relation mapping put a classifier score into the graph only as the confidence of a proposal. A pipeline's core edge write is always a proposal, whatever its score. A front matter link that a person declared applies as today, unrated.
- **No confidence gates on writes.** Promotion does not refuse a low value. A catalog finding is always an error. The classifier keeps its own score thresholds for its decisions: whether to propose a type, whether an item is ambiguous, and whether to make a promotion candidate.
- **Settings.** `confidence.floor` and `confidence.trusted` stop being graph rules. The classifier and ingest thresholds move to settings whose names say they are classifier scores. A `workspace.yaml` with the old keys still loads, and the settings report tells where each key moved.
- **Thresholds per view and query.** These consumers each take their own minimum confidence, with a default in settings:
  - impact
  - the search flag
  - the explorer's low-confidence colour
  - the low-confidence health check
  - expectations

  A viewpoint can store a minimum confidence, for all relations or for each relation. By default, expectations count every current, accepted edge.
- **Back link on replacement.** An accepted change of relation or end can close an edge, and so can the successor of a cardinality-one edge. In both cases the new edge names the edge it replaced, and the old edge still names the new one. Earlier versions stay with the old edge.
- **Studio and MCP.** The detail panels and edge cards show an unrated item as "Not rated". The explorer does not treat a missing confidence as 1. The descriptions of settings and MCP tools say "strength" or "relevance", and they explain that confidence can be left out.

**Out:**

- A rubric for confidence values.
- A certainty value on proposals.
- Automated acceptance. It comes with automations in Phase 4.
- Re-rating edges that were accepted at 1 under D49. FEAT-060 does this by hand.
- Confidence in search ranking.
- Typed relations for notes and sources (FEAT-071).
- A view that browses version history.

## Acceptance criteria

- AC-070.1: Given a note ingested from the vault, when it is read, then it has no confidence.
- AC-070.2: Given a note with `entity_id` for a new entity, when it is ingested, then the entity and its DESCRIBES link are current and unrated.
- AC-070.3: Given an existing workspace, when caid first starts after the upgrade, then notes, sources, and the engine's default 1 on DESCRIBES links and ingest-made entities are unrated. An edge that a person set at 0.6 keeps 0.6.
- AC-070.4: Given `set_edges` or `create_node` without a confidence, when the item is written, then it is unrated.
- AC-070.5: Given extraction routing that proposes a core edge at a score of 0.9, when it is written, then it is a proposal at 0.9, not a current edge.
- AC-070.6: Given a bulk apply that creates an entity at a type score of 0.8, when it is applied, then the entity is unrated.
- AC-070.7: Given a promotion at confidence 0.2, when a person confirms it, then the core node is created at 0.2.
- AC-070.8: Given an edge that the catalog does not allow, when it is written at any confidence or with none, then it is refused as an error.
- AC-070.9: Given a `workspace.yaml` with `confidence.floor` and `confidence.trusted`, when caid loads it, then it starts, and the settings report names the setting that replaces each key.
- AC-070.10: Given current edges at 0.3 and 0.8 and an unrated edge, when impact runs with its default minimum set to 0.5, then only the 0.8 edge is followed. With a minimum of 0, all three edges are followed.
- AC-070.11: Given an expectation without a minimum and a matching current edge at 0.2, when the expectations run, then the edge counts.
- AC-070.12: Given a viewpoint with a minimum confidence of 0.6 on one relation, when it runs, then edges of that relation below 0.6 or unrated are left out, and other relations are unchanged.
- AC-070.13: Given edges at 0.3, at 0.9 and unrated, when the low-confidence health check runs at its default minimum, then the 0.3 edge and the unrated edge are problems.
- AC-070.14: Given an accepted proposal that changes an edge's end, when it is applied, then the new edge names the old edge, the old edge names the new edge, and the old edge keeps its earlier versions.
- AC-070.15: Given an unrated edge in the shared detail panel, when it opens, then the confidence reads "Not rated".

## Blueprint changes (made with the build)

- 00 principle 6: confidence is strength on an edge and relevance on an entity. A classification score is not graph confidence.
- 03:
  - § Confidence.
  - § Relations: "warnings when doubtful and errors when confident" goes.
  - § Cross-domain references, rule 5.
  - § Expectations: "only current, confident, unrejected edges count" changes.
  - § Columns: an unrated item.
- 01: default visibility, health checks, the autonomy table and the agent guidance on confidence.
- 07: D60 joins the decision log.
- FEAT-010, FEAT-024, FEAT-049 and FEAT-060 get notes for the criteria that this feature changes.

## Open questions

- **Unrated in filters.** Proposed default: a minimum above 0 leaves unrated items out, and search does not flag them. Is this right, or should unrated items always show?
- **Default minimums.** Should each view start at the current 0.7, or at 0? Proposed: 0.7 for impact and the health check, and 0 elsewhere.
- **Old keys.** How long does caid keep reading `confidence.floor` and `confidence.trusted`? Proposed: until the next minor version.
- **Primary links.** Should a primary DESCRIBES link also start unrated? Proposed: yes, because no rubric sets a start value.
