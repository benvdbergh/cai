# schema/

Engine schemas: node, edge, front matter and model file formats (→ blueprint/03-domain-data.md, blueprint/04-architecture.md § Engine and workspace boundary).

| File | Describes |
| --- | --- |
| `model/domains.schema.json` | `model/domains.yaml` |
| `model/types.schema.json` | `model/types.yaml` |
| `model/relations.schema.json` | `model/relations.yaml` |

The JSON Schemas describe one entry each and serve editors. The model loader (`engine/model/`, FEAT-002) reads their property lists and checks the rules that span entries or files.
