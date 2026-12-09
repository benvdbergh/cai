---
id: FEAT-032
title: Email replay scoring harness
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 07]
source: Phase 2 task "Email replay on the real vault (D43)" (07 · Phase 2 — Model and ingest)
---

# FEAT-032 · Email replay scoring harness

## Problem & outcome

Phase 2 records one email replay on the real vault (D43).
An agent drafts a reply through cai.
The draft cites node ids.
The user compares that draft with the user's own reply.
The score is correct, partly correct, or wrong.
The result stays in the private migration baseline.
The result is not committed.

This repository holds no real mail.
The harness scores a draft that is already in a local file.
The harness does not call an agent.
The first real replay is a private run by the user.
The Phase 2 checkbox stays open.

## Scope

**In:**

- The harness `tools/benchmark/email-replay.ts`.
- The command `npm run benchmark:email-replay`.
- The directory from `CAI_EMAIL_REPLAY_DIR` or from the first path argument.
- The score of each item in `email-replay.json`.
- The file `email-replay-score.json` in that directory only.
- The fictional fixture `tests/fixtures/email-replay/`.
- The gitignore entry `email-replay-score.json`.

**Out:**

- A call to a live agent.
- A read of a vault.
- A run on real mail.
- A commit of a score file.
- Tuning of defaults (A8).
- The Phase 2 exit gate. The first real replay is not recorded.

## Acceptance criteria

- AC-032.1: Given no directory path, when the harness starts, then it prints a short message and writes no file.
- AC-032.2: Given a draft that cites an expected node id and contains the conclusion token, when the harness scores it, then the score is `correct`.
- AC-032.3: Given a draft that cites a node and omits the conclusion token, when the harness scores it, then the score is `partly correct`.
- AC-032.4: Given a draft that cites no node, when the harness scores it, then the score is `wrong`.
- AC-032.5: Given a conclusion token and no expected node id, when the harness scores the draft, then the score is `wrong`.
- AC-032.6: Given a valid input directory, when the harness finishes, then `email-replay-score.json` exists only in that directory.
- AC-032.7: Given a directory with no valid `email-replay.json`, when the harness runs, then it writes no score file.

## Open questions

The product owner can change one default. The harness uses that default until then.

- **Any cited node can be partly correct.** The rule scores `partly correct` when any node id is cited and the conclusion token is missing. A stricter rule would require an expected node id. This spec uses the looser rule.
