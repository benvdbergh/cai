---
id: FEAT-031
title: Domain methods and generated domain skills
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 03, 04, 05]
source: Phase 2 task "Domain methods, cross-reference method and generated domain skills" (07 · Phase 2 — Model and ingest)
---

# FEAT-031 · Domain methods and generated domain skills

## Problem & outcome

Agents need one skill per domain. The engine ships the method. The workspace ships the company facts. `cai sync-agents` assembles the skill.

Outcome: generic methods live in `methods/`. A run writes one domain skill per domain and one intent-router skill. The skills are build output. They grant no permissions.

## Scope

**In:**

- Add `methods/modeling.md`, `methods/from-input-to-model.md`, `methods/cross-references.md` and `methods/intent-router.md`.
- Add one method in `methods/domains/` for each reference domain in 03 · Domains.
- Add `methods/domains/template.md` for a domain the workspace invents.
- Assemble each skill in `engine/skills/sync-agents.ts` from the method, the overlay and a header.
- Read the header from `domains.yaml`, `types.yaml`, `relations.yaml` and `expectations.yaml`.
- Call the generator from `cli/sync-agents.ts`. Tests call that entry.

**Out:**

- Do not change the `cai` dispatcher.
- Do not generate Claude Code, Cursor or MCP adapter files.
- Do not edit 01, 05 or 07.
- Do not add a company model or a company fact.
- Do not copy text from a vault skill.

## Behaviour

1. The reference methods are `strategy-and-governance`, `customers-and-markets`, `portfolio`, `processes`, `organization`, `data-and-information` and `systems-and-applications`.
2. The cross-reference method has the eight steps in 01 · Cross-reference procedure.
3. A domain skill has the eight sections in 01 · Domain skills.
4. The skill ends with this sentence. For any link to another domain, the agent follows the cross-reference procedure.
5. The skill says that it is data, not authority. It grants no permissions.
6. Use the `method` file when that file exists. Otherwise use `methods/domains/<id>.md` when that file exists. Otherwise use the template.
7. A missing named method uses the template. The skill says that the named file is missing.
8. Use the `overlay` path when it is set. Otherwise use `model/domains/<id>.md` when that file exists.
9. The header states the root and the hub. It states the hierarchy and the levels. It states each type, its prefix, its template and its placement. It states each cross-domain relation and each expectation.
10. Each cross-domain relation has a one-line reading from its vocabulary term.
11. The intent router picks the domain first. For a stakeholder question, it looks for a viewpoint. It names no company.
12. The default output folder is `<workspace>/.cai/skills`. `--out` chooses another folder.
13. The output folder must not sit inside `methods/`.
14. A later run overwrites a skill. The run deletes a skill whose domain left the model.
15. An invalid model writes no skill. The CLI exits 1. A usage error exits 2.

## Acceptance criteria

- AC-031.1: Given the methods folder, when the files are read, then the four root methods and the seven domain methods exist. The template exists. The cross-reference method has eight steps. No method names a fixture company.
- AC-031.2: Given a fictional workspace, when sync runs, then each domain skill has the eight sections. The skill includes the header facts. It includes the overlay when one exists. It includes the authority sentence. It ends with the cross-reference sentence.
- AC-031.3: Given a method file, when sync runs, then the skill uses that method. An id with a matching file uses that file. A domain with no file uses the template. A missing method name uses the template.
- AC-031.4: Given that workspace, when sync runs, then the intent router picks the domain first. It looks for a viewpoint. It lists the domain ids. It does not name the workspace company. A workspace with no domains writes only the intent router.
- AC-031.5: Given an invalid model, when the CLI entry runs, then it exits 1 and writes no skill. A missing workspace exits 2. A bad argument exits 2.
- AC-031.6: Given a second run after an overlay edit, when sync runs, then the skill text changes. A removed domain loses its skill file. An output folder inside `methods/` is refused.

## Open questions

The defaults below stand until the product owner decides otherwise.

- **Output folder.** Skills go to `<workspace>/.cai/skills` unless `--out` is set. The folder is not git-ignored in this slice.
- **Dispatcher.** `cli/commands.ts` still reports `sync-agents` as not available. Wire it in a later change.
- **Adapters.** 05 also names Claude Code, Cursor and MCP registration files. This slice does not write them.

## Integrator sentences

This change does not edit 01, 05 or 07. Paste the sentences below.

### 01

Add FEAT-031 to the C10 group in the feature-spec paragraph. Put it after FEAT-006. Paste this text.

`, FEAT-031 Domain methods, the cross-reference method and generated domain skills (proposed)`

### 05

Add these sentences under Agent adapters and hooks:

> Domain skills and the intent-router skill are assembled by `engine/skills/sync-agents.ts`.
> The parts are the method, the workspace overlay and a header.
> The header comes from `domains.yaml`, `types.yaml`, `relations.yaml` and `expectations.yaml`.
> `cli/sync-agents.ts` is the entry that tests call.
> The dispatcher does not call that entry yet.
> This slice does not generate Claude Code, Cursor or other MCP adapter files.

### 07

Replace the open task line with this line.

> - [x] Domain methods, cross-reference method and generated domain skills (FEAT-031, proposed; methods in methods/, generator in engine/skills/sync-agents.ts, CLI entry in cli/sync-agents.ts; the cai dispatcher is unchanged)

Add this change-log line.

> - **Nov 24, 2026.** FEAT-031 adds generic domain methods, the cross-reference method and generated domain skills. The cai dispatcher is unchanged. Phase 2 stays not started.
