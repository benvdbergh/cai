# tests/fixtures/

Fictional sample workspaces for tests and the synthetic retrieval benchmark (D7, D43). Every company, person, place and number here is invented. Keep the fixtures' type names distinctive so they never collide with a real model.

| Folder | What |
| --- | --- |
| `kestrel-bay-ferries/` | Regional ferry operator, about 900 staff |
| `pellucid-labs/` | Lab-software startup, 58 staff |
| `marrowfield-water/` | Regulated water utility, about 2,400 staff |
| `benchmark/v1/` | Question set v1: 30 questions per company with known answer notes (vault-relative paths) |
| `email-replay/` | Fictional tokens for the email replay score harness (FEAT-032). No real mail. |

Each workspace has `workspace.yaml`, `model/domains.yaml`, `types.yaml`, `relations.yaml` and a `vault/` of about 200 notes: hub notes, one entity note per entity, a few meeting notes and inbox items that answer questions, and many everyday distractors (meetings, `journal/`, saved emails in the inbox, superseded drafts in `archive/`) that mention the same names without answering anything. The question files sit outside the workspaces, so an agent given a workspace never sees the answer key.

**Questions.** A fixed mix per company: 10 lookups, 8 relation or impact questions, 6 cross-domain, 3 target-state and 3 about recent work. `written_by` says who wrote each one: `vault-generator` (the model that wrote the vault), `other-model` or `hand`; in v1, 20 of 30 per company are by another model (the rule is at least a third).

**Keyword baseline.** v1 is recorded: 80 of 90 top-5 hits. `npm run benchmark:keyword` runs BM25 (top 5) over each vault and prints hits per company and category; `-- --write` records `benchmark/<version>/keyword-baseline.json`. Once recorded, a question set is frozen: a test fails if the questions or vaults change the result. Changing questions means a new version and a new baseline.

**caid search.** `npm run benchmark:caid` runs each company through caid (ingest, graph backup, delete `.state/`, restore, search) and scores it with the same rules (FEAT-014); `-- --write` records `benchmark/<version>/caid-search.json`. That file follows the engine and is re-recorded when search changes; the questions stay frozen. v1: 83 of 90.

**Email replay.** `email-replay/` holds fictional tokens for the scoring harness (FEAT-032). The harness writes `email-replay-score.json` only in the input directory. Tests use a temp directory. Do not put real mail here.
