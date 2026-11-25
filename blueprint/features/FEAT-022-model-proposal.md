---
id: FEAT-022
title: Model proposal from existing content
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 03, 05]
source: Phase 2 task "Model proposal (domains, types, relations with vocabulary terms, expectations) from existing content" (07 · Phase 2 — Model and ingest)
---

# FEAT-022 · Model proposal from existing content

## Problem & outcome

01 · Model says the first model is a proposal from existing content. The order is domains, then types, then relations, then expectations. A person reviews the proposal and applies it. This slice builds that proposal and applies it only for a person.

An agent can ask for a proposal. An agent cannot apply a proposal. A remove or a retype that nodes use lists those nodes and stops.

## Scope

**In:** `POST /model/propose` and the MCP tool `propose_model_change`. `POST /model/apply` for a person. A proposal from vault notes (folder, front matter, headings, existing IDs). A hierarchy mark and a cross-domain list. A vocabulary term on each new relation. Expectations after relations. A typed schema plan after a person applies the proposal. A remove or a retype that lists affected nodes and does not apply.

**Out:** Ingest scan, plan and apply. The classifier. The review queue. Graph traversal, node create, note rename and note move (G5). A change to the live database file. The store still refuses a fingerprint change on open.

## Behaviour

1. Read text notes under the vault root. Skip an excluded folder. Skip the inbox folder (`folders.inbox`, default `TO BE SORTED`).
2. Build one proposal. Keep this order: domains, types, relations, expectations.
3. Keep each domain, type and relation that the current model lists.
4. Add a domain when two or more entity notes share one folder outside every domain root and their ID prefix matches no type.
5. Add a type when two or more entity notes in one domain share an ID prefix that no type uses.
6. Do not add a type for a single note.
7. Mark each domain hierarchy relation in the relations list. List each cross-domain relation in that same list.
8. Use vocabulary term `composition` for a new hierarchy relation. Use vocabulary term `association` for a new cross-domain relation. Pick the term before the relation name.
9. Read a hierarchy name from a domain hub note when the domain names none. The note contains `drill down through <name>`.
10. Add one expectation for each new cross-domain relation. The path is that relation. The minimum is 1.
11. Store the proposal in `.state/model-proposals/`. Do not write the model files in this step.
12. Check an agent propose call with action class `proposals.queue`. The default level runs the call and returns the proposal.
13. Check `POST /model/apply` with action class `model.change`.
14. Do not apply a proposal for an agent. Queue that call. Leave the model files unchanged. Do not return a schema plan.
15. A person apply writes `domains.yaml`, `types.yaml`, `relations.yaml` and `expectations.yaml`. The call writes the next model version in `model/version.yaml`. The answer includes the typed schema plan (fingerprint and statements).
16. A second apply of an applied proposal returns the same version. It does not write a new version.
17. A remove or a retype names a type. When nodes use that type, put those node ids first in the answer. Do not write the model. Do not return a schema plan.
18. When no node uses that type, put the remove or the retype in the proposal. A person can apply that proposal.
19. Refuse an explicit relation that has no vocabulary term. Leave the model files unchanged.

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

## Open questions

- **Live database statements.** Apply returns the typed schema plan. The store still refuses to open a database whose fingerprint changed. This slice does not run those statements on the open database.
- **Review queue.** The proposal file under `.state/model-proposals/` holds the proposal until the review queue exists. This slice does not add a review item.
- **Cross-domain term.** A relation that the notes only imply uses `association`. A person can name a tighter term in the proposal body.
- **New type name.** One new prefix in a domain uses the domain id as the type name. Several new prefixes add the ID prefix to that name.
