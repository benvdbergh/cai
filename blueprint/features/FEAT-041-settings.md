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

## Behavior

Use American spelling in every label.
The view matches the six Settings regions in the Studio canvas.
The blueprint wins when the canvas differs.

1. Use the class ids that FEAT-006 stores in `workspace.yaml`.
2. Show the sixteen action classes from the autonomy table.
3. Show the default level beside each class.
4. Do not lift `external.write` in v1.
5. Do not offer `auto` for a merge into a core node.
6. Set the highlight default to `theme`.
7. Let a six-digit hex value override `theme`.
8. Set `--cai-highlight` on the preview root to the control value.
9. Show the hosted-provider indicator when the fixture flag is on.
10. Keep the provider defaults at `local` and `none`.
11. Show each indexed key with the value and the default.
12. Read the current value from the fixture yaml text.
13. Show the diff for each changed value.
14. Do not write `workspace.yaml` from this view.
15. Show LoadingState, ErrorState, or EmptyState for that fixture state.

The canvas regions are Appearance, Autonomy matrix, Search ranking, Thresholds and behavior, Domains and vocabulary, and the diff.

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

## Settings on screen

The table lists each key in the settings index.
The default comes from the owner document.
`health.thresholds.*` expands to the twenty-one checks in 01 · Health checks.
`schedules.*` lists the automation triggers in 01 · Automations.
`health.weights.*` has no numeric default in 01.

| Key | Default |
| --- | --- |
| `connectors.vault.root` | `vault/` |
| `excluded_folders` | `none` |
| `folders.inbox` | `["TO BE SORTED"]` |
| `ingest.watch_folders` | `["TO BE SORTED"]` |
| `folders.reviews` | `reviews` |
| `confidence.trusted` | `0.7` |
| `confidence.floor` | `0.4` |
| `confidence.ambiguity_margin` | `0.1` |
| `confidence.auto` | `0.85` |
| `autonomy.notes.edit` | `auto` |
| `autonomy.nodes.organize` | `auto` |
| `autonomy.core.write` | `auto` |
| `autonomy.working.write` | `auto` |
| `autonomy.proposals.queue` | `auto` |
| `autonomy.ingest.apply` | `propose` |
| `autonomy.review.decide` | `notify` |
| `autonomy.edge.supersede` | `notify` at confidence 0.7 or above, `propose` below |
| `autonomy.working.promote` | `propose` |
| `autonomy.working.merge` | `propose` (never `auto`) |
| `autonomy.node.retire` | `notify` |
| `autonomy.bulk.change` | `propose` |
| `autonomy.model.change` | `propose` |
| `autonomy.viewpoint.change` | `notify` |
| `autonomy.target.realize` | `propose` |
| `autonomy.external.write` | `blocked` |
| `validation.enforced_folders` | `none` |
| `ingest.coverage_target` | `0.95` |
| `ingest.extract` | `[decisions, entities, actions]` |
| `ingest.bulk_limit` | `25` |
| `promotion.min_evidence` | `2` |
| `promotion.min_confidence` | `0.4` |
| `promotion.auto_confidence` | `0.85` |
| `promotion.per_type` | `none` |
| `resolution.merge_threshold` | `0.9` |
| `working.extract_from_notes` | `off` |
| `ranking.core.layer_weight` | `1.0` |
| `ranking.core.half_life_days` | `180` |
| `ranking.core.floor` | `0.7` |
| `ranking.core.use_bonus` | `0.02` |
| `ranking.core.max_bonus` | `0.2` |
| `ranking.working.layer_weight` | `0.6` |
| `ranking.working.half_life_days` | `30` |
| `ranking.working.floor` | `0.1` |
| `ranking.working.use_bonus` | `0.02` |
| `ranking.working.max_bonus` | `0.2` |
| `embedding.provider` | `local` |
| `agent.provider` | `none` |
| `embedding.idle_minutes` | `10` |
| `embedding.dimensions` | `768` |
| `embedding.model` | `nomic-embed-text` |
| `schedules.*` | per automation |
| `ports.caid` | `7421` |
| `ports.embedding` | `11434` |
| `health.thresholds.*` | warn and fail columns in 01 · Health checks |
| `health.weights.*` | no numeric default |
| `studio.highlight_color` | `theme` |

## Open questions

- No route writes `workspace.yaml` after the diff. A later task names the write call.
- 01 states no numeric default for `health.weights.*`.
- The index omits `backup.dir`, `backup.keep`, `backup.daily`, `embedding.query_prefix`, and `embedding.document_prefix`.
- The canvas uses short class ids and a nested override path. The view follows FEAT-006.
- Gap G4 does not set the empty-state copy. The copy in this spec is a proposal.
- 07 names 23 health checks. 01 lists 21 checks. This view follows 01.
- 01 and 07 do not list this spec yet.
