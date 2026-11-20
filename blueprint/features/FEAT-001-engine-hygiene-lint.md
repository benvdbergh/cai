---
id: FEAT-001
title: Engine hygiene lint
status: proposed
owner: Product owner
docs: [01, 04, 06, 07]
source: 07 · Phase 0 task checklist; decisions D7 and D44
---

# FEAT-001 · Engine hygiene lint

## Problem & outcome

The engine must never contain a company fact, company name or entity type name (00 · Scope and boundaries; 00 · Success metrics: "0 company-specific strings and entity type names in the engine repository"). The platform code lives in the same repository as `blueprint/` and `design/`, so a single careless commit can leak an employer's name, a colleague or a product into a repository that may be pushed to a remote.

The outcome is a lint that blocks such a push on the user's machine, and a lighter version in continuous integration that keeps the lint's own guard rails in place without ever seeing the company strings. It backs the Engine hygiene health check (→ 01 · Health checks) and is part of the Phase 0 exit gate (→ 07 · Phases).

## Scope

**In:** a command-line lint in `tools/hygiene/`; the git-ignored local deny list and its committed example; reading entity type names from the active workspace's `model/types.yaml`; a pre-push hook; a CI mode that runs without the local list.

**Out:** the Engine hygiene health check card in the Studio (Phase 3; it will call the same code); scanning workspaces (the lint only scans the platform repository); fixing findings automatically.

## Behaviour

**Inputs.**

| Input | Where | Committed |
| --- | --- | --- |
| Company strings: company names, people, product names, anything else the user lists | `tools/hygiene/denylist.local.txt`, one entry per line; lines starting with `#` are comments | Never. `.gitignore` excludes it |
| Format example | `tools/hygiene/denylist.example.txt` | Yes, with comments only and no entries |
| Entity type names of the active workspace | `<workspace>/model/types.yaml`, the `name` of each type; the workspace is given by `--workspace <path>` or the `CAI_WORKSPACE` environment variable | No: read at run time from the workspace |
| Entity type names of the fixture workspaces | `tests/fixtures/*/model/types.yaml` | Yes (fictional) |

**What is scanned.** Every file Git tracks, plus untracked files that are not ignored, from the repository root, including `blueprint/` and `design/` (D44). Binary files are skipped. Excluded:

- everything under `tests/fixtures/` (fictional by rule, D7);
- under `methods/` only, the reference domain names from 03 · Domains (for example "Organization", "Portfolio"), so the generic domain methods can name them.

**Matching.**

- A company string matches case-insensitively, on word boundaries ("Acme" matches "ACME" and "Acme's", not "Acmeville").
- A type name matches case-sensitively, on word boundaries (`OrgUnit` matches `OrgUnit`, not `orgunit` or `OrgUnits`). Type names are identifiers, and many are ordinary words in lowercase.

**Modes.**

| | Full (default; pre-push hook) | CI (`--ci`) |
| --- | --- | --- |
| Company strings from the local list | Yes. Fails when the list is missing or has no entries | Never read, even if present |
| Type names of the active workspace | Yes, when a workspace is given. Without one, a warning says type names of the real model were not checked | No |
| Type names of the fixture workspaces, outside `tests/fixtures/` | Yes | Yes |
| Structural checks | Yes | Yes |

**Structural checks.** The local list is not tracked by Git; `.gitignore` ignores its path; the committed example holds no entries; every fixture workspace's `types.yaml` parses and names at least one type.

**Output.** One line per finding: file path, line and column, the kind of finding (company string, workspace type, fixture type, structural), and the matched text. A summary line with the count. Exit code 0 with no findings, 1 with findings, 2 when the lint cannot run (for example the local list is missing).

**Pre-push hook.** `.githooks/pre-push` runs the full lint. `npm install` points Git at `.githooks/` (`core.hooksPath`). A push with findings is refused.

## Acceptance criteria

- AC-001.1: Given a local list with an entry "Acme", when a tracked file outside `tests/fixtures/` contains "ACME", then the full lint reports that file, line and column and exits 1.
- AC-001.2: Given the same entry, when the only occurrence is under `tests/fixtures/`, then the lint reports nothing and exits 0.
- AC-001.3: Given no local list, or a list with only comments and blank lines, when the full lint runs, then it exits 2 with a message naming `tools/hygiene/denylist.local.txt`.
- AC-001.4: Given a workspace whose `model/types.yaml` names `OrgUnit`, when a tracked file contains `OrgUnit`, then the full lint reports it; `orgunit` and `OrgUnits` are not reported.
- AC-001.5: Given a fixture workspace type name, when a file outside `tests/fixtures/` contains it, then both the full and the CI lint report it.
- AC-001.6: Given an entry that equals a reference domain name, when it appears under `methods/`, then it is not reported; when it appears elsewhere, it is.
- AC-001.7: Given the CI lint, when it runs without a local list, then it does not fail for that reason and runs the structural checks and fixture type names.
- AC-001.8: Given `tools/hygiene/denylist.local.txt` is tracked by Git, or not ignored, or the committed example holds an entry, when either lint runs, then it reports a structural finding and exits 1.
- AC-001.9: Given a file that is ignored by Git, when the lint runs, then the file is not scanned.

## Open questions

1. **Type names in the blueprint's informative examples.** 03 uses example type names such as `OrgUnit`, `Process`, `Capability` and `Application`. If the real model uses the same names, the full lint reports the blueprint, which D44 asks it to scan. Default until decided: report them (strict). Alternative: treat type names that already appear in the blueprint's examples as generic modeling vocabulary and allow them in `blueprint/` only.
2. **Active workspace for the hook.** Until caid exists there is no "active workspace" to ask, so the hook reads `CAI_WORKSPACE`. Default until decided: a missing workspace is a warning, not a failure, so the hook works before the first workspace exists.
