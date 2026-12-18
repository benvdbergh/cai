---
id: FEAT-073
title: Agent change sets, agent batch review, and proposals by default
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-17
docs: [01, 02, 03, 05]
source: "Product owner, Dec 17, 2026: CAI MCP gap analysis"
---

# FEAT-073 · Agent change sets, agent batch review, and proposals by default

## Problem & outcome

An agent that files many related changes sends one call for each change. A person then reviews loose items with no shared title or reason. A failed call can go unnoticed, so part of the work is lost. Agents can decide review batches through bulk IDs, but no tool description says so, and the queue has no filter by node, proposer or batch. The tools that write directly do not tell an agent when to use them.

**Outcome.** An agent files new nodes, changes and new edges in one call, as one change set. Every item is a proposal, and the set is filed completely or not at all. A person reviews the set as one batch, with its title and rationale. Agents find and decide batches through MCP under `review.decide` (D63). Proposals are the default agent write path. The tools that write directly say to use them only when the user asks (D64).

## Scope

**In:**

1. A new call and MCP tool `propose_change_set` takes a title, a rationale, optional shared evidence, a list of `nodes`, a list of `changes` and a list of new `edges`.
   - A new node has a local `ref` (unique in the set), `type`, `title`, and optional `summary`, `state`, `confidence`, `props` and `evidence`.
   - A change is `target` plus `values`, as in `propose_change`, including `role` and `retire`. It can have its own evidence and rationale.
   - A new edge has `from`, `type`, `to`, `confidence`, `state`, `role` and `evidence`. `from` and `to` can name a new node as `ref:<ref>`.
2. Every item becomes a proposal, whatever the agent's `core.write` level. A new node is a node proposal (FEAT-060).
3. The set is all or nothing, in one transaction.
4. `dry_run` reports each item's outcome and writes nothing.
5. The set is one review run with source kind `agent`, its title and its rationale.
6. Accepting a batch accepts its node proposals before its edge proposals. Rejecting a node proposal also rejects the open edge proposals of its batch that name it.
7. `list_review_items` filters by `node`, `proposer` and `batch`.
8. The `resolve_review_item` description explains bulk IDs.
9. The Studio shows an agent batch.
10. **Proposals by default (D64).** The descriptions of the direct-write tools say to use them only when the user asks, and name the proposal tools.

**Out:**

- Editing a whole set.
- Reverting a set. Reject the batch instead.
- A change of any autonomy default. Q18 in 07 asks about `review.decide` and `node.retire`.

## Acceptance criteria

- AC-073.1: Given a change set with a title, a rationale, 3 changes and 2 new edges, when an agent sends it, then 5 proposals wait in the review queue as one batch with source kind `agent`, the title, the rationale and the proposer.
- AC-073.2: Given an agent whose `core.write` level is auto, when it sends a change set, then every item is still a proposal.
- AC-073.3: Given a change set where one item is refused (an unknown target, a catalog refusal, a retire on a node, an unknown `ref`), when it is sent, then nothing is written. The answer names each refused item by its list and position, with its reason.
- AC-073.4: Given `dry_run: true` and a valid set, when it is sent, then the answer lists each item's outcome, and nothing is written.
- AC-073.5: Given an item whose values equal the item as it is, when the set is sent, then that item is reported unchanged and the other items are filed.
- AC-073.6: Given `review.max_batch_size` 15 and a set of 17 items, when the queue is listed, then the set shows as two batches, parts 1 of 2 and 2 of 2.
- AC-073.7: Given an agent batch, when a person accepts or rejects it, then each open change is decided as its own decision would be, and accepted note links are written back.
- AC-073.8: Given `list_review_items` with `node`, `proposer` or `batch`, when it is called, then it returns only the matching items and only the batches that hold a matching item.
- AC-073.9: Given `resolve_review_item` with id `bulk`, a decision and the IDs of a batch, when the agent's `review.decide` level allows it, then those items are decided in one transaction. At `propose`, the call is queued (D63).
- AC-073.10: Given an agent batch in the Studio, when its panel opens, then it shows "Agent change set", the title and the rationale, and it offers no "open note" action.
- AC-073.11: Given more than 100 items (new nodes count), when the set is sent, then it is refused with `400 bad-param`.
- AC-073.12: Given an item for an edge that already has an open proposal from the same proposer, when the set (or `propose_change`) is sent, then the answer says that the item replaced the earlier proposal.
- AC-073.13: Given a set with 2 new nodes and 3 new edges that name them by `ref`, when it is sent, then 5 proposals wait in one batch, and the answer maps each `ref` to its node ID.
- AC-073.14: Given that batch, when a person accepts it, then the node proposals are accepted before the edge proposals, and all 5 apply.
- AC-073.15: Given an edge proposal whose end is still a node proposal, when a person accepts the edge alone, then it is refused with `409 conflict` that names the node's review item.
- AC-073.16: Given a node proposal from a change set, when a person rejects it, then the open edge proposals of its batch that name it are rejected too.
- AC-073.17: Given the MCP tool list, when the descriptions of `set_edges`, `create_node`, `create_source`, `retire_node`, `promote`, `resolve_review_item`, `decide_ingest_item`, `ingest_apply` and `revert_ingest_batch` are read, then each says to use the tool only when the user asks, and names `propose_change_set` or `propose_change`. The `propose_change_set` description says it is the default way for an agent to change the core.

## Blueprint changes (made with the build)

- 01 § Review queue: an agent change set arrives as a batch; agents filter and decide batches under `review.decide` (D63).
- 01 § Agent work: the contract adds "Propose by default"; the cross-reference procedure files a link as a proposal; the autonomy paragraph states D64.
- 03 § Terminology: "Change set".
- 05: the `propose_change_set` bullet, the review filters and the bulk decision.
- FEAT-069: the agents question is decided (D63).
- 07: the Phase 2 checklist line, D63 and D64.

## Open questions

- **Decided: the limit.** A set holds at most 100 items, new nodes included. The schema limits each list, and caid checks the total.
- **Decided: how a refusal answers.** A set with a refused item answers `409 conflict`. The error details name each refused item as `/<list>/<index>`, with its rule and reason. A dry run answers 200 with the outcome of each item.
- **Decided: refs in changes.** A change cannot target a new node of the set, because a node proposal has no current state to change. Its `from` or `to` can name a new node by `ref`.
- **Decided: bulk accept and pending ends.** A bulk accept that holds an edge whose end is still a node proposal, outside the same decision, skips that edge and reports it as skipped.
- **Decided: filters and batch lists.** The filters choose which batches are shown. A shown batch keeps its full list of items, so that a batch decision covers the whole part.
- **Decided: the reject cascade.** A node rejection also rejects the open edge proposals of the same run that name the node, in every part of a split set. An edge with a rejected end can never apply, so it does not stay open. The cascaded items are returned in the results of the decision. Before the person rejects, the Studio says how many edge proposals go too: the item panel counts them, and the batch panel counts those in other parts.
- **Decided: a change proposal's batch.** A proposal to change an edge belongs to the run that files it. It does not take the batch of the edge that it changes.
