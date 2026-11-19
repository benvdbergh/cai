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
