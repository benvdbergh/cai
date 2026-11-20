# engine/

caid: model loader, graph and vector adapters, ingestion pipeline (scan, plan, classify, extract, apply), ranking, promotion, review queue (→ blueprint/04-architecture.md). 

| Folder | What |
| --- | --- |
| `model/` | Model loader and validation (FEAT-002): `loadModel(workspaceDir)` reads `model/domains.yaml`, `types.yaml` and `relations.yaml`, checks the rules in 03, and returns the model with sorted findings |
