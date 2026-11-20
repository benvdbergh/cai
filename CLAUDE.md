# CLAUDE.md

The product knowledge base lives in `blueprint/`. Load context in three layers.

## Layer 1 — Product constitution (always load)

`blueprint/00-product-core.md`: what the product is, who it's for, why it exists, key principles, goals, terminology, and hard constraints.

## Layer 2 — Product knowledge (load selectively)

Load only the domains relevant to the task, plus the documents they depend on:

- `blueprint/01-product.md`
- `blueprint/02-ux-design.md`
- `blueprint/03-domain-data.md`
- `blueprint/04-architecture.md`
- `blueprint/05-interfaces.md`
- `blueprint/06-deployment.md`

## Layer 3 — Execution context (task-specific)

Current task, implementation plan, relevant code, test requirements, temporary investigation findings, and execution instructions.

Always update `blueprint/07-roadmap.md` after the task.

<!-- blueprint:start (managed by `blueprint init`; edits inside this block are replaced on upgrade) -->
@AGENTS.md

## Claude Code specifics
- The workflows are also slash commands: `/blueprint-sync`, `/blueprint-audit`, `/blueprint-review`, `/blueprint-define-feature`, `/blueprint-onboard`. Each one only points to its file in `blueprint/workflows/`.
- To run one on a schedule, create a scheduled task with the prompt "Follow `blueprint/workflows/<name>.md`".
- Don't add instructions here that belong to every agent. Put them in `AGENTS.md`.
<!-- blueprint:end -->
