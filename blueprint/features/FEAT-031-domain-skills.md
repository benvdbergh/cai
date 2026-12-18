---
id: FEAT-031
title: CAI agent skill
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-18
docs: [01, 02, 04, 05, 06, 07]
source: Phase 2 task "Domain methods, cross-reference method and generated domain skills" (07); revised on the product owner's request of Dec 17, 2026 to one CAI agent skill; delivered to Claude Code as a plugin (FEAT-076), product owner, Dec 17, 2026
---

# FEAT-031 · CAI agent skill

## Problem & outcome

The first slice of this feature (implemented Dec 9, 2026) generates one skill per domain and an intent-router skill from eleven method files. The files repeat the same rules. Not every company fills every reference domain. Much of the text says how CAI works, not how an agent uses it. Agents now reason well from short guidance, and long skills take the context they need to think.

**Outcome.** `methods/` holds one agent guide: how an agent uses CAI through `cai-mcp`. `cai sync-agents` writes one CAI agent skill from that guide and a short header from the workspace model. The reference domain methods stay as examples for a person or an agent who models a domain. They are not assembled into skills. The skill grants no permissions.

## Scope

**In:**

- **One guide.** Merge `modeling.md`, `from-input-to-model.md`, `cross-references.md` and `intent-router.md` into one guide. It keeps only what an agent does: orient, read, answer, remember, link, propose, model, and keep notes and structure apart (01 § Agent work). It leaves out what `get_model`, the tool descriptions and the autonomy levels already say.
- **Domain methods become examples.** `methods/domains/` stays, with the template. The guide points to it for modeling work only.
- **One skill.** `cai sync-agents` writes one skill file, named `cai`. The header lists the workspace's domains with their roots and the path of each domain overlay that exists. The agent reads an overlay when it works in that domain. Types, relations and expectations come from `get_model`, not the header.
- **Claude Code.** The CAI plugin (FEAT-076) carries the guide as its skill. `cai sync-agents` writes the skill for other agents.
- **Blueprint.** 01 § Domain skills and § Methods, 02 principle 9, 04 (methods row) and 05 § Agent adapters describe one skill instead of domain skills and an intent router.

**Out:**

- Native skill files for agents other than Claude Code. 05 lists them as later work.
- Company facts and company practices. They stay in the workspace model and overlays.
- New MCP tools.

## Acceptance criteria

AC-031.1 to AC-031.4 and AC-031.6 of the first slice are retired; the tests that cover them change with this revision. AC-031.5 stays.

- AC-031.5: Given an invalid model, when the CLI entry runs, then it exits 1 and writes no skill. A missing workspace exits 2. A bad argument exits 2.
- AC-031.7: Given the methods folder, when the files are read, then it holds one agent guide and the domain examples with the template. No method names a company.
- AC-031.8: Given a fictional workspace, when `cai sync-agents` runs, then the output folder holds exactly one skill. The skill holds the guide, the workspace's domains with their roots, and the path of each overlay that exists.
- AC-031.9: Given a workspace with no domains, when `cai sync-agents` runs, then it writes the skill without a domain list.
- AC-031.10: Given a second run after the model or an overlay path changes, when sync runs, then the skill changes, and skill files from an earlier run that are not the skill are removed. An output folder inside `methods/` is refused.
- AC-031.11: Given the operation registry, when the guide is checked, then every MCP tool it names is a registered tool.
- AC-031.12: Given the operation registry, when each MCP tool description is checked, then every tool it names is a registered tool.

## Decided

- **Installation.** Claude Code installs the CAI plugin (FEAT-076). Other agents use `<workspace>/.cai/skills`: `cai sync-agents` writes the skill there as `cai/SKILL.md`, so the user can link that folder as a skills folder.
- **Trial.** The guide takes the trial skill's text, reworked for the new tools (product owner, Dec 17, 2026).

## Open questions

None.
