# schema/

JSON Schemas for the model files (→ blueprint/03-domain-data.md, blueprint/04-architecture.md § Engine and workspace boundary). Node and edge columns, including a note's `front_matter`, are generated in `engine/store/schema.ts`.

| File | Describes |
| --- | --- |
| `model/domains.schema.json` | `model/domains.yaml` |
| `model/types.schema.json` | `model/types.yaml` |
| `model/relations.schema.json` | `model/relations.yaml` |

The JSON Schemas describe one entry each and serve editors. The model loader (`engine/model/`, FEAT-002) reads their property lists and checks the rules that span entries or files.
