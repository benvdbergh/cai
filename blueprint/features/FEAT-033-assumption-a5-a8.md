---
id: FEAT-033
title: Assumption A5 and A8 default wiring
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 06, 07]
source: Phase 2 task "Verify assumption A5 and start tuning defaults (A8)" (07)
---

# FEAT-033 · Assumption A5 and A8 default wiring

## Problem & outcome

Phase 2 asks for a check of A5 and a start on A8. A5 says agents run with the vault as their working directory. A8 says the defaults for thresholds, ranking, autonomy levels and promotion are chosen so a real vault can tune them. No real vault was used. This spec records the code. It tunes no number.

Outcome: the record says whether A5 holds. A one-shot ingest applies `ranking.*` from `workspace.yaml`. The spec defaults stay as they are.

## Scope

**In:**

- The record of how `cai`, `cai-mcp` and caid choose a folder.
- The deviation for A5 (DEV-002). DEV-001 already records the Windows stop.
- One wiring fix. One-shot `cai ingest run` passes `ranking.*` into ingest.
- Tests AC-033.1 and AC-033.2.

**Out:**

- A change to a default number.
- The email replay and any real vault.
- `confidence.ambiguity_margin`. No engine code reads it yet. (`health.thresholds.*` is read since FEAT-050.)
- Edits to 07. The integrator pastes the status sentences.

## Acceptance criteria

- AC-033.1: Given a workspace with vault `vault/`, when `findWorkspace` starts in that vault, then it returns the workspace folder. The process working directory stays unchanged. When cai-mcp starts caid, the spawn uses `--workspace` and sets no `cwd`.
- AC-033.2: Given `ranking.core.half_life_days` and `ranking.core.floor` set off the spec defaults, when `cai ingest run` runs with no caid, then the stored note priority follows those keys.

## Open questions

None. Tuning waits for the email replay. This spec changes no default number.
