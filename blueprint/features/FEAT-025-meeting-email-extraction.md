---
id: FEAT-025
title: Extraction from meeting notes and saved emails
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-11-24
docs: [01]
source: Phase 2 task "Extraction from meeting notes and saved emails (decide Q7, Q8)" (07 · Phase 2 — Model and ingest)
---

# FEAT-025 · Extraction from meeting notes and saved emails

## Problem & outcome

01 · Ingest treats a meeting note as Markdown or text. A saved email is the same kind of file. The ingestion pipeline decides the node kind. This feature only returns extracted items.

01 · Ingest asks for kind, confidence, destination, and source passage on each item. `ingest.extract` defaults to decisions, entities, and actions. This feature returns those items. It does not write the graph. It does not move a file.

## Scope

**In:**

- One Markdown or text string, plus its path.
- Decisions, named entities, and follow-ups. A follow-up is an action.
- The `extract` list. The default is `decisions`, `entities`, and `actions`.
- Kind, confidence, destination, cue text, heading path, and source passage on each item.
- Destinations from 01 · Ingest.
- One heading section as one passage.
- Sender, date, and subject when the text has them.
- An `excludedFolders` list. A path in one of those folders is not read.

**Out:**

- A graph write, a file move, and a node-kind choice.
- A sender skip list. Q7 is not decided.
- A maximum passage length. Q8 is not decided.
- A match to an existing working item. That match needs the graph.
- A name in prose with no cue. This feature does not guess a name.

## Acceptance criteria

- AC-025.1: Given a note with a decision, an entity, and a follow-up, when extraction runs, then each item has kind, confidence, destination, and its section passage.
- AC-025.2: Given an email with From, Date, and Subject lines, when extraction runs, then the result keeps the sender, the date, and the subject. YAML strings for those keys do the same.
- AC-025.3: Given a path in an excluded folder, when extraction runs, then the result has no items and no source.
- AC-025.4: Given a note with all three kinds, when the extract list names only decisions, then the result has only decisions. An empty list returns no items.
- AC-025.5: Given two heading sections, one of them long, when extraction runs, then each passage equals that section and omits the other section.
- AC-025.6: Given an email from any sender outside an excluded folder, when extraction runs, then the items come back.
- AC-025.7: Given an entity, a planned decision, and an action, when extraction runs, then the destinations are core review, target, and working.
- AC-025.8: Given a cue in a fence and a cue after it, when extraction runs, then only the later cue is an item. The passage of that item keeps the fence text.

## Open questions

- **Q7 is not decided.** The default in 07 is folder exclusion only. This feature accepts `excludedFolders`. It does not skip a sender. The product owner has not decided Q7.
- **Q8 is not decided.** The default in 07 is extraction per heading section, with no size limit. This feature uses one heading section as one passage. It sets no maximum length. The product owner has not decided Q8.
