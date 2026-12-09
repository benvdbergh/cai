---
id: FEAT-041
title: Settings view
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
docs: [01, 02, 05, 06]
source: Phase 3 task "Settings (including the autonomy matrix and highlight color)" (07 · Phase 3 — Studio v1)
---

# FEAT-041 · Settings view

## Problem & outcome

The maintainer needs one place to read the workspace settings.
The Settings view shows each indexed setting beside the default.
The view shows a diff when a value changes.
The view does not write `workspace.yaml`.

## Scope

**In:**

1. Show the autonomy matrix with the sixteen rows.
2. Show the highlight color control.
3. Show the hosted-provider indicator.
4. Show the indexed settings and the defaults.
5. Show the diff against the fixture yaml text.
6. Show the loading state, the error state, and the empty state.

**Out:**

1. Do not write `workspace.yaml`.
2. Do not add an engine route.
3. Do not edit the settings index.
4. Do not build the Connectors view or the Automations view.

## Acceptance criteria

- AC-041.1: The matrix shows sixteen action classes. Each class shows the default level.
- AC-041.2: The `external.write` level stays blocked. Another level does not become selected.
- AC-041.3: The highlight control shows `theme` by default. A six-digit hex value replaces `theme`.
- AC-041.4: The preview root sets `--cai-highlight` to the highlight value. The value updates when the control changes.
- AC-041.5: The diff lists the old value and the new value. The fixture yaml text stays unchanged. The confirm control does not change the fixture text.
- AC-041.6: The hosted-provider indicator shows when the fixture flag is on. The provider values stay `local` and `none`.
- AC-041.7: The view shows every indexed key. Each key shows a value and a default.
- AC-041.8: The loading fixture shows LoadingState. The error fixture shows ErrorState. The empty fixture shows EmptyState.
- AC-041.9: Discard removes the pending diff. The controls show the fixture values again.
- AC-041.10: An invalid highlight value stays out of the diff. The preview root keeps the last valid value.
- AC-041.11: The merge class does not enable `auto`.
- AC-041.12: The view adds an override only with a match key. The view rejects an override that lifts `external.write`.
- AC-041.13: The view reads `ports.caid` from the fixture yaml text. The default stays `7421`.
- AC-041.14: The view text uses American spelling.
- AC-041.15: The view shows the six Settings regions from the canvas.

## Open questions

- No route writes `workspace.yaml` after the diff. A later task names the write call.
- 01 states no numeric default for `health.weights.*`.
- The index omits `backup.dir`, `backup.keep`, `backup.daily`, `embedding.query_prefix`, and `embedding.document_prefix`.
- The canvas uses short class ids and a nested override path. The view follows FEAT-006.
- Gap G4 does not set the empty-state copy. The copy in this spec is a proposal.
- 07 names 23 health checks. 01 lists 21 checks. This view follows 01.
- 01 and 07 do not list this spec yet.
