---
id: FEAT-031
title: Domain methods and generated domain skills
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-25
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
- `cli/commands.ts` calls `sync-agents`.

**Out:**

- Do not generate Claude Code, Cursor or MCP adapter files.
- Do not add a company model or a company fact.
- Do not copy text from a vault skill.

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
- **Dispatcher.** `cli/commands.ts` calls `sync-agents`. Adapter files stay out of this slice.
- **Adapters.** 05 also names Claude Code, Cursor and MCP registration files. This slice does not write them.
