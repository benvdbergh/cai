# CLAUDE.md

The product knowledge base lives in `blueprint/`. Load context in three layers.

## Layer 1 — Product constitution (always load)

`blueprint/00-product-core.md`: what the product is, who it's for, why it exists, key principles, goals, terminology, and hard constraints.

## Layer 2 — Product knowledge (load selectively)

Load only the domains relevant to the task, plus the documents they depend on:

- `blueprint/01-product.md`
- `blueprint/02-ux-design.md`
- `blueprint/03-domain-data-model.md`
- `blueprint/04-architecture-technology.md`
- `blueprint/05-interfaces-integrations.md`
- `blueprint/06-deployment-operations.md`

## Layer 3 — Execution context (task-specific)

Current task, implementation plan, relevant code, test requirements, temporary investigation findings, and execution instructions.

Always update `blueprint/07-roadmap-delivery.md` after the task.

<!-- blueprint:start (managed by `blueprint init`; edits inside this block are replaced on upgrade) -->
@AGENTS.md

## Claude Code specifics
- Workflow commands live in `.claude/commands/`: `/wf00-onboard` (fill the blueprint from existing code, once), `/wf01-define-feature`, `/impact-analysis`, `/wf03-architecture-review`, `/wf06-blueprint-sync`, `/wf07-drift-audit`. The GitHub Actions run these same files, so local and CI behaviour match.
- Don't add instructions here that belong to every agent. Put them in `AGENTS.md`.
<!-- blueprint:end -->
