---
id: FEAT-072
title: Retire an edge and change a note link's role by proposal
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-17
docs: [01, 02, 03, 05]
source: "Product owner, Dec 17, 2026: CAI MCP gap analysis"
---

# FEAT-072 · Retire an edge and change a note link's role by proposal

## Problem & outcome

A fact can stop holding with no successor. FEAT-010 left "retiring an edge is a separate action" open, so an agent or a person has no way to close an edge. The role of a note link (primary or supporting) changes only when someone edits the note's front matter. That edit bypasses the review queue, and the 01 autonomy table contradicts itself about it.

**Outcome.** An agent or a person proposes that a core edge stops holding (a retire), or that a note link changes its role. A person decides in the review queue. Accepting updates the graph, and caid writes the note's front matter. An agent changes a note link through the graph, never in the file (D62).

## Scope

**In:**

1. `propose_change` on a current core edge accepts `retire: true`, with evidence and a rationale. It queues a retire proposal.
2. Accepting a retire proposal closes the edge with `valid_to` and adds no successor.
3. Rejecting a retire proposal keeps it as rejected.
4. `propose_change` and `edit_proposal` on a DESCRIBES edge accept `role` (`primary` or `supporting`).
5. `set_edges` accepts `role` on a DESCRIBES edge from a note.
6. caid writes the front matter when a note-link change applies.
7. The review queue and the Studio item panel show a retire and a role change.

**Out:**

- Retiring a working edge.
- Editing the role in the Studio edit form. The form shows the role read-only.
- A retire with a successor. That is a change of end.
- Hard delete.
- Retiring an entity. That is `retire_node`.

## Acceptance criteria

- AC-072.1: Given a current core edge, when an agent calls `propose_change` with `retire: true` and evidence, then a retire proposal waits in the review queue, the edge stays current, and the item names the edge it retires.
- AC-072.2: Given `retire: true` with any other value, on a node, or on an edge that is not current, when it is sent, then it is refused (`400 bad-param`, or `409 conflict` for an edge that is not current) and nothing is written. For a node, the message names `retire_node`.
- AC-072.3: Given a retire proposal, when a person accepts it, then the edge gets a `valid_to` and no successor, it keeps its earlier versions, and default reads leave it out.
- AC-072.4: Given a retire proposal, when a person rejects it, then it is kept as rejected and the edge stays current.
- AC-072.5: Given an accepted retire of a note link, when the write ends, then the note's front matter no longer declares the entity, and the response reports the removal.
- AC-072.6: Given a current note link, when `role` is proposed, then a role proposal waits in review. Accepting it writes the role onto the original edge, which keeps its ID, and keeps the replaced version as superseded.
- AC-072.7: Given an accepted role change, when the write ends, then the entity ID moves between `entity_id` and `related_entity_ids`, and the front matter declares it once.
- AC-072.8: Given a note that has a current primary link, or an entity that has a current primary note, when a primary role is proposed for another link, then it is refused with `409 conflict` that names the current primary link. Accepting re-checks this; a refused accept leaves the item open.
- AC-072.9: Given `role` on an edge that is not DESCRIBES, when it is sent, then it is refused with `400 bad-param`.
- AC-072.10: Given `set_edges` with a DESCRIBES edge from a note and a role, at the default `core.write` level, then a proposal with that role waits in review. With no role, the link is supporting.
- AC-072.11: Given `edit_proposal` with a new role on a DESCRIBES proposal, when it is sent, then the proposal takes the role, and the checks of AC-072.8 apply.
- AC-072.12: Given an open retire or role proposal on a note link, when the note is ingested again, then the proposal stays open.
- AC-072.13: Given a retire proposal in the Studio, when its item panel opens, then the change graph marks the edge as retired with no successor. A role proposal shows the old and the new role.
- AC-072.14: Given a second retire proposal from the same proposer for the same edge, when it is sent, then it replaces the earlier open proposal (as FEAT-060).

## Blueprint changes (made with the build)

- 01 § Review queue, § Agent work (Contract, Cross-reference procedure), § Autonomy levels: the row "Edit notes" and the sentence after the table (D62).
- 03 § Front matter rules, § Lifecycle, § Terminology: retire an edge, note link.
- 05 § Rules for the contract: a bullet for retire and role.
- FEAT-010, Out: the retire of an edge points here.
- 07 § Phase task checklists, Phase 2, and § Decision log, D62.

## Open questions

None blocking. The answers taken in the build:

- **Edits to a retire proposal.** Can `edit_proposal` change a retire proposal? Taken: no. A retire has no values to change, so the edit is refused, and the Studio offers no edit form for it. A person rejects it, or proposes another change.
- **`set_edges` on a link that holds.** What does `set_edges` do with a role for a link that already holds with another role? Taken: it refuses with `409 conflict` and points to `propose_change`, because a role change is a proposal. With no role, the link keeps its role.
- **Primary check on writes that apply.** Does the primary check also run when the note's front matter declares a link? Taken: no. Front matter governs the links in effect (03), and ingest has its own `entity_id` checks. The check runs on proposals, on their edits and on their accept, and on `set_edges`.
- **Retire metadata.** The closed edge records `retired_at`, and it takes the evidence of the retire proposal. The proposal itself is deleted on accept, as for an accepted change that keeps the original's ID.
- **Replaced proposals.** `propose_change` reports the earlier open proposals that it replaced (`replaced`), for a retire and for any other change.
