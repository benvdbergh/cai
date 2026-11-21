# engine/

caid: model loader, graph and vector adapters, ingestion pipeline (scan, plan, classify, extract, apply), ranking, promotion, review queue (→ blueprint/04-architecture.md). 

| Folder | What |
| --- | --- |
| `model/` | Model loader and validation (FEAT-002): `loadModel(workspaceDir)` reads `model/domains.yaml`, `types.yaml` and `relations.yaml`, checks the rules in 03, and returns the model with sorted findings |
| `store/` | Storage adapters and generated tables (FEAT-003): `openStore(workspaceDir, model)` returns the GraphStore and VectorStore on LadybugDB; the only code that talks to the database |
| `query/` | Named query catalog (FEAT-004): `prepareQueries(model)` checks the read-only Cypher templates and expands their vocabulary, hierarchy and type placeholders for the model; `catalog.run(store.graph, name, params)` runs one through `GraphStore.readQuery`. Seed templates: `neighborhood`, `related`, `domain-tree` |
| `search/` | Hybrid search with ranking and domain filter (FEAT-008): `search(store, request, options)` fuses full-text and vector matches on the Node table, applies the default visibility and filters, and ranks by `fused_score × layer_weight × priority`; `searchSettingsFrom(workspace)` reads `ranking.*` and `confidence.trusted`. Served by caid at `POST /search` |
| `caid/` | The engine service (FEAT-005): `startCaid(workspaceDir)` loads `workspace.yaml` and the model, holds the store as the only writer and serves `GET /workspace`, `GET /model` and `POST /graph/query` on 127.0.0.1 behind the token in `.state/caid.json`. `npm run caid -- <workspace>` starts it |
| `backup/` | Graph backups and restore (FEAT-009): `takeBackup(store, settings, trigger)` writes a Parquet backup of every table into `backup.dir` and prunes old daily ones; `restoreBackup(workspaceDir, model)` replaces `.state/db` with the newest backup. caid takes a daily backup and serves `POST /graph/backup`; `npm run backup -- <workspace>` and `npm run restore -- <workspace> [<backup>]` run one-shot |
| `autonomy/` | Autonomy-level enforcement (FEAT-006): `readAutonomySettings(workspaceYaml)` reads the levels, overrides and thresholds; `decide(settings, action)` gives the effective level and outcome (execute, queue, refuse); `AutonomyGate.check(action)` also appends it to `.state/logs/actions.jsonl`. caid holds the gate as `caid.autonomy` |
