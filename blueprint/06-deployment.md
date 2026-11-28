---
id: "06"
title: Deployment & Operations
status: approved
owner: Engineering / Operations
last_reviewed: 2026-11-28
---

# 06 — Deployment & Operations

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This document defines how the application is deployed, operated, secured and maintained in its target environment: one user's workstation. How the components are built is in 04; the interface commands are in 05.

## 1. Scope

Owns: the deployment model, processes and start-up, storage locations and backup, network use, environment configuration and the settings index, install and upgrade, testing and release, monitoring and logging, recovery, operational security, scalability and performance, scheduled maintenance.

## 2. Deployment model and supported environment

- **One workstation.** Everything runs on the user's local PC. There is no cloud hosting, sync or multi-tenant service in v1 (→ 00 · Scope and boundaries).
- **One platform, many workspaces.** One platform checkout serves any number of workspaces; caid holds one active workspace at a time (→ 04 · Workspace isolation).
- **Runtime dependencies.** The engine and the Studio extension (both TypeScript), VS Code as the first IDE (Cursor verified after v1), Git, an OS keychain and an OS scheduler, and a local Ollama-compatible embedding runtime unless a hosted provider is chosen.
- **Operating systems.** v1 supports Windows first: the OS keychain is Windows Credential Manager, the OS scheduler is Task Scheduler, and `cai serve` starts from a Windows login item. macOS and Linux come later (D41).

## 3. Processes and start-up

| Process | Started by | Listens on | Notes |
| --- | --- | --- | --- |
| caid | Studio on IDE start, `cai serve`, a login item, or on demand by cai-mcp, a Git hook or the CLI | 127.0.0.1:7421 | Single writer to the in-process graph database |
| cai-mcp | The agent, as a stdio child process | none | Starts caid on demand if it is not running |
| Session recorder hooks | The agent's hook events | none | Append touched paths and graph calls to `.state/sessions/`; no file contents stored |
| Studio extension host | VS Code | none | Client of caid |
| cai CLI | The user, the OS scheduler, or Git hooks | none | Uses caid if running, otherwise runs as a short-lived caid instance holding the database lock |
| Local embedding model | On demand | 127.0.0.1:11434 | Stops after 10 minutes idle |

The single-writer rule (a second caid on the same workspace refuses to start) is in 04 · Single writer.

**Studio start.** A trusted window starts caid when `cai.autoStart` is true and the workspace has no live session (FEAT-048). `cai.autoStart` is an IDE setting. The default is true. Do not store it in `workspace.yaml`. Do not start caid when the window is untrusted. Do not start caid when another workspace holds this workspace's caid port. In a checkout, the Studio starts `cli/main.ts` with Node. Outside the editor, that is the current executable. Inside the editor, that is the Node binary on PATH. Do not use the editor executable. The arguments are `serve` and `--workspace`. That command is temporary for a contributor checkout. In an installed extension, the Studio starts `cai serve` with `--workspace`.

**Studio stop.** Stop runs `caid.stop()` and waits up to 5 seconds. On Windows the Studio sends `POST /control/stop` with the session token. Do not send `SIGTERM` for that graceful stop. On other systems the Studio sends `SIGTERM`. When the pid is still alive, the Studio kills the process. After the pid is gone, the Studio removes a leftover `.state/caid.json`. Do not remove the file while the pid is alive. The next start reclaims a dead lock. Use this folder stops the other caid and starts this workspace.

**Idle behavior.** Nothing runs when caid is stopped. Scheduled work (connector syncs, daily and weekly automations) runs through the OS scheduler calling the CLI one-shot, so it also works with the IDE closed. On start, caid compares the last indexed commit with `HEAD` and re-ingests only the difference. With the Studio open, a timer polls the vault for changes (→ 04 · Change detection).

## 4. Storage locations

| Location | Contents | Backed up |
| --- | --- | --- |
| Platform repository (`cai/`) | Blueprint, designs, engine, methods (including domain and cross-reference methods), built-in automations and checks | Git remote of the user's choice |
| `workspaces/<name>/` (Git repository) | Vault, `model/` (including domain overlays and viewpoints), `automations/`, `checks/`, `workspace.yaml` | Employer-approved location only |
| `workspaces/<name>/.state/` | Live database (`db/`) and its single-writer lock (`db.lock`), the running caid's session file with its port and token (`caid.json`, user-only, removed when caid stops), usage counters (`usage.jsonl`), `cache/`, `sessions/`, `logs/`, `health/` snapshots, `last-commit` | Restore the graph from a backup (→ 04 · Persistence); usage counters reset |
| `workspaces/<name>/backups/` (`backup.dir`, Git-ignored) | Graph backups: one folder per backup with a Parquet file per table and `manifest.json` (FEAT-009) | Copy to another disk by pointing `backup.dir` there |
| OS keychain | Connector tokens, workspace-scoped | OS-managed |

**Git layout.** History, diffs and undo cover notes and model. `.gitignore` excludes `.state/`. The vault is local Git for rollback, with no remote. Agent skills that sit beside the notes today split in two: deterministic logic moves into the engine, and judgment skills move into `methods/` and `model/domains/` (→ 04 · Native versus skill). The workspace file tree is defined in 03 · Workspace folder layout.

## 5. Network

| Outbound connection | Purpose | Required |
| --- | --- | --- |
| Connected platforms (v1: Jira; Confluence links make no calls from caid) | Read access over HTTPS with API tokens | Per workspace |
| Agent search of Confluence | An agent may search the linked spaces through its own tools, outside caid, and cite page links as evidence | Optional |
| Model or embedding provider API | Embeddings and agent steps | Optional |
| Package registries | Installing the engine and extension | Install time only |

All services bind to loopback (→ 04 · Security architecture). Data leaves the machine only by choice, through a hosted provider.

## 6. Environment configuration

Environment and behavior are configured in the workspace's `workspace.yaml`, edited in the Studio Settings panel (a diff is shown before writing, → 02). It holds connectors (including the vault root), folder names, excluded folders, inbox, thresholds, ranking, promotion, ingest, autonomy, schedules, ports, providers and Studio appearance. It holds only keychain entry names, never secrets.

Ports 7421 (caid) and 11434 (embedding) are defaults, changeable in `workspace.yaml`.

The graph database's vector and full-text extensions are not bundled with the `@ladybugdb/core` package. The first time the engine opens a database it downloads them from the vendor's extension server (`extension.ladybugdb.com`) into the user's LadybugDB folder, and loads them from there afterwards (07 · A9). `CAI_LBUG_EXTENSION_DIR` points the engine at local builds instead, for a workstation that blocks the download.

**Settings index.** Every key, with the document that owns its meaning and default.

| Key | Owner |
| --- | --- |
| `connectors.vault.root`, `excluded_folders` | 05 · Settings |
| `folders.inbox` / `ingest.watch_folders`, `folders.reviews` | 01 · Settings |
| `confidence.trusted`, `confidence.floor`, `confidence.ambiguity_margin` | 03 · Settings |
| `confidence.auto`, `autonomy.<action class>` | 01 · Settings |
| `validation.enforced_folders` | 03 · Settings |
| `ingest.coverage_target`, `ingest.extract`, `ingest.bulk_limit` | 01 · Settings |
| `promotion.*`, `resolution.merge_threshold`, `working.extract_from_notes` | 01 · Settings |
| `ranking.*` | 03 · Settings (table in Priority) |
| `embedding.provider`, `agent.provider` | 05 · Settings |
| `embedding.idle_minutes`, `embedding.dimensions`, `embedding.model`, `schedules.*`, `ports.caid`, `ports.embedding` | 06 · Settings (below) |
| `health.thresholds.*`, `health.weights.*` | 01 · Settings |
| `studio.highlight_color` | 02 · Settings |
| `cai.autoStart` | 02 · Settings |

**Fixed defaults (not settings):** the 5-second vault poll and the embedding batch of 16 chunks (→ 04 · Change detection, Embedding).

## 7. Install and upgrade

**Install.** Clone the platform repository once; `cai setup` builds the engine and installs the Studio extension into VS Code. Package registries are needed at install time only.

**Provision a workspace.** Create, connect, model, ingest, build, work and retire are the lifecycle operations (→ 01 · Workspace lifecycle); the commands are in 05 · Operational CLI.

**Update.** Update the platform checkout, then run `cai migrate`, which upgrades the schema in a workspace with a dry-run diff first.

## 8. Testing and release

- `cai test` runs fixture tests against sample workspaces under `tests/fixtures/`.
- Fixtures are fictional or anonymized (D7). Examples taken from the real vault are anonymized first.
- Each automation ships with a fixture-based test (→ 01 · Automations).
- Benchmark tools and release scripts live in `tools/`. There is no Engine hygiene lint, pre-push hook or Engine hygiene health check (D46, D47).
- Each roadmap phase ends with an exit gate that must be met before the next starts (→ 07).

The CLI exists. FEAT-018 leaves `cai test` to the fixture tests, so that command is not a CI step. Continuous integration (`.github/workflows/ci.yml`) runs on every pull request and on `main`, on Windows and Linux: typecheck and the unit tests, including the caid benchmark. The test step timeout is 30 minutes. A versioning scheme and release cadence are not defined yet (→ 07 · Open questions and gaps, G2).

## 9. Monitoring, logging and observability

- **Health snapshots.** Each health check run is a dated JSON snapshot in `.state/health/`, which the Studio's trend charts read. Check definitions, thresholds and bands are in 01 · Health checks; the Studio views are in 02 · Health overview.
- **Action log.** Every agent action is logged with the autonomy level that allowed it (→ 01 · Autonomy levels), one JSON line per decision in `.state/logs/actions.jsonl` (FEAT-006).
- **Logs.** Logs sit in `.state/logs/`; tokens are redacted. A caid that cai-mcp starts on demand writes its output to `.state/logs/caid.log` (FEAT-017). A caid that the Studio starts writes to the same file (FEAT-048).
- **Session logs.** The session recorder appends to `.state/sessions/`; no file contents are stored.
- **Live status.** Server-sent events carry ingest, health, review and run status (→ 05 · Events). The Studio status bar shows the active workspace and whether caid is reachable (→ 02 · Editor integration).
- **Reports.** The weekly vault review, source link report and completeness report automations write review notes (→ 01 · Automations).

## 10. Backup and recovery

Restore the graph from a backup (→ 04 · Persistence). Usage counters reset.

A running caid backs up the graph daily and on request into `backup.dir`; a restore runs with caid stopped and keeps the replaced database as `.state/db.replaced` (FEAT-009).

| Situation | Recovery |
| --- | --- |
| `.state/` lost or corrupted | Restore the graph from a backup. Usage counters reset |
| A bad ingest batch | Revert the batch's commit; the vault change check ingests the difference (→ 01 · Items, batches and undo) |
| Retiring a workspace | `cai workspace archive` zips the workspace folder, including a graph backup, and drops `.state/`; `wipe` deletes the folder and keychain entries (→ 01 · Workspace lifecycle) |

## 11. Operational security

Architecture-level controls are in 04 · Security architecture. Operating practices:

- **Employer data.** Company content and credentials may be subject to the user's employment agreement. Notes, the graph (titles, summaries, relations and the company's structure), `model/` and domain overlays all count as company data.
- Keep workspaces outside the platform repository and outside personal cloud sync. Back up workspaces only to an employer-approved location.
- Never commit company data to the platform repository; fixtures derived from a real vault are anonymized first.
- Confirm with the employer what may be copied or kept after leaving; wipe removes the folder and keychain entries.
- v1 is local only: no Jira content or notes are embedded by a hosted provider until the employer approves one (→ 05 · Providers, D40).
- Revisit this section before sharing the platform with other teams, when accounts and permissions become necessary.

## 12. Scalability and performance

- **Expected size:** under 20,000 nodes. At that size search is fast. The Git-based change check takes milliseconds at the current vault size and idle CPU is effectively zero.
- **Targets** are in 00 · Success metrics (source change to refreshed index in under 10 seconds with the Studio open and under 15 minutes for remote sources while caid runs).
- **Connector cadence:** Jira every 15 minutes while caid runs or on a scheduled one-shot; vault on change (→ 05 · Connector catalog).
- **Embedding load:** lazy and batched; the local model stops after 10 minutes idle.
- **Concurrency:** one writer per workspace; one active workspace per caid.
- **Not covered:** behavior well above the expected size; if the generic tables prove costly to keep in step they can shrink (→ 04 · Storage architecture).

## 13. Scheduled maintenance

The OS scheduler calls the CLI one-shot, so schedules work with the IDE closed. Schedules are per automation (`schedules.*`). Recurring work: connector syncs; the daily source link report, priority recompute and promotion-candidate pass; weekly vault review, working memory digest and improvement review; monthly completeness report and domain tree review (catalog and triggers → 01 · Automations). After a platform update, run `cai migrate`.

## 14. Settings owned by this document

| Key | Default | Meaning |
| --- | --- | --- |
| `embedding.idle_minutes` | 10 | Minutes before the local embedding model stops |
| `embedding.dimensions` | 768 | Size of the embedding vectors; fixed when the graph database is created (FEAT-003) |
| `embedding.model` | `nomic-embed-text` | Model the local embedding runtime embeds with (FEAT-019) |
| `embedding.query_prefix`, `embedding.document_prefix` | `search_query: ` and `search_document: ` for `nomic-embed-text`, else empty | Text put in front of a search query and in front of stored text, which retrieval models such as `nomic-embed-text` are trained with; set both for another model that needs them. Changing either needs a full ingestion, because stored vectors were made with the old prefix (FEAT-019) |
| `schedules.*` | per automation | OS-scheduler schedules |
| `ports.caid`, `ports.embedding` | 7421, 11434 | Local ports |
| `backup.dir` | `backups` | Folder for graph backups, relative to the workspace; not inside `.state/` (FEAT-009) |
| `backup.keep` | 7 | Daily graph backups kept; manual backups are never pruned (FEAT-009) |
| `backup.daily` | true | Whether a running caid takes a daily graph backup (FEAT-009) |

## 15. Decisions owned by this document

| # | Decision |
| --- | --- |
| D7 | Fixtures for tests live under `tests/fixtures/`, are fictional or anonymized. Examples taken from the real vault are anonymized first. |
| D41 | v1 supports Windows first (Credential Manager, Task Scheduler, login item); macOS and Linux come later. |
