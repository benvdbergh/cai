---
id: FEAT-060
title: Proposals as proposed copies; confidence as strength
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-15
docs: [00, 01, 03, 05, 07]
source: Product owner request and decisions, Dec 15, 2026 (project thread "Rethink edge confidence mechanics")
---

# FEAT-060 · Proposals as proposed copies; confidence as strength

## Problem & outcome

An edge's confidence does three jobs today: how sure the proposer was, whether the edge waits for review (below `confidence.trusted`), and, once accepted, a flat 1 (D49). Evidence can only raise it, and an edge below `confidence.floor` is never created. None of this says what the product owner means by confidence: how strong and established a relation is in the organization, from "two topics mentioned together in a meeting note" to "organization-wide practice, modeled to EA conventions". New evidence should be able to raise or lower it, and accepting a suggestion should apply what was suggested.

Outcome: confidence means strength only. Every suggestion, for a new item or a change to an existing one, is a proposed node or edge in the graph that holds the full new set of properties. Accepting applies those properties, whatever the confidence; rejecting deletes the proposal. Weak knowledge is kept, and the thresholds become filters.

## Scope

**In:**

- Confidence as strength: any value from 0 to 1 can be stored; nothing is refused or dropped for being weak. `confidence.floor` and `confidence.trusted` become default filters for views and queries, not gates on creation or review.
- A review state on core nodes and edges: current or proposed. A proposed item names the original it would change, if any.
- Proposals for a new node or edge, and for a change to any property of an existing node or edge (confidence as an absolute value, relation, ends, state, title, summary, typed properties).
- Accept: a proposal for a new item becomes current. A change to a node, or to an edge whose relation and ends stay the same, is written onto the original, which keeps its ID; the proposal is removed. A change to an edge's relation or an end closes the original (supersede) and makes the proposed edge current.
- Reject: the proposal is deleted. No record of the rejection is kept.
- Edit before accept: one operation that changes a proposal's properties with the catalog check, and replaces it with a new proposal when the relation or an end changes. The proposal keeps its evidence and records the editor.
- Default reads (search, get node, traversal, impact, health, expectations, explorer, viewpoints) leave proposals out unless asked for them. The review queue lists proposals with the original's values beside them.
- Agent writes: whether an agent's write is applied or proposed follows the autonomy level of its action class, not its confidence.
- MCP: agents can propose a change to an existing node or edge.

**Out:**

- The Studio edit UI for proposals (its own spec, from the Review UI thread). The review panel's before-and-after display beyond dropping "accept makes confidence 1".
- The confidence rubric for agents: it ships as an agent skill; how skills are published is open.
- A history of property changes on nodes and edges.
- Migrating edges already accepted at 1: they are re-rated by hand through MCP, as proposals.
- Working-layer items and node classification confidence (domain and type), which keep their current meaning.

## Acceptance criteria

- AC-060.1: Given a core edge proposed at a confidence below `confidence.floor`, when it is written, then it is stored as a proposal at that confidence, not dropped.
- AC-060.2: Given a current edge at 0.9, when an agent proposes the same edge at 0.85 with new evidence, then a proposal at 0.85 is stored that names the current edge, and the current edge stays at 0.9.
- AC-060.3: Given that proposal, when a person accepts it, then the original edge has confidence 0.85 and the new evidence, keeps its ID, and no proposal remains.
- AC-060.4: Given a proposal for a new edge at 0.3, when a person accepts it, then the edge is current at 0.3.
- AC-060.5: Given a proposal that changes a current edge's relation or one of its ends, when a person accepts it, then the original edge is closed with a `valid_to` and the proposed edge is current.
- AC-060.6: Given a proposal that changes a node's title or a typed property, when a person accepts it, then the node has the new values and the same ID.
- AC-060.7: Given any proposal, when a person rejects it, then it no longer exists and the original is unchanged.
- AC-060.8: Given a proposed edge, when a person changes its confidence or state, then the proposal holds the new values, its evidence is unchanged, and it records who edited it.
- AC-060.9: Given a proposed edge, when a person changes its relation or an end to one the catalog does not allow, then the change is refused and the proposal is unchanged; to one it allows, then the proposal has the new relation or end.
- AC-060.10: Given proposed nodes and edges, when search, get node, traversal, impact, health or the explorer run without asking for proposals, then no proposal is returned or counted.
- AC-060.11: Given proposals for new items and for changes, when the review queue is listed, then each change shows the original's values beside the proposed ones.
- AC-060.12: Given current edges at 0.3 and 0.8, when impact runs with its default minimum, then only the 0.8 edge is followed; with a minimum of 0, both are.
- AC-060.13: Given an agent's edge write and `core.write` set to `auto`, when the edge is written at any confidence, then it is current; set to `propose`, then it is a proposal.
- AC-060.14: Given an agent on MCP, when it proposes a new confidence for an existing edge with evidence, then the review queue lists the change.

## Blueprint changes (made with the build)

- 00 principle 6 "Confidence over gates": confidence says how established an item is; weak items are kept and filtered, not refused.
- 00 principles 7 ("Core items are retired, not deleted") and 9 ("undone after"): a proposal is not yet a core item, so rejecting one deletes it and cannot be undone. Both principles keep holding for current items.
- 03 § Confidence, § Columns (an edge's status and how confirmed it is) and § Front matter (a rejected proposal blocks automated revival).
- 01: default visibility, the review queue, agent guidance ("set confidence honestly (never inflate it to skip review)") and the autonomy table.
- 07: D53 replaces D49. D18's rule that a rejected proposal stays rejected no longer holds for automated proposals.
- FEAT-010 (AC-010.2, .3, .5, .12), FEAT-027 (AC-027.1, .4, .8) and FEAT-059 (AC-059.2, .6, .7) describe the old rules; their criteria are revised when this is built.

## Notes from the build

- Proposed edges and nodes carry status `proposed`; a change names its original in `proposes`. Default reads leave them out.
- Automated pipelines (ingest, extraction routing, promotion) that write a core edge below `confidence.trusted`, or below a current edge's confidence, store a proposal. Their confidence is the classifier's certainty, so the threshold still decides there.
- `core.write` and `edge.supersede` default to `propose` for agents, so an agent's core write waits in the queue unless the workspace sets another level.
- On its first start after the upgrade, caid marks each current edge that waited in the old review queue (below `confidence.trusted`, never accepted) as a proposal, once.
- MCP: `propose_change` proposes new values for a current node or edge; `edit_proposal` edits a proposal (FEAT-061 uses it).

## Open questions

- **Repeat proposals.** Rejected proposals are deleted, so an agent can propose the same thing again. The agent skill tells agents to check the graph and the queue first. Should the engine also keep a small record of rejections?
- **Bulk accept.** It accepts above a chosen confidence today. With confidence as strength, should bulk accept filter by proposer, kind or evidence instead?
- **Concurrent proposals.** Two proposals for the same original: accepting one leaves the other proposing values against an original that has changed. Show it as stale, or remove it?
