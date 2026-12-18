---
id: FEAT-070
title: Confidence means strength only; thresholds belong to views
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-17
docs: [00, 01, 03, 05, 07]
source: Product owner comments of Dec 16, 2026 after an audit of how confidence is documented and used (project thread "Confidence system investigation"), and the blueprint alignment check of Dec 16, 2026
---

# FEAT-070 · Confidence means strength only; thresholds belong to views

## Problem & outcome

FEAT-060 (D53) made confidence mean strength for core edges and entities. The code still uses the same column for three other jobs:

- **An existence flag.** Notes, front matter links (DESCRIBES), entities made from a note's `entity_id`, and `create_node` without a value get confidence 1. Edges accepted under D49 also hold 1. That 1 only says that the item exists.
- **Classifier certainty.** Bulk apply, promotion and extraction routing write a classifier score as the item's confidence. The score is also a gate. An automated edge below `confidence.trusted` becomes a proposal, a promotion below `confidence.floor` is refused, and a catalog finding is a warning or an error by confidence.
- **Global thresholds.** `confidence.floor` and `confidence.trusted` decide what impact follows, what search flags, what the explorer colours, what expectations count and what the health check reports.

**Outcome.** Graph confidence has one meaning:

- On an edge, it is the **strength**: how strongly the relation holds in the organization.
- On an entity, it is the **relevance**: how relevant the entity is to the organization.
- A note or a source has no confidence. This is not "unrated". Its relations carry the meaning (FEAT-071).

Status alone says if an item exists or waits for review. There is no rubric. An agent or a person sets the value from evidence, and the values settle with use. Each view or query sets its own minimum as a filter.

**Product owner decisions (Dec 16, 2026), proposed as D60:**

- Confidence is never an existence flag of 0 or 1.
- The graph has no separate field for classifier certainty. An automated proposal can carry its estimate of an edge's strength as the proposed confidence. A person sees the value and can edit it before accepting. A type score is never written as a node's confidence. A certainty on the proposal itself can come later.
- No rubric defines the values.
- The low-confidence health check stays. Read it as "how well the organization is modelled". A low score can come from thin evidence or from how the organization works.
- No pipeline accepts a proposal until automations are built (Phase 4). A person accepts one change, a batch or a filtered set (FEAT-069).
- When an edge is replaced, the new edge names the edge it replaced. The version history stays on the old edge.
- D60 replaces both confidence parts of D49: "accept sets confidence to 1" (already replaced by D53) and "a promotion below `confidence.floor` is refused".
- Edges that a person accepted at 1 under D49 become unrated in the one-time migration. That 1 only meant "a person accepted it".
- The autonomy levels `auto` and `notify` stay. When a workspace sets them, an agent's own core writes still apply directly. Only the confidence conditions go.
- Pipelines always propose. These are ingest, extraction routing, promotion candidates and relation mapping.
- A new core node starts unrated unless a person or an agent sets a value. This applies to promotion and to bulk apply.

## Scope

**In:**

- **Unrated.** A core edge or an entity can have no confidence. This means that nobody rated it yet. Front matter links and entities made from a note's `entity_id` start unrated. `create_node` and `set_edges` without a confidence store an unrated item.
- **No confidence on notes and sources.** New notes and sources store none. Their detail panels show no confidence row.
- **One-time migration.** On the first start after the upgrade, caid changes existing data:
  - It clears the confidence of notes and sources.
  - It clears an engine default of 1. That is a 1 on a DESCRIBES edge or an entity that ingest wrote, with no proposal or accept history.
  - It clears a 1 on an edge that a person accepted under D49. caid finds these edges by the accept mark and an accept time before proposals kept their own confidence (FEAT-060).
  - A value that a person or an agent wrote stays. So does a value that a person accepted from a proposal.
- **Pipeline scores only in proposals.** A pipeline's core edge write is always a proposal, whatever its score. Its estimate of the strength can be the proposed confidence. A front matter link that a person declared applies as today, unrated. Working edges that a promotion maps to core relations are proposals.
- **New core nodes.** Promotion and bulk apply create a core node unrated, unless a person or an agent sets a value. The proposal shows the classifier score. The score is not written as the node's confidence.
- **No confidence gates on writes.** Promotion does not refuse a low value. A catalog finding is always an error. The classifier keeps its own score thresholds for its decisions: whether to propose a type, whether an item is ambiguous, and whether to make a promotion candidate.
- **Autonomy.** The confidence conditions leave the autonomy gate: `confidence.auto` and `promotion.auto_confidence` stop gating core writes, and `edge.supersede` loses "notify at 0.7 or above". At `auto` or `notify`, an agent's own core write applies directly. `ingest.apply` at `auto` keeps a score threshold under a classifier name. It applies only placement and classification. A core edge that it writes is still a proposal.
- **Settings.** `confidence.floor`, `confidence.trusted`, `confidence.auto` and `confidence.ambiguity_margin` stop being graph rules. The classifier and ingest thresholds move to settings whose names say they are classifier scores. The minimums per view are workspace settings, shown as `cai.*` settings in VS Code like the others (D50, FEAT-041). The Studio settings `cai.confidence.*` get the new names. The autonomy descriptions in the Studio settings drop the confidence wording. A `workspace.yaml` with the old keys still loads, and the settings report tells where each key moved.
- **Minimums per view and query.** These consumers each take their own minimum confidence, with a default in settings:
  - impact
  - the search flag
  - the explorer's low-confidence colour
  - the low-confidence health check
  - expectations
- **Unrated in filters.** One rule applies everywhere:
  - A minimum above 0 leaves unrated items out. This applies to impact, search filters, expectations and viewpoints.
  - Search does not flag an unrated node.
  - The health check counts an unrated core edge or entity as a problem.
  - The FEAT-069 confidence range leaves unrated items out, unless the person also chooses "unrated".
  - The confidence range of a batch ignores unrated items and shows how many are unrated.
- **Expectations.** An expectation can set a confidence minimum under its own key. The key `min` stays a count. By default, expectations count every current, accepted edge, rated or unrated. Expectation paths do not pass through notes or sources.
- **Viewpoints.** A viewpoint scope can store a minimum confidence, for all relations or for each relation. This depends on the viewpoint scope schema (FEAT-037, FEAT-057, both proposed).
- **Back link on replacement.** An accepted change of relation or end can close an edge, and so can the successor of a cardinality-one edge. In both cases the new edge stores `replaces` with the old edge's ID. The old edge keeps `superseded_by` with the new edge's ID. Earlier versions stay with the old edge. `get_node` returns both fields. A review item's `replaces` names the same edge before the accept.
- **Studio and MCP.**
  - The detail panels and edge cards show an unrated entity or core edge as "Not rated".
  - The shared detail panel shows `replaces` and `superseded_by` as links.
  - The FEAT-061 edit form can clear a value back to unrated.
  - The explorer does not treat a missing confidence as 1.
  - The descriptions of settings and MCP tools say "strength" or "relevance", and they explain that confidence can be left out.

**Out:**

- A rubric for confidence values.
- A certainty value on proposals.
- Automated acceptance by a pipeline. It comes with automations in Phase 4.
- Confidence in search ranking.
- Typed relations for notes and sources (FEAT-071).
- A view that browses version history.

## Acceptance criteria

- AC-070.1: Given a note ingested from the vault, when it is read, then it has no confidence, and its detail panel shows no confidence row.
- AC-070.2: Given a note with `entity_id` for a new entity, when it is ingested, then the entity and its DESCRIBES link are current and unrated.
- AC-070.3: Given an existing workspace, when caid first starts after the upgrade, then notes and sources have no confidence, and DESCRIBES links and entities that ingest wrote at 1 are unrated. An edge that a person set at 0.6 keeps 0.6.
- AC-070.4: Given an edge that a person accepted at 1 under D49, and an edge accepted from a proposal at 1 after FEAT-060, when caid first starts after the upgrade, then the first edge is unrated and the second keeps 1.
- AC-070.5: Given `set_edges` or `create_node` without a confidence, when the item is written, then it is unrated.
- AC-070.6: Given extraction routing that proposes a core edge at a score of 0.9, when it is written, then it is a proposal at 0.9, not a current edge.
- AC-070.7: Given a bulk apply that creates an entity at a type score of 0.8, when it is applied, then the entity is unrated, and the proposal showed the score 0.8.
- AC-070.8: Given a promotion proposal with a classifier score of 0.2 and no confidence set, when a person confirms it, then the core node is created and unrated. Given a promotion where the agent set 0.4, then the core node has 0.4.
- AC-070.9: Given a promoted working item with a working edge that maps to a core relation, when the promotion is confirmed, then the core edge is a proposal.
- AC-070.10: Given `core.write` at `auto` for agents, when an agent writes a core edge at 0.3, then the edge is current at 0.3 and the action log names the level `auto`.
- AC-070.11: Given `ingest.apply` at `auto` and an item above the classifier threshold that would also write a core edge, when ingest applies it, then the note is filed and the core edge is a proposal.
- AC-070.12: Given an edge that the catalog does not allow, when it is written at any confidence or with none, then it is refused as an error.
- AC-070.13: Given a `workspace.yaml` with `confidence.floor`, `confidence.trusted` and `confidence.auto`, when caid loads it, then it starts, and the settings report names the setting that replaces each key.
- AC-070.14: Given current edges at 0.3 and 0.8 and an unrated edge, when impact runs with a minimum of 0.5, then only the 0.8 edge is followed. With a minimum of 0, all three edges are followed.
- AC-070.15: Given an unrated core node and a node at 0.2, when search runs with the flag minimum at 0.5, then the 0.2 node is flagged and the unrated node is not. With a minimum confidence filter of 0.1, the unrated node is left out.
- AC-070.16: Given an expectation without a confidence minimum and matching current edges at 0.2 and unrated, when the expectations run, then both edges count. With a confidence minimum of 0.5, neither counts.
- AC-070.17: Given a viewpoint with a minimum confidence of 0.6 on one relation, when it runs, then edges of that relation below 0.6 or unrated are left out, and other relations are unchanged.
- AC-070.18: Given edges at 0.3, at 0.9 and unrated, when the low-confidence health check runs at its default minimum, then the 0.3 edge and the unrated edge are problems.
- AC-070.19: Given review items at 0.4, at 0.8 and unrated, when the person sets the confidence range 0.3 to 1, then the unrated item is not shown. When the person also chooses "unrated", it is shown.
- AC-070.20: Given a batch with changes at 0.4 and 0.8 and two unrated changes, when its row shows, then the range reads 0.4 to 0.8 and the row says that two changes are unrated.
- AC-070.21: Given an accepted proposal that changes an edge's end, when it is applied, then the new edge's `replaces` names the old edge, the old edge's `superseded_by` names the new edge, the old edge keeps its earlier versions, and `get_node` returns both fields.
- AC-070.22: Given an unrated core edge in the shared detail panel, when it opens, then the confidence reads "Not rated".
- AC-070.23: Given a proposal at 0.5 in the edit form, when the person clears the confidence and accepts, then the item is unrated.

## Blueprint changes (made with the build)

- 00 principle 6: confidence is strength on an edge and relevance on an entity. A classification score is not graph confidence.
- 01:
  - § Default visibility: search flags below its minimum, not unrated nodes.
  - § Working memory, Promotion (line 28): the proposal waits in the review queue. Automated promotion comes with automations (Phase 4).
  - § Ingest (line 71): "below the confidence floor" becomes the classifier's type-score setting.
  - § Ingest, Everyday sorting (line 75): "Apply all trusted" gets a new name tied to the classifier score setting, and runs after a confirmation.
  - § Ingest, Where extracted content goes (line 84): a core edge from a pipeline is always a proposal.
  - § Health checks: low-confidence edges at the check's own minimum, unrated counted.
  - § Cross-reference procedure (line 145) and § Autonomy levels: no confidence conditions.
- 03:
  - § Confidence: strength and relevance, unrated, no thresholds as graph rules.
  - § Relations: "warnings when doubtful and errors when confident" goes.
  - § Cross-domain references, rule 5.
  - § Expectations: "only current, confident, unrejected edges count" changes. The confidence minimum key.
  - § Viewpoint definition: the scope gets a minimum confidence.
  - § Columns: an unrated item, and `replaces` and `superseded_by` on an edge.
  - § Lifecycle, "Supersede, don't overwrite": the back link.
  - § Terminology: add "unrated", "strength" (edge confidence) and "relevance" (entity confidence). Rewrite "Supersede" with the back link.
- 05:
  - The minimum parameters of impact, search and expectations.
  - The new setting names.
  - Confidence can be left out or empty on entities and core edges.
  - `replaces` on an edge in `get_node` and review items.
  - The MCP tool descriptions: strength and relevance.
- 07:
  - D60 joins the decision log.
  - D20: the search flag uses a minimum per query.
  - D49: both confidence parts are replaced (D53, D60).
  - § Risks (line 185): "confidence thresholds, bulk accept and per-folder graduation" becomes "review batches, filtered bulk accept and per-folder graduation".
- `deviations/DEV-004` (line 15): the new name of the classifier setting.
- `methods/from-input-to-model.md` (steps 11, 13 and 14, and line 23) and `methods/cross-references.md` (step 4): set the confidence to the strength from the evidence. The autonomy level decides between applied and proposed. Remove "do not raise the confidence to skip review".
- `studio/package.json`: the `cai.confidence.*` settings get the new names. The descriptions of `ingest.apply`, `edge.supersede` and `working.promote` drop the confidence wording.
- Notes "Changed by FEAT-070" in these feature specs:
  - FEAT-006: line 24, AC-006.2, AC-006.6 and AC-006.9.
  - FEAT-008: AC-008.6 and AC-008.11.
  - FEAT-010, FEAT-024, FEAT-049 and FEAT-060: the criteria that this feature changes.
  - FEAT-012: AC-012.8, AC-012.12, AC-012.14 and the D49 text (line 56).
  - FEAT-016: AC-016.7, and `replaces` in the API contract.
  - FEAT-022: model proposals can write the confidence minimum key of an expectation.
  - FEAT-027: AC-027.8.
  - FEAT-035: AC-035.12.
  - FEAT-038: line 48.
  - FEAT-050: the confidence minimum key next to `min` (line 51).
  - FEAT-061: clear a value back to unrated.
  - FEAT-062-graph-vocabulary: AC-062.11.
  - FEAT-063: no confidence row for notes and sources, and the back link.
  - FEAT-069: unrated items in the confidence range and the batch range.

## Open questions

- **Default minimums.** Should each view start at the current 0.7, or at 0? Proposed: 0.7 for impact, the search flag and the health check, and 0 elsewhere. Decided (product owner, Dec 16, 2026): as proposed; the explorer starts at 0.
- **Old keys.** How long does caid keep reading the old `confidence.*` keys? Proposed: until the next minor version.
- **Primary links.** Should a primary DESCRIBES link also start unrated? Proposed: yes, because no rubric sets a start value.
- **AC-070.21.** Since FEAT-074, `get_node` lists the closed edge only with `include_history` (product owner, Dec 17, 2026).
