# Blueprint

The product's agreed intent: **what** we build and **why**. The code, tests and contracts show what we actually built. The instructions in [`workflows/`](workflows/) let an agent keep the two in line.

| # | Document | Authority |
|---|---|---|
| 00 | [Product Core](00-product-core.md) | Product owner. Agents change it only with the owner's OK. |
| 01 | [Product](01-product.md) | Product management |
| 02 | [UX & Design](02-ux-design.md) | UX / Product |
| 03 | [Domain & Data](03-domain-data.md) | Architecture |
| 04 | [Architecture & Technology](04-architecture.md) | Architecture |
| 05 | [Interfaces & Integrations](05-interfaces.md) | API / Engineering |
| 06 | [Deployment & Operations](06-deployment.md) | Engineering / Operations |
| 07 | [Roadmap & Delivery](07-roadmap.md) | Product management |

Folders that appear when they're first needed:

| Folder | Contains | ID |
|---|---|---|
| `features/` | One spec per feature, with acceptance criteria ([format](workflows/define-feature.md)) | `FEAT-001`, criteria `AC-001.1` |
| `decisions/` | Architecture decision records | `ADR-0001` |
| `deviations/` | Known differences between blueprint and code that the team accepts for now | `DEV-nnn` |
| `prototypes/` | UX prototypes or links to them, named after the feature | `FEAT-001-…` |

## Which document covers what

| Code | Document |
|---|---|
| `schema/model/`, `engine/model/`, `engine/store/`, `engine/graph/`, `engine/working/` | 03 Domain & Data |
| `package.json`, `tsconfig*.json`, module structure, `engine/` mechanisms | 04 Architecture |
| `engine/api/operations.ts`, `engine/api/ops/`, `mcp/`, `cli/`, `connectors/` | 05 Interfaces |
| `methods/`, `engine/skills/`, `plugin/`, `.claude-plugin/` | 05 Interfaces (agent adapters), 01 Product (agent skill) |
| `.github/workflows/`, install, backup, `.state/` layout | 06 Deployment |
| `studio/`, `design/` | 02 UX & Design |
| Ingest, review, health, automations, autonomy behavior | 01 Product |
| A feature's behavior | its spec in `features/`, and 07 Roadmap when it ships |

## Conventions

1. **Front matter** on every document: `id`, `title`, `status`, `owner`, `last_reviewed`.
2. **Status:** `draft → proposed → approved` (`deprecated` when retired). Features also go `in-progress → implemented`. Agents propose; owners approve. A document or feature that is `approved` keeps its requirements until its owner changes them.
3. **IDs are permanent.** Never renumber or reuse them. Every ID you mention should exist.
4. **Describe intent, link to the truth.** Don't copy the schema, the OpenAPI spec or token values into prose. Link to the file and explain what it means.
5. **One term per concept.** Use the terminology in 03.
6. **Cite documents, not sections.** Refer to another document by its number ("see 03"); section names change.

ADR (`decisions/ADR-nnnn-<name>.md`):

```markdown
---
id: ADR-nnnn
title: <decision in a few words>
status: proposed        # proposed → accepted | rejected; later superseded (set superseded_by) or deprecated
date: <yyyy-mm-dd>
---
## Context
## Decision
## Alternatives considered
## Consequences
```

Deviation (`deviations/DEV-nnn-<name>.md`), when the code is meant to differ from the blueprint for now:

```markdown
---
id: DEV-nnn
title: <what differs>
status: open            # open → accepted (intentional) → resolved (code or blueprint changed)
blueprint_ref: <document section or FEAT-nnn>
review_by: <date or milestone>
---
## What the blueprint says
## What the code does
## Why
## Resolution plan
```
