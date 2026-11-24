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

## Behaviour

1. Read the directory from the first path argument. When the argument is absent, read `CAI_EMAIL_REPLAY_DIR`.
2. When neither value is set, print a short message and exit. Do not write a file.
3. Read `email-replay.json` in that directory. The value is a JSON array. An empty array writes three zero counts.
4. Require each item to have `id`, `email`, `userResponse`, `draft`, `citedNodeIds`, `expectedNodeIds`, and `conclusionToken`.
5. Do not send `email`. Do not open a vault. Do not read `email` or `userResponse` for the score.
6. Apply the score rule below to `draft`, `citedNodeIds`, `expectedNodeIds`, and `conclusionToken`.
7. Write `email-replay-score.json` in the same directory. Store each `id`, its score, and the three counts. Do not store the email, the draft, or the user response.
8. When the directory is missing, the input file is missing, or an item is invalid, print a short message and exit. Do not write a file.

### Score rule

Compare each node id as an exact string.
Ignore an empty string.
Treat `conclusionToken` as a case-sensitive substring of `draft`.
An empty `conclusionToken` does not match.

1. The draft cites an expected node when one cited id equals one expected id.
2. The draft cites a node when `citedNodeIds` has one non-empty id.
3. The draft has the conclusion when `draft` contains `conclusionToken`.
4. Set the score to `correct` when step 1 and step 3 are both true.
5. Set the score to `partly correct` when step 2 is true and step 3 is false.
6. Set the score to `wrong` in every other case.

A conclusion without an expected node id scores `wrong`.
A draft that cites only an unexpected node and misses the conclusion scores `partly correct`.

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

## Delivery note

Do not mark the Phase 2 checkbox done.
The harness exists.
The first real replay is not recorded.

Use this sentence in 07:

> The email replay scoring harness exists (FEAT-032, `tools/benchmark/email-replay.ts`); the first real replay is not recorded, so this checkbox stays open.
