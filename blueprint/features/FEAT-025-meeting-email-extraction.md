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

01 · Inputs treats a meeting note as Markdown or text. A saved email is the same kind of file. The ingestion pipeline decides the node kind. This feature only returns extracted items.

01 · Jobs and acceptance asks for kind, confidence, destination, and source passage on each item. `ingest.extract` defaults to decisions, entities, and actions. This feature returns those items. It does not write the graph. It does not move a file.

## Scope

**In:**

- One Markdown or text string, plus its path.
- Decisions, named entities, and follow-ups. A follow-up is an action.
- The `extract` list. The default is `decisions`, `entities`, and `actions`.
- Kind, confidence, destination, cue text, heading path, and source passage on each item.
- Destinations from 01 · What is extracted and where it goes.
- One heading section as one passage.
- Sender, date, and subject when the text has them.
- An `excludedFolders` list. A path in one of those folders is not read.

**Out:**

- A graph write, a file move, and a node-kind choice.
- A sender skip list. Q7 is not decided.
- A maximum passage length. Q8 is not decided.
- A match to an existing working item. That match needs the graph.
- A name in prose with no cue. This feature does not guess a name.

## Behaviour

1. Call `extractCandidates` with `text`, `path`, `excludedFolders`, and `extract`.
2. Normalize `path` and each folder. Use `/` separators. Drop empty segments and `.` segments. Leave `..` in place. The match is case-sensitive.
3. Do not read `text` when the path equals an excluded folder or starts with that folder plus `/`. Return no items and no source.
4. Read a leading header block in the body. Accept From, Sender, Date, Sent, and Subject. Let From win over Sender. Let Date win over Sent. A header line overwrites the same front matter key. A YAML string in front matter fills a key that stays empty.
5. Split the text at its Markdown headings. Use one heading section as one passage. Keep the full section text. Do not set a maximum length.
6. Do not read a cue inside a fenced block. Keep that block in the passage.
7. Judge each remaining non-empty line on its own. Read an explicit label first. Treat a task checkbox as an action. Use the last heading when the line has no label and no checkbox. Then read each wikilink on that line.
8. Score an explicit label at 0.8. Score a line under a kind heading at 0.6. Score a wikilink at 0.55. Drop an item below 0.4.
9. Take a wikilink name from the text before `|` or `#`.
10. Write the destination as `working`, `core-review`, or `target`. Send an action to `working`. A planned word does not move an action. Send a decision to `working`. Send an entity to `core-review`. Send that decision or entity to `target` when the item text or a heading contains planned, desired, or target.
11. Return the items in section order and in line order. An omitted `extract` list uses the default. An unknown name adds no kind. An empty list returns no items. Return the source when you read the text.

A header line is not a cue. The sender is source metadata. The sender is not an entity.

### Labels

| Label | Kind |
| --- | --- |
| Decision, Decided | decision |
| Entity, Named entity | entity |
| Action, Follow-up, Follow up, TODO, To do | action |
| A task checkbox (`[ ]` or `[x]`) | action |

### Kind headings

The last heading sets the kind for that section.

| Heading | Kind |
| --- | --- |
| Decision, Decisions | decision |
| Entity, Entities, Named entity, Named entities | entity |
| Action, Actions, Follow-up, Follow-ups, Follow up, Follow ups, Action item, Action items | action |

### Destinations

| Token | 01 §7.7 row |
| --- | --- |
| `working` | A free-form fact, action, question or idea goes to the working layer |
| `core-review` | A new entity goes to the core layer, in the review queue, while it waits on a person |
| `target` | Planned or desired content goes to a target element in the core layer, in the review queue |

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

## Implementation notes

`extractCandidates` lives in `engine/ingest/extract/`. Tests in `engine/ingest/extract/extract.test.ts` name `AC-025.n`. The ingest pipeline does not call this function yet.
