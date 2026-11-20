# tests/fixtures/

Fictional sample workspaces for tests and the synthetic retrieval benchmark (D7, D43). Every company, person, place and number here is invented. This folder is excluded from the Engine hygiene lint, but the fixtures' type names are checked everywhere else in the repository, so keep them distinctive.

| Folder | What |
| --- | --- |
| `kestrel-bay-ferries/` | Regional ferry operator, about 900 staff |
| `pellucid-labs/` | Lab-software startup, 58 staff |
| `marrowfield-water/` | Regulated water utility, about 2,400 staff |
| `benchmark/v1/` | Question set v1: 30 questions per company with known answer notes (vault-relative paths) |

Each workspace has `workspace.yaml`, `model/domains.yaml`, `types.yaml`, `relations.yaml` and a `vault/` with hub notes, entity notes, meeting notes and an inbox. The question files sit outside the workspaces, so an agent given a workspace never sees the answer key.

**Questions.** A fixed mix per company: 10 lookups, 8 relation or impact questions, 6 cross-domain, 3 target-state and 3 about recent work. `written_by` says who wrote each one: `vault-generator` (the model that wrote the vault), `other-model` or `hand`; at least a third are not by the vault generator.

**Keyword baseline.** `npm run benchmark:keyword` runs BM25 (top 5) over each vault and prints hits per company and category; `-- --write` records `benchmark/<version>/keyword-baseline.json`. Once recorded, a question set is frozen: a test fails if the questions or vaults change the result. Changing questions means a new version and a new baseline.
