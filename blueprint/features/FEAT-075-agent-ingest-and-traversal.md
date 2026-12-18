---
id: FEAT-075
title: Agent re-ingest as one review batch, and traversal tools
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-17
docs: [01, 05]
source: "Product owner, Dec 17, 2026: CAI MCP gap analysis"
---

# FEAT-075 · Agent re-ingest as one review batch, and traversal tools

## Problem & outcome

An agent that edits the text of a note has no MCP tool to make CAI read the change. The new text waits until a person or caid's catch-up runs an ingest. An agent that walks the graph calls `get_node` once for each node. The named queries `neighborhood`, `related` and `domain-tree` exist, but they have no tool, and they also return closed edges.

**Outcome.** An agent re-reads the notes that it edited with one call. By default, the note links that the re-read finds wait in review as one batch. A direct run is possible when the user asks for it and the level allows it. An agent walks the graph with three read-only query tools. They return current edges, with the ID and confidence of each edge.

## Scope

**In:**

1. `ingest.run` gets the MCP tool `run_ingest` and a new autonomy class `ingest.run`. Its default is `propose`.
2. **Batch mode, the default for an agent.** The run reads and indexes the notes. Each declared note link that the graph lacks becomes a link proposal. A new entity that a note's `entity_id` names becomes a node proposal. All proposals of one run carry one review run, with source kind `agent_ingest`.
3. **Direct mode.** With `direct: true` and `ingest.run` at `notify` or `auto`, the run writes as a person's ingest does. The tool description says to use `direct` only when the user asks.
4. **Paths.** An optional `paths` list re-reads only the listed vault files. The saved change cursor does not move.
5. **Traversal tools.** The named queries `neighborhood`, `related` and `domain-tree` become the MCP tools `neighborhood`, `related` and `domain_tree`.
6. These queries read current edges only. `neighborhood` and `related` return `edge_id` and `confidence`.

**Out:**

- The rest of G5: node update and hard delete, note rename and move, the event stream, workspace activation.
- Proposals for a dropped or re-roled link key, and for the archive of a deleted note. There is no retire or role proposal yet (FEAT-072). A batch run leaves such a link as it is and reports it. 07 G6 tracks the follow-up.
- A user's run (Studio, CLI) and caid's catch-up at start. They do not change.

## What a batch run writes, and why

The product owner's rule is that an agent proposes graph changes by default. A batch run therefore separates the graph shape from the index of the file.

- **Proposals.** A new note link and a new entity change the shape of the graph. They wait in the review queue as one batch, so a person accepts or rejects the run in one step (FEAT-069).
- **Direct writes.** The note node (text, path, front matter snapshot), its chunks and vectors, and the title and summary of the entity that the note defines. A new file gets a new note node. These writes mirror the file, so they are a mechanical refresh of the index. They add no link and remove no link, and they create no entity. An agent may already edit notes at `auto` (01), and the entity text follows its defining note (03 · Front matter).
- **Not applied.** A dropped link, a changed role, the archive of a deleted note, and a link that a person rejected. The answer lists each one in `not_applied`, with the reason. There is no proposal form for a close or a role change yet, so the run does not fall back to a direct write.
- **Cursor.** A batch run does not move the change cursor. The next run that a person starts reads the same changes, and applies what the batch run left. Front matter is authoritative for that run (D18).

A batch run that finds no link change creates no review run.

## Rejected link proposals

Front matter is authoritative (D18), but a person's rejection is a decision too. When a person rejects a link that an agent's run proposed, the note still declares the key, and the graph does not hold the link. This feature takes the smallest answer that hides neither side:

1. The rejection stands. A later batch run does not propose the link again (D53: only a person revives a rejected link).
2. Each batch run that reads the note lists the link in `not_applied`, with the reason, so the agent sees the disagreement and tells the user.
3. Nothing edits the note. Rejecting a proposal does not remove its key from the front matter, and the review queue writes no file. The Studio says so on the batch's reject action.
4. A person settles it: remove the key from the note, or make the link.

Today, a person's run also leaves a declared link as it is while a rejected copy of it is open. The FEAT-013 write-back amendment may change how a person's run treats these links. This feature does not depend on it.

## Known limits

- A person's run, or caid's catch-up, cannot tell who edited a file. It applies the declared links of every changed note, also the link keys that an agent edited, unless a proposal for that link is open or rejected. The guide therefore tells agents not to edit link keys (D62).
- A batch run does not archive a deleted note, close a dropped link or change a role. The next run that a person starts applies them.
- An open proposal from an earlier run keeps its batch. A batch run that finds it again does not move it.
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
- AC-075.11: Given a batch run where the front matter dropped a declared link or changed its role, when it ends, then the link stays as it is, and the answer lists it as not applied, with the reason. The same holds for the links of a deleted note, and for a declared link that a person rejected.
- AC-075.12: Given a user's run (Studio or CLI), when it runs, then link changes apply as before.

## Blueprint changes (made with the build)

- 01 § Autonomy levels: a row for an agent's re-read of vault notes, default `propose`.
- 05 § Rules for the contract: agents get tools for traversal and ingest; the claims about tools for notes, domains and automations go.
- 07 § Phase task checklists: the Phase 2 line for this feature.

## Decided

| # | Decision |
| --- | --- |
| Q18 (first plan) | `ingest.run` defaults to `propose` for agents. Agents create proposals, or one review batch, by default. They get direct graph writes when the user asks for them: the user raises `ingest.run` to `notify` or `auto` in the settings, and the agent sets `direct: true`. A user's run (Studio, CLI) is not gated (product owner, 2026-12-17; AC-075.1, AC-075.2, AC-075.8, AC-075.9, AC-075.12) |

- **Agent ingest proposes by default (product owner, Dec 17, 2026).** A run that an agent starts files its new note links and new entities as one review batch. A direct run needs `direct: true` and `ingest.run` at `notify` or `auto`. Agents use it only when the user asks, and only the user raises the level, in the settings. Limits: front matter stays authoritative, so a later run by a person, or caid's catch-up, still applies the declared links of the notes it reads. Rejecting a link proposal does not remove its key from the note. The guide therefore keeps "do not edit link keys" (D62). This replaces the first plan's open question (should an agent-started ingest turn link-key edits into proposals?). D64 states the general rule.

## Open questions

- **Closes and role changes.** Should a batch run propose a link close and a role change when FEAT-072 adds those proposals? Proposed: yes, and the not-applied list then holds only rejected links (G6).
