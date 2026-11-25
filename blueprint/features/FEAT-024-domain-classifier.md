---
id: FEAT-024
title: Domain-first classifier
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01, 03, 04]
source: Phase 2 task "Domain-first classifier" (07 · Phase 2 — Model and ingest)
---

# FEAT-024 · Domain-first classifier

## Problem & outcome

A note with no `entity_id` has no proposed domain, type or target entity.
FEAT-013 links a note that already declares an entity.
FEAT-013 does not choose a domain for any other note.
This feature proposes that choice.
A later review step can show the proposal.

Outcome: `classifyNote` returns one classification for one note.
The result names a domain, then a type, then a target entity when the evidence is strong enough.
The result carries one confidence and one method.
The function writes no file.
The function reads no graph.

## Scope

**In:**

- Step 4 of 04 · Ingestion pipeline for a note with no resolved entity link.
- The top-down order in 01 · Classification behavior.
- The floor, the trusted threshold and the ambiguity margin in 03 · Confidence.
- A pure function in `engine/ingest/classify/`.

**Out:**

- The review queue, the inbox, and scan, plan and apply.
- Extraction storage, batches and revert.
- An HTTP route. 05 gives this classifier no endpoint.
- Domain method files and generated domain skills.
- A realization candidate. That candidate needs the graph.

## Behaviour

1. Read the path, the text, the front matter and the optional session paths.
2. Read `confidence.floor`, `confidence.trusted` and `confidence.ambiguity_margin` from a parsed `workspace.yaml` when one is given.
3. Use 0.4, 0.7 and 0.1 when those keys are absent.
4. Do not add a new settings key.
5. Score every domain first.
6. Score the types of the chosen domain next.
7. Look for a target entity of the proposed type last.
8. Do not write a file.
9. Do not replace a baseline element.

### Domain

1. Add 0.46 when the file sits under the domain root.
2. Add 0.74 when a template tag matches the domain or a type in that domain.
3. Add 0.48 when a session path sits under the domain root.
4. Add the content score.
5. Add 0.95 when `entity_id` uses a prefix of a type in the domain.
6. Stop the domain total at 1.
7. Keep the highest score.
8. Break a tie with the domain id in alphabetical order.
9. A score of 0 is not a candidate.
10. Two domain scores are ambiguous when the gap is at most the ambiguity margin.
11. Return the leader when its score is at or above the floor.
12. When the leader is below the floor, return the domain whose root holds the file.
13. Return no domain when the leader is below the floor and the file sits under no root.

### Type

1. Score only types of the chosen domain.
2. Add 0.74 when a template tag matches the type name, the type label or the type template.
3. Add 0.46 when the path sits in the type placement under the domain root.
4. Add 0.95 when `entity_id` uses that type prefix.
5. Add the content score of that type.
6. Stop the type total at 1.
7. Break a tie with the type name in alphabetical order.
8. Two type scores are ambiguous when the gap is at most the ambiguity margin.
9. Propose the leading type when its score is at or above the floor.
10. Propose no type below the floor.
11. Set `unclassified` to true when no type is proposed.
12. Set `confidence` to the type score when a type is proposed.
13. Set `confidence` to the best type score when a domain is chosen and no type is proposed.
14. Use 0 when that domain has no type score.
15. Set `confidence` to the best domain score when no domain is chosen.
16. Use 0 when nothing scored.

### Content and tags

1. Build a domain phrase from the domain id and the domain title.
2. Build a type phrase from the type name, the type label and the template file name.
3. Split a CamelCase type name into words.
4. Ignore a phrase shorter than 3 letters.
5. A phrase in the title scores 0.60.
6. A phrase in the summary scores 0.40.
7. A phrase in the body scores 0.20.
8. Add further phrases until the content score reaches 0.72.
9. The title is front matter `title`, else the first heading, else the file name.
10. Read tags from front matter `tags` and `template`.
11. Match a tag with no regard to case, hyphens or underscores.

### Target, support and state

1. Use `entity_id` as the target when its prefix matches the proposed type.
2. Otherwise use one id of that prefix in the text.
3. Two such ids in the text are ambiguous.
4. Return the first of those ids.
5. A declared `entity_id` is the target.
6. Another id in the text does not contest a declared `entity_id`.
7. List another domain as supporting when the domain choice is not ambiguous.
8. Do this only when that domain has a content score or a template score at or above the floor.
9. A `related_entity_ids` entry for another domain is supporting in the same case.
10. Leave supporting domains empty when the domain is ambiguous.
11. Set `state` to `target` when the text says planned, desired, to-be, intend, propose, roadmap, aspire, target state or future state.
12. Set `state` to `baseline` for any other proposed type.
13. Set `state` to null when no type is proposed.
14. The proposal does not replace a baseline element.

### Method and evidence

1. Set `method` from the signals that fired.
2. Use this order: folder, template, session, content, placement, entity-id, related-entity.
3. Join the signals with `+`.
4. Use `none` when no signal fired.
5. Put each score, the ambiguity and the state in `evidence`.
6. When the type score is at or above `confidence.trusted`, say so in `evidence`.
7. Do not apply the note.

## Acceptance criteria

- AC-024.1: Given a note under a domain root, when its title names one type, then the result names that domain and that type. The method includes folder and content. The state is baseline. The note is not ambiguous. The note is not unclassified. A file in the type placement names that type.
- AC-024.2: Given a title that names two domains at the same score, when the note is classified, then ambiguous is true. The leading domain id is first in alphabetical order. No type is proposed.
- AC-024.3: Given a title that names one domain and a summary that names another, when the note is classified, then the title domain is chosen. The summary domain is supporting. The note is not ambiguous.
- AC-024.4: Given a proposed type, when the text says planned or desired, then state is target. The result replaces no baseline element. The same note without those words has state baseline.
- AC-024.5: Given one weak body mention below the floor, when the note is classified, then the type is null. Unclassified is true. The confidence is below the floor. A file under a domain root still returns that domain when the floor is above the folder score.
- AC-024.6: Given a template tag that matches one type, when the note is classified, then the result names that type and its domain. The method includes template.
- AC-024.7: Given session paths under one domain root, when the note sits under no root, then that domain is proposed. A matching title then proposes a type. Session context alone proposes no type.
- AC-024.8: Given an entity id whose prefix matches the proposed type, when the note is classified, then targetId is that id. A related id in another domain is supporting. Two ids of that type in the text set ambiguous to true. An unknown prefix does not become the target.
- AC-024.9: Given a model with no domain, when a note is classified, then the domain and the type are null. Unclassified is true. The confidence is 0. The method is none.
- AC-024.10: Given the confidence keys, when settings are read, then absent keys use 0.4, 0.7 and 0.1. A floor above the type score proposes no type. A wider ambiguity margin marks a clear gap as ambiguous. A bad value is refused.
- AC-024.11: Given two types of one domain at the same score, when the note is classified, then ambiguous is true. The leading type name is first in alphabetical order.
- AC-024.12: Given the same input twice, when the note is classified, then both results are equal. The confidence is from 0 to 1. The call writes no file.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- The signal weights above are a starting point. A later tuning pass can change them.
- A pair below the floor is still ambiguous when the gap is within the margin. Unclassified stays true when no type is proposed.
- `confidence` is the type score when a type is proposed. The domain scores stay in `evidence`.
- A realization candidate needs the graph. This feature does not build one.
- Domain methods in `methods/domains/` stay a separate task. This classifier does not load them.

## Implementation notes

The code lives in `engine/ingest/classify/` beside this proposal.

- `classifyNote(input, model, settings?)` returns a `Classification`.
- `readClassifySettings(workspace)` reads the three confidence keys.
- It uses `readGraphSettings` for `confidence.floor` and `confidence.trusted`.
- Tests in `engine/ingest/classify/classify.test.ts` name `AC-024.n`.
- The function is not wired into `ingestVault` or a route.
