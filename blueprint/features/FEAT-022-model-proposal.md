---
id: FEAT-022
title: Model proposal from existing content
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-09
docs: [01, 03, 04, 05, 06]
source: Phase 2 task "Model proposal (domains, types, relations with vocabulary terms, expectations) from existing content" (07)
---

# FEAT-022 · Model proposal from existing content

## Problem & outcome

01 says the first model is a proposal from existing content. The order is domains, then types, then relations, then expectations. A person reviews the proposal and applies it. This slice builds that proposal and applies it only for a person.

An agent can ask for a proposal. An agent cannot apply a proposal. A remove or a retype that nodes use lists those nodes and stops. Applying a proposal migrates the live database, so the schema follows the model (04).

## Scope

**In:** `POST /model/propose` and the MCP tool `propose_model_change`. `POST /model/apply` for a person. A proposal from vault notes (folder, front matter, headings, existing IDs). A hierarchy mark and a cross-domain list. A vocabulary term on each new relation. Expectations after relations. A typed schema plan after a person applies the proposal. A remove or a retype that lists affected nodes and does not apply. Migrating the live database after apply: a backup first, a new database built from the new schema with every row copied, then swapped in. A migration when caid starts on model files that changed while it was stopped.

**Out:** Ingest scan, plan and apply. The classifier. The review queue. Graph traversal, node create, note rename and note move (G5). Changing `embedding.dimensions` on a live database. Converting values when a property changes type.

## Acceptance criteria

- AC-022.1: Given notes and a model, when a person proposes, then the answer order is domains, types, relations, expectations, and the model files stay unchanged.
- AC-022.2: Given each fixture model, when propose runs, then each domain stays, each hierarchy relation is marked, and each cross-domain relation is listed.
- AC-022.3: Given two entity notes in a folder that no domain owns, and their prefix matches no type, when propose runs, then the proposal adds one domain and the inbox folder adds none.
- AC-022.4: Given two entity notes in one domain whose prefix matches no type, when propose runs, then the proposal adds one type in that domain. Given one such note, when propose runs, then the proposal adds no type.
- AC-022.5: Given a hub note that says the domain drills down through a relation, when propose runs, then that relation is the domain hierarchy relation and its vocabulary term is composition.
- AC-022.6: Given two notes that cite entities in another domain, when propose runs, then one relation is cross-domain and has a vocabulary term. One expectation follows that relation. Given a relation with no vocabulary term, when propose runs, then the call is refused.
- AC-022.7: Given the default autonomy levels, when an agent proposes, then the answer is the proposal and the model files stay unchanged. When an agent applies, then the answer is queued and the schema stays unchanged. The MCP tool name is `propose_model_change`. Apply has no tool.
- AC-022.8: Given a stored proposal and no affected nodes, when a person applies it, then the model files match the proposal. The model version increases by one. The answer includes the schema fingerprint and the statements. A second apply keeps that version.
- AC-022.9: Given nodes that use a type, when the proposal removes or retypes that type, then the answer lists those node ids first. Apply does not write the model. Apply does not return a schema plan.
- AC-022.10: Given the same notes, when propose runs twice, then both answers list the same domains, types, relations and expectations.
- AC-022.11: Given a live database with nodes and edges, when a person applies a proposal that adds a type, a property or a relation, then caid backs up the database, migrates it, and serves the new model without a restart. Every node and edge keeps its values, and the answer lists what changed and names the backup.
- AC-022.12: Given a type, relation, endpoint pair or property that still holds data, when a proposal would remove it or change its column type (including between JSON and plain text), then the migration is refused and names it. The database and the model files stay as they were, and the proposal stays unapplied. One with no data is removed; a typed property's value stays in the generic row.
- AC-022.13: Given model files that changed while caid was stopped, when caid starts, then it migrates the database after a backup. A changed embedding size is still refused.
- AC-022.14: Given calls made while the store migrates, when the migration ends, then they run on the new schema.

## Open questions

- **Live database migration.** Retire, don't delete: a migration never drops data, it refuses and names what still holds data. Migration backups (`graph-<time>-migration`) are kept like manual backups; restoring one needs the model it was taken with, so revert the model files in Git first.
- **Review queue.** The proposal file under `.state/model-proposals/` holds the proposal until the review queue exists. This slice does not add a review item.
- **Cross-domain term.** A relation that the notes only imply uses `association`. A person can name a tighter term in the proposal body.
- **New type name.** One new prefix in a domain uses the domain id as the type name. Several new prefixes add the ID prefix to that name.

> **Changed by FEAT-070 (D60).** A model proposal can write an expectation's `min_confidence` key next to `min`.
