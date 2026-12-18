---
id: FEAT-075
title: Agent re-ingest as one review batch, and traversal tools
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-18
docs: [01, 03, 05]
source: "Product owner, Dec 17, 2026: CAI MCP gap analysis"
---

# FEAT-075 · Agent re-ingest as one review batch, and traversal tools

## Problem & outcome

An agent that edits the text of a note has no MCP tool to make CAI read the change. The new text waits until a person or caid's catch-up runs an ingest. An agent that walks the graph calls `get_node` once for each node. The named queries `neighborhood`, `related` and `domain-tree` exist, but they have no tool, and they also return closed edges.

**Outcome.** An agent re-reads the notes that it edited with one call. By default, the graph changes that the re-read finds wait in review as one batch, and only a person's decision applies them. A direct run is possible when the user asks for it and the level allows it. An agent walks the graph with three read-only query tools. They return current edges, with the ID and confidence of each edge.

## Scope

**In:**

1. `ingest.run` gets the MCP tool `run_ingest` and a new autonomy class `ingest.run`. Its default is `propose`.
2. **Batch mode, the default for an agent.** The run reads and indexes the notes. Each note link change that the front matter declares becomes a proposal: a new link, a new entity that `entity_id` names, a retire of a dropped link, and a role change (FEAT-072). All proposals of one run carry one review run, with source kind `agent_ingest`.
3. **The batch waits for a person.** A later ingest, by a person or by caid's catch-up, does not apply an open proposal of the batch, and does not revive a rejected one.
4. **Direct mode.** With `direct: true` and `ingest.run` at `notify` or `auto`, the run writes as a person's ingest does. The tool description says to use `direct` only when the user asks.
5. **Paths.** An optional `paths` list re-reads only the listed vault files. The saved change cursor does not move.
6. **Traversal tools.** The named queries `neighborhood`, `related` and `domain-tree` become the MCP tools `neighborhood`, `related` and `domain_tree`.
7. These queries read current edges only. `neighborhood` and `related` return `edge_id` and `confidence`.

**Out:**

- The rest of G5: node update and hard delete, note rename and move, the event stream, workspace activation.
- A proposal for the archive of a deleted note. A node archive has no proposal form. A batch run reports the deletion, and the next run that a person starts archives the note.
- Any other change to a user's run (Studio, CLI) or to caid's catch-up at start.

## What a batch run writes, and why

The product owner's rule is that an agent proposes graph changes by default. A batch run therefore separates the graph shape from the index of the file.

- **Proposals.** A new note link, a new entity, a link close (a retire) and a role change change the shape of the graph. They wait in the review queue as one batch, so a person accepts or rejects the run in one step (FEAT-069).
- **Direct writes.** The note node (text, path, front matter snapshot), its chunks and vectors, and the title and summary of the entity that the note defines. A new file gets a new note node. These writes mirror the file, so they are a mechanical refresh of the index. They add no link, close no link and create no entity. An agent may already edit notes at `auto` (01), and the entity text follows its defining note (03 · Front matter).
- **Not applied.** The archive of a deleted note, a change that a person rejected, and a change that the edge rules refuse (for example a second primary link). The answer lists each one in `not_applied`, with the reason. The run does not fall back to a direct write.
- **Cursor.** A batch run does not move the change cursor. The next run that a person starts reads the same changes. It applies what the batch run could not propose, such as an archive, and leaves the batch's proposals to review.

A batch run that finds no link change creates no review run.

## Front matter and the review decision

Front matter is authoritative (D18), but a person's review decision is authoritative too. Without a rule, the next ingest would apply an agent's batch with no decision, because it reads the same link keys. A person's run, and caid's catch-up, therefore leave a link difference alone when an open or rejected proposal from an agent's ingest run covers it (03 · Front matter).

When a person rejects a change that an agent's run proposed, the note still declares it, and the graph does not hold it. This feature takes the smallest answer that hides neither side:

1. The rejection stands. No later ingest proposes, applies or revives it (D53).
2. A batch run that reads the note lists it in `not_applied`, with the reason, so the agent sees the disagreement and tells the user. A person's run gives the warning finding `link.rejected`.
3. Nothing edits the note. Rejecting a proposal does not change the front matter, and the review queue writes no file. The Studio says so on the batch's reject action.
4. A person settles it: change the front matter back, or make the change in the graph.

## Known limits

- A person's run, or caid's catch-up, cannot tell who edited a file. When no agent batch covers a link key, it applies the key as declared, also a key that an agent edited by hand. The guide therefore tells agents not to edit link keys (D62).
- A batch run does not archive a deleted note. The next run that a person starts archives it.
- An open proposal for a link keeps its batch. A batch run that finds the same change again does not move it or file a second proposal.
- Moving `primary` from one entity to another in one edit proposes the old link's role change, and refuses the new primary while the old one is current. The answer lists the refusal; the agent proposes it again after the first change is accepted.
- The chunks of a note name the entities that its front matter declares, also those whose link still waits in review.

## Acceptance criteria

- AC-075.1: Given an agent at the default levels and a note whose text and link keys it edited, when it calls `run_ingest`, then the note text is indexed, each new note link waits in the review queue as one batch for the run, and no link applies yet. A new entity that the note's `entity_id` names waits in the same batch.
- AC-075.2: Given `direct: true` and `ingest.run` at `notify`, when an agent calls `run_ingest`, then the link changes apply as in a person's ingest, and the action is logged as `ingest.run` and reported in notifications. At `auto`, it is logged and not reported.
- AC-075.3: Given `paths` with two changed notes and a third changed note that is not listed, when `run_ingest` runs, then only the two listed notes are ingested, and the next change check still ingests the third.
- AC-075.4: Given a listed path outside the vault or in an excluded folder, when it is sent, then it is refused with `400 bad-param`. A listed path that is not a file is reported in the answer, and no note is archived.
- AC-075.5: Given a node with a current edge and a closed edge, when `neighborhood` or `related` is called, then only the current edge's neighbour is returned, with `edge_id` and `confidence`.
- AC-075.6: Given `domain_tree` for a domain, when it is called, then each entity has its parent over current hierarchy edges only.
- AC-075.7: Given cai-mcp, when the tool list is read, then `run_ingest`, `neighborhood`, `related` and `domain_tree` are listed. The three query tools are read-only, and `run_ingest` is not.
- AC-075.8: Given the Studio settings, when they are read, then `cai.autonomy.ingest.run` offers the four levels, and the default is `propose`.
- AC-075.9: Given `direct: true` and `ingest.run` at `propose`, when an agent calls `run_ingest`, then the run files the batch, and the answer says that `ingest.run` does not allow a direct run. At `blocked`, the call is refused, and no ingest runs.
- AC-075.10: Given a batch run that finds no link change, when it ends, then no review run is created.
- AC-075.11: Given a batch run where the front matter dropped a declared link or changed its role, when it ends, then the link stays as it is, and a retire or a role proposal waits in the run's batch. The links of a deleted note, and a declared link that a person rejected, are listed as not applied, with the reason.
- AC-075.12: Given a user's run (Studio or CLI), when it runs, then link changes apply as before.
- AC-075.13: Given an agent's batch with an open and a rejected link proposal, when a person's run or caid's catch-up reads the same notes, then the open proposal stays open in its batch, the rejected one stays rejected, and the run gives the warning finding `link.rejected`.

## Blueprint changes (made with the build)

- 01 § Autonomy levels: a row for an agent's re-read of vault notes, default `propose`.
- 03 § Front matter, rules between front matter and graph: a note link proposal from an agent's ingest run waits for a person.
- 05 § Rules for the contract: agents get tools for traversal and ingest; the claims about tools for notes, domains and automations go; an agent's `run_ingest` at `propose` runs and files a batch.
- 07 § Phase task checklists: the Phase 2 line for this feature.

## Decided

| # | Decision |
| --- | --- |
| Q18 (first plan) | `ingest.run` defaults to `propose` for agents. Agents create proposals, or one review batch, by default. They get direct graph writes when the user asks for them: the user raises `ingest.run` to `notify` or `auto` in the settings, and the agent sets `direct: true`. A user's run (Studio, CLI) is not gated (product owner, 2026-12-17; AC-075.1, AC-075.2, AC-075.8, AC-075.9, AC-075.12) |

- **Agent ingest proposes by default (product owner, Dec 17, 2026).** A run that an agent starts files its graph changes as one review batch. A direct run needs `direct: true` and `ingest.run` at `notify` or `auto`. Agents use it only when the user asks, and only the user raises the level, in the settings. A later ingest leaves the batch to the person's decision. Rejecting a proposal does not change the note. The guide therefore keeps "do not edit link keys" (D62). This replaces the first plan's open question (should an agent-started ingest turn link-key edits into proposals?). D64 states the general rule.
- **Closes and role changes are proposals.** FEAT-072 added retire and role proposals, so a batch run proposes them. Only a note archive and a rejected change stay in the not-applied list.

## Open questions

None.
