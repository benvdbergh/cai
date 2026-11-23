---
id: FEAT-006
title: Autonomy-level enforcement and the action log
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 04, 05, 06]
source: Phase 1 task "Autonomy-level enforcement, with one general agent profile (D29, D37)" (07 · Phase 1 — Engine)
---

# FEAT-006 · Autonomy-level enforcement and the action log

## Problem & outcome

01 · Autonomy levels is the single authority on what agents may do by themselves (D4), and 04 says caid enforces it and logs each action. Before the first agent-facing write endpoint exists, the engine needs the gate those endpoints will call.

Outcome: caid reads the autonomy settings from `workspace.yaml` and refuses to start on invalid ones. For any action, a single gate works out the effective level from the defaults, the workspace's settings and its overrides, and the action's confidence and size. It then says whether to execute, queue or refuse the action, and appends the decision to the action log. v1 has one agent profile, `general` (D37).

## Scope

**In:**

- Action class identifiers for the 16 rows of 01 · Autonomy levels, with their default levels.
- Reading `autonomy` from `workspace.yaml`: a level per action class and a list of overrides, each matching any of agent profile, domain, input type and target type. The thresholds the table refers to are read too: `confidence.trusted`, `confidence.auto`, `promotion.auto_confidence` with `promotion.per_type`, and `ingest.bulk_limit`.
- The decision for one action: the effective level and the outcome (`execute`, `queue` or `refuse`), whether it is reported as a notification, and why.
- The action log: one JSON line per decision in `.state/logs/actions.jsonl`, with the level that allowed it.
- caid loads the settings at start-up and holds the gate for the endpoints that later tasks add.

**Out:**

- The review queue and the notifications list that queued and reported actions land in (Phase 2 review queue; notifications). For now the caller gets the outcome; it does not store a proposal.
- The agent-facing endpoints and MCP tools that call the gate (MCP server, node writes, working layer, ingestion).
- Further agent profiles (curator and others) and how a skill declares its profile. They come when a skill needs one (D37). Overrides can already name a profile.
- Reverting logged actions, and the Settings panel's autonomy matrix (Phase 3).

## Behaviour

1. **Action classes.** One identifier per row of 01 · Autonomy levels:

   | Class | 01 row | Default |
   | --- | --- | --- |
   | `notes.edit` | Edit notes in the vault | auto |
   | `nodes.organize` | Create, rename or move nodes and notes (up to the bulk limit) | auto |
   | `core.write` | Agent writes to the core through MCP | auto |
   | `working.write` | Write working-layer nodes and edges | auto |
   | `proposals.queue` | Classify and queue proposals | auto |
   | `ingest.apply` | Apply ingest items without a person deciding | propose |
   | `review.decide` | Decide edges waiting in the review queue | notify |
   | `edge.supersede` | Supersede a core edge | notify at `confidence.trusted` or above, propose below |
   | `working.promote` | Promote a working item to core | propose |
   | `working.merge` | Merge a working node into a core node | propose |
   | `node.retire` | Retire a node | notify |
   | `bulk.change` | Hard-delete nodes, or change more than the bulk limit of files in one action | propose |
   | `model.change` | Model changes | propose |
   | `viewpoint.change` | Create, edit or delete a saved viewpoint | notify |
   | `target.realize` | Realize a target element | propose |
   | `external.write` | External writes of any kind | blocked |

2. **Settings.** `workspace.yaml` may set `autonomy.<class>: <level>` and `autonomy.overrides`, a list of entries with `class`, `level` and at least one of `profile`, `domain`, `input_type` and `target_type`. An unknown class, an unknown level, an override without a match key, or `external.write` set to anything but `blocked` (v1 makes no external writes, 00 · Non-goals) is an invalid workspace config, and caid refuses to start, naming the setting.
3. **Effective level.** For an agent action, the level is taken from the most specific override whose keys all match the action, then from `autonomy.<class>`, then from the default. When two equally specific overrides match, the more restrictive level wins (auto, notify, propose, blocked, from least to most restrictive). The profile is `general` when the caller names none.
4. **Conditions from the table.**
   - A `nodes.organize` or `notes.edit` action touching more files than `ingest.bulk_limit` (default 25) is decided as `bulk.change`.
   - At `auto` or `notify`, a `core.write` of an edge or classification below `confidence.trusted` (0.7) is queued for the review queue.
   - At `auto` or `notify`, an `ingest.apply` below `confidence.auto` (0.85) is queued.
   - At `auto` or `notify`, a `working.promote` below `promotion.auto_confidence` (0.85, or the `promotion.per_type` value for its target type) is queued.
   - `edge.supersede` without a configured level is `notify` at `confidence.trusted` or above and `propose` below.
   - `working.merge` is never applied without a person: `auto` and `notify` count as `propose`.
   - An `ingest.apply`, `working.promote` or `edge.supersede` without a confidence counts as below its threshold. A `core.write` without a confidence (a node, rather than an edge or classification) is not held back by `confidence.trusted`.
5. **Outcome.** `auto` and `notify` execute, and `notify` also marks the action for the notifications list. `propose` queues and `blocked` refuses (05 · Authentication and authorization). An action the user performs in the Studio or with the CLI (`actor: user`) needs no level: it executes and is logged as a user action.
6. **Action log.** Every decision appends one line to `.state/logs/actions.jsonl`. The line holds the time, the actor and profile, the class, the effective level, the outcome, the reason, and the IDs and summary the caller gives. No note contents or secrets are written.

## Acceptance criteria

- AC-006.1: Given a workspace with no `autonomy` settings, when each action class is decided for an agent, then the level and outcome match the defaults in behaviour 1, and `external.write` is refused.
- AC-006.2: Given `autonomy.ingest.apply: auto`, when an agent applies an ingest item at confidence 0.9, then it executes; at 0.6 it is queued; and with `confidence.auto: 0.5`, the 0.6 item executes.
- AC-006.3: Given the defaults, when an agent moves 26 files in one `nodes.organize` action, then it is decided as `bulk.change` and queued; 25 files execute.
- AC-006.4: Given an override for domain `finance` setting `core.write` to `propose`, when an agent writes a core node in `finance`, then it is queued; in another domain it executes.
- AC-006.5: Given two matching overrides, when the action is decided, then the one with more matching keys wins, and between equally specific ones the more restrictive level wins.
- AC-006.6: Given the defaults, when an agent supersedes an edge at confidence 0.8, then it executes with a notification; at 0.5 it is queued.
- AC-006.7: Given `autonomy.working.merge: auto`, when an agent merges a working node, then it is queued.
- AC-006.8: Given `autonomy.external.write: auto`, an unknown action class, an unknown level, or an override without a match key, when caid starts, then it refuses at the workspace step and names the setting.
- AC-006.9: Given an agent write at the defaults below `confidence.trusted`, when it is decided, then it is queued; at or above it, it executes.
- AC-006.10: Given any decision, when it is made, then one line is appended to `.state/logs/actions.jsonl` with the actor, profile, class, level, outcome and reason; a user action is logged with level `user` and executes even where an agent would be refused.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Settings shape.** `autonomy: { <class>: <level>, overrides: [{ class, level, profile?, domain?, input_type?, target_type? }] }` in `workspace.yaml`, with the class identifiers above.
- **Thresholds at `notify`.** 01 states the `confidence.auto` and `promotion.auto_confidence` cut-offs for level `auto`. They apply at `notify` too, since `notify` also acts without a person.
- **Merge "never auto".** Read as never without a person, so `notify` is clamped to `propose` as well as `auto`.
