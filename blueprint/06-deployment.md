---
id: "06"
title: Deployment & Operations
status: approved
owner: Engineering / Operations
last_reviewed: 2026-12-18
---

# 06 — Deployment & Operations

How CAI is installed, run, configured, backed up and kept safe on one workstation.

## Environment

- One workstation, one installed engine (the npm package), any number of workspaces; caid serves one active workspace at a time. A platform checkout is for development.
- Windows first (Credential Manager, Task Scheduler, a login item); macOS and Linux later (D41).
- Runtime dependencies: Node.js, VS Code, Git, the OS keychain and scheduler, and a local Ollama-compatible embedding runtime unless a hosted provider is chosen.
- The database's vector and full-text extensions download from the vendor on first open; `CAI_LBUG_EXTENSION_DIR` points to local builds for a workstation that blocks the download.

## Processes

| Process | Started by |
| --- | --- |
| caid | The Studio (trusted window, `cai.autoStart`), `cai serve`, a login item, or on demand by cai-mcp or the CLI |
| cai-mcp | The agent, as a stdio child process |
| CLI | The user or the OS scheduler (Git hooks later); one-shot when caid is not running |
| Embedding model | On demand; stops when idle |

Nothing runs while caid is stopped. Scheduled work (connector syncs, daily and weekly automations) runs through the OS scheduler calling the CLI one-shot, so it works with the IDE closed. On start, caid catches up from the Git diff since the last indexed commit.

## Storage locations

| Location | Contents |
| --- | --- |
| Platform repository (`cai/`) | Blueprint, designs, engine, methods, built-in checks and automations. Never company data |
| `workspaces/<name>/` (its own Git repository) | Vault, model, workspace automations and checks, `workspace.yaml` |
| `workspaces/<name>/.state/` (ignored) | Live database and its lock, caid's session file (port and token, user-only), usage counters, caches, sessions, logs, health snapshots |
| `workspaces/<name>/backups/` (ignored) | Graph backups |
| OS keychain | Connector tokens, scoped per workspace |

## Configuration

All behavior is configured in the workspace's `workspace.yaml`, which caid reads; it holds keychain entry names but never secrets. In VS Code the same settings appear as native `cai.*` settings (`studio/package.json`); after the person confirms a diff, the Studio writes each change into `workspace.yaml`. caid reads the file again when it changes, whether by the Studio, a hand edit or caid's own folder graduation, and applies it from the next request; `ports.caid`, `embedding.*` and `backup.*` apply only after a restart (D50). An edit with an invalid value is not applied: caid keeps its last good settings and logs why. Resetting a setting removes its key again. IDE-only settings such as `cai.autoStart` and `cai.workspace.path` never go into `workspace.yaml`.

## Install and upgrade

Install the engine once with `npm install -g @benvdbergh/cai`, which puts `cai` and `cai-mcp` on PATH. Install the Studio from the vsix on the GitHub release; it starts the installed `cai` (D52, D61). Updating is the same install at `@latest`, then `cai migrate`, which shows a dry-run diff before upgrading a workspace's schema. Claude Code users then add the CAI plugin from the repository's marketplace; it runs the installed `cai-mcp` (D65). A checkout still runs everything from source for development.

## Testing and release

- Unit and fixture tests use fictional or anonymized workspaces under `tests/fixtures/` (D7).
- Every automation ships with a fixture test.
- CI runs typecheck and tests for the engine and the Studio on Windows and Linux for every pull request and on `main`, plus the engine on the minimum Node version. The search benchmark runs on `main` and on pull requests that touch search, storage, ingest or backup.
- Each roadmap phase ends with an exit gate.
- Distribution: `cai` and `cai-mcp` ship as one npm package, bundled, with the native database module kept external; the VS Code extension is a small vsix that starts the `cai` it finds on PATH (D52). Run from a checkout, the extension starts caid from the checkout next to it.
- Release: one version for every component, set by a tag `v<major>.<minor>.<patch>`; the tag publishes the package to npm and both files to a GitHub release; publishing to Open VSX is optional and off until its token is set. The tag also moves the `release` branch, which carries the plugin at that version (D65). No release channels (D61).

## Observability

Everything lives in `.state/`: dated health snapshots (for trends), an append-only action log with the autonomy level behind every agent action, caid's log (tokens redacted) and session logs (paths only, never contents). The Studio polls caid's status and shows its reachability in the status bar.

## Backup and recovery

A running caid backs up the graph daily, on request and before a schema migration; a restore or migration keeps the replaced database aside as `.state/db.replaced`, and a restore runs with caid stopped.

| Situation | Recovery |
| --- | --- |
| `.state/` lost or corrupted | Restore the graph from a backup; usage counters reset and derived data rebuilds |
| A model change migrated badly | Revert the model files in Git, then restore the `-migration` backup taken before it |
| A bad ingest batch | Revert the batch's commit; the change check ingests the difference |
| Leaving a company | Archive the workspace with a graph backup, or wipe it with its keychain entries |

## Operational security

- Notes, the graph, the model and domain overlays are all company data and may be covered by the user's employment agreement.
- Keep workspaces outside the platform repository and outside personal cloud sync; back them up only to an employer-approved location.
- Never commit company data to the platform repository; anonymize fixtures first.
- Confirm with the employer what may be kept after leaving.
- No hosted provider until the employer approves one (D40).

## Scale

Expected size is under 20,000 nodes per workspace. At that size search and the change check are fast and idle CPU is near zero. There is one writer per workspace and one active workspace per caid. Behavior far above this size is not a goal.
