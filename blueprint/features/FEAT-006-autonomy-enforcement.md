---
id: FEAT-006
title: Autonomy-level enforcement and the action log
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 04, 05, 06]
source: Phase 1 task "Autonomy-level enforcement, with one general agent profile (D29, D37)" (07)
---

# FEAT-006 · Autonomy-level enforcement and the action log

## Problem & outcome

01 is the single authority on what agents may do by themselves (D4), and 04 says caid enforces it and logs each action. Before the first agent-facing write endpoint exists, the engine needs the gate those endpoints will call.

Outcome: caid reads the autonomy settings from `workspace.yaml` and refuses to start on invalid ones. For any action, a single gate works out the effective level from the defaults, the workspace's settings and its overrides, and the action's confidence and size. It then says whether to execute, queue or refuse the action, and appends the decision to the action log. v1 has one agent profile, `general` (D37).

## Scope

**In:**

- Action class identifiers for the 16 rows of 01, with their default levels.
- Reading `autonomy` from `workspace.yaml`: a level per action class and a list of overrides, each matching any of agent profile, domain, input type and target type. The thresholds the table refers to are read too: `confidence.trusted`, `confidence.auto`, `promotion.auto_confidence` with `promotion.per_type`, and `ingest.bulk_limit`.
- The decision for one action: the effective level and the outcome (`execute`, `queue` or `refuse`), whether it is reported as a notification, and why.
- The action log: one JSON line per decision in `.state/logs/actions.jsonl`, with the level that allowed it.
- caid loads the settings at start-up and holds the gate for the endpoints that later tasks add.

**Out:**

- The review queue and the notifications list that queued and reported actions land in (Phase 2 review queue; notifications). For now the caller gets the outcome; it does not store a proposal.
- The agent-facing endpoints and MCP tools that call the gate (MCP server, node writes, working layer, ingestion).
- Further agent profiles (curator and others) and how a skill declares its profile. They come when a skill needs one (D37). Overrides can already name a profile.
- Reverting logged actions, and the Settings panel's autonomy matrix (Phase 3).

## Acceptance criteria

- AC-006.1: Given a workspace with no `autonomy` settings, when each action class is decided for an agent, then the level and outcome match the defaults in 01, and `external.write` is refused.
- AC-006.2: Given `autonomy.ingest.apply: auto`, when an agent applies an ingest item at confidence 0.9, then it executes; at 0.6 it is queued; and with `confidence.auto: 0.5`, the 0.6 item executes.
- AC-006.3: Given the defaults, when an agent moves 26 files in one `nodes.organize` action, then it is decided as `bulk.change` and queued; 25 files execute.
- AC-006.4: Given an override for domain `finance` setting `core.write` to `propose`, when an agent writes a core node in `finance`, then it is queued; in another domain it executes.
- AC-006.5: Given two matching overrides, when the action is decided, then the one with more matching keys wins, and between equally specific ones the more restrictive level wins.
- AC-006.6: Given the defaults, when an agent supersedes an edge at confidence 0.8, then it executes with a notification; at 0.5 it is queued.
- AC-006.7: Given `autonomy.working.merge: auto`, when an agent merges a working node, then it is queued.
- AC-006.8: Given `autonomy.external.write: auto`, an unknown action class, an unknown level, or an override without a match key, when caid starts, then it refuses at the workspace step and names the setting.
- AC-006.9: Given an agent write at the defaults below `confidence.trusted`, when it is decided, then it is queued; at or above it, it executes.
- AC-006.10: Given any decision, when it is made, then one line is appended to `.state/logs/actions.jsonl` with the actor, profile, class, level, outcome and reason; a user action is logged with level `user` and executes even where an agent would be refused.

> **Changed by FEAT-070 (D60).** Autonomy no longer depends on confidence (D60). `confidence.auto` and `promotion.auto_confidence` stop gating core writes, and `edge.supersede` loses "notify at 0.7 or above" (line 24, AC-006.2, AC-006.6, AC-006.9). At `auto`, `ingest.apply` keeps a score cut under `classifier.auto_apply_score` and applies only placement and classification.
