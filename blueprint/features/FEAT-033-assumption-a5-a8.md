---
id: FEAT-033
title: Assumption A5 and A8 default wiring
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 06, 07]
source: Phase 2 task "Verify assumption A5 and start tuning defaults (A8)" (07 · Phase 2)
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
- `confidence.ambiguity_margin` and `health.thresholds.*`. No engine code reads them yet.
- Edits to 07. The integrator pastes the status sentences.

## Behaviour

1. `findWorkspace` returns the workspace folder. The process working directory stays unchanged. The vault root stays `connectors.vault.root`. The default root is `vault/` under the workspace folder.
2. `cai-mcp` starts caid with `--workspace` set to that folder. The spawn call sets no `cwd`.
3. caid reads thresholds, ranking, autonomy levels and promotion from `workspace.yaml` at start. A missing key keeps the spec default.
4. One-shot `cai ingest run` passes the same `ranking` object that caid uses. A custom `ranking.core` changes the stored priority.
5. A5 does not hold. See DEV-002.

## Evidence

Files read:

- `blueprint/00-product-core.md`
- `blueprint/07-roadmap.md` section 8
- `blueprint/06-deployment.md` sections 6 and 14
- `blueprint/01-product.md` sections 12.4 and 16
- `blueprint/03-domain-data.md` sections 17, 20 and 24
- `cli/main.ts`, `cli/commands.ts`, `mcp/main.ts`
- `engine/api/client.ts`, `engine/caid/service.ts`
- `engine/search/rank.ts`, `engine/graph/settings.ts`, `engine/autonomy/gate.ts`
- `engine/ingest/ingest.ts`, `connectors/vault/config.ts`

A5 does not hold. Quote: `findWorkspace` in `engine/api/client.ts` returns the workspace folder. `CaidClient.start` in the same file spawns `cai serve --workspace` and sets no `cwd`. `readVaultConfig` in `connectors/vault/config.ts` resolves `connectors.vault.root` (default `vault/`) from that folder.

A8 wiring. These readers take a missing key from the spec default and take a present key from `workspace.yaml`.

| Group | Reader | caid path |
| --- | --- | --- |
| Thresholds `confidence.trusted`, `confidence.floor`, `confidence.auto` | `readGraphSettings`, `searchSettingsFrom`, `readAutonomySettings` | `readWorkspace` passes them into search, ingest and the gate |
| Ranking `ranking.*` | `searchSettingsFrom` | Search, daily priority and caid ingest |
| Autonomy levels | `readAutonomySettings` | `AutonomyGate` on agent writes |
| Promotion `promotion.*`, `resolution.merge_threshold` | `readGraphSettings`, `readAutonomySettings` | Graph writes and the promote gate |

`cai ingest run` with no caid passed `graph` and omitted `ranking`. Ingest then used `DEFAULT_RANKING`. The fix passes `config.search.ranking`. The numbers are unchanged. The classifier and the health checks are still unbuilt. `confidence.ambiguity_margin` and `health.thresholds.*` wait for that code.

## Acceptance criteria

- AC-033.1: Given a workspace with vault `vault/`, when `findWorkspace` starts in that vault, then it returns the workspace folder. The process working directory stays unchanged. When cai-mcp starts caid, the spawn uses `--workspace` and sets no `cwd`.
- AC-033.2: Given `ranking.core.half_life_days` and `ranking.core.floor` set off the spec defaults, when `cai ingest run` runs with no caid, then the stored note priority follows those keys.

## Open questions

None. Tuning waits for the email replay. This spec changes no default number.
