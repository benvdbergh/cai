# AGENTS.md

Shared instructions for everyone who works in this repository: Claude Code, Cursor, Copilot, Lovable, other agents, and people. Tool-specific files (`CLAUDE.md`, `.cursor/rules/`, `.github/copilot-instructions.md`, Lovable's project knowledge) point here.

## How this repository works

`blueprint/` holds the agreed intent: what the product is for, what it does, how it's built and why. The code, migrations, API specs and tests show what it actually does. The two should tell the same story. When they don't, one of them needs to change, and the team should know which.

Start each task by reading `blueprint/00-product-core.md`, then only the blueprint documents that relate to the task. `blueprint/README.md` → *Which document covers what* maps code paths to documents.

If the documents are still empty templates (`status: draft`, placeholders like `<Term>`) in a repository that already has code, the blueprint hasn't been onboarded yet. To set it up, follow `blueprint/workflows/onboard.md`. For any other task, mention that onboarding is pending and carry on.

## Rules

1. **Keep the blueprint true in the same change.** When your change makes a blueprint statement wrong (a table, an endpoint, a screen, a term), update that statement in the same PR. If you can't, say in the PR description which document needs a follow-up.
2. **Propose, don't override.** Never edit `blueprint/00-product-core.md`. Don't change the requirements of anything with `status: approved`; describe the change you'd propose instead. Factual updates (a new screen in the inventory, a delivery-log line) are fine.
3. **New behaviour starts with a spec.** A new feature gets a spec in `blueprint/features/` before it's built (`blueprint/workflows/define-feature.md`). Small fixes and refactors don't.
4. **Use the domain's words.** Use the terms from the glossary in `blueprint/03-domain-data.md`, not the ones in its *Avoid* column.
5. **Make deviations explicit.** If the code deliberately differs from the blueprint, add `blueprint/deviations/DEV-nnn-<name>.md` (format in `blueprint/README.md`) instead of bending either side to look consistent.
6. **Link acceptance criteria to tests.** When a test covers `AC-nnn.n`, put the ID in the test name or a `// covers: AC-nnn.n` comment.
7. **Report drift you didn't cause.** If you notice a mismatch outside your task, mention it in your PR or an issue. Don't fix it in passing.

## Workflows

Plain instructions an agent can follow, on demand or as a scheduled task (for example a Claude Code scheduled task whose prompt is "Follow `blueprint/workflows/sync.md`").

| File | What it does | When |
|---|---|---|
| `blueprint/workflows/sync.md` | Updates the blueprint to match recent code changes; opens a PR | daily, or after merges |
| `blueprint/workflows/audit.md` | Reports where blueprint and code disagree; changes nothing | weekly |
| `blueprint/workflows/align.md` | Reports where 01–07 disagree with the product core or each other; changes nothing | on demand, or after a specification change |
| `blueprint/workflows/review.md` | Checks a branch or PR against the blueprint | on demand, or on open PRs |
| `blueprint/workflows/define-feature.md` | Turns a request into a feature spec | on demand |
| `blueprint/workflows/onboard.md` | Drafts the blueprint from an existing codebase | once |

<!-- Project-specific additions (stack, commands, conventions) go below this line. Keep them short and in this one file. -->
## Project specifics

- Stack: TypeScript engine (caid) and VS Code extension; see `blueprint/04-architecture.md` § Technology stack. Phase 1 (Engine) has started, with the Phase 0 model tasks running alongside it (D48); the project skeleton, the synthetic benchmark, the model loader (`engine/model/`), the storage adapters (`engine/store/`), the named query catalog (`engine/query/`), the caid service skeleton (`engine/caid/`), autonomy enforcement (`engine/autonomy/`), the vault connector, hybrid search, graph backups, the edge model and realization (`engine/graph/`), the working layer (`engine/working/`), ingestion (`engine/ingest/`), the local embedding provider (`engine/embed/`), the API contract (`engine/api/`), the MCP server (`mcp/`, `npm run cai-mcp -- --workspace <workspace>`) and the operational CLI (`cli/`, `npm run cai -- help`; `cai serve <workspace>` starts caid) exist. The store tests need network access to the extension server the first time.
- Install: Node.js 26 LTS (minimum 22.18), then `npm install`. The store downloads LadybugDB's vector and fts extensions from the vendor's server on first open (set `CAI_LBUG_EXTENSION_DIR` to load local builds instead). Checks: `npm run typecheck`, `npm test`. Benchmark: `npm run benchmark:keyword`, and `npm run benchmark:caid` for caid search after a backup restore (the Phase 1 exit gate).
- Load context in layers: always `00-product-core.md`, then only the 01–06 documents the task needs (see `CLAUDE.md`).
- `blueprint/07-roadmap.md` is the active implementation tracker. After every task, update its status, phase table, task checkboxes and change log as described in its "How to update" note. Moving an open question to the decision log still needs the product owner's decision.
- Where the workflows name a section by its generic name, use these: the *glossary* in 03 is § Terminology; the *delivery log* in 07 is § Change log; *Now* / *Next* in 07 are § Phases and § Phase task checklists.
- Visual designs live in `design/`; it is not part of the blueprint. The Studio canvas status is tracked in 07 § Design status.
- `/blueprint-align` follows `blueprint/workflows/align.md`.
