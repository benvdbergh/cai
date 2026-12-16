---
id: FEAT-024
title: Domain-first classifier
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-09
docs: [01, 03, 04]
source: Phase 2 task "Domain-first classifier" (07)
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

- Step 4 of 04 for a note with no resolved entity link.
- The top-down order in 01.
- The floor, the trusted threshold and the ambiguity margin in 03.
- A pure function in `engine/ingest/classify/`.

**Out:**

- The review queue, the inbox, and scan, plan and apply.
- Extraction storage, batches and revert.
- An HTTP route. 05 gives this classifier no endpoint.
- Domain method files and generated domain skills.
- A realization candidate. That candidate needs the graph.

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

> **Changed by FEAT-070 (D60).** The classifier's thresholds are classifier scores under `classifier.*` (`min_type_score`, `sure_score`, `ambiguity_margin`, `auto_apply_score`); the score is never written as a node's confidence.
