---
id: FEAT-049
title: Route extracted items to core, working or review
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-09
docs: [01, 05]
source: Product owner, 2026-12-09. Feature review gap 2, "Extraction routing to core, working or review".
---

# FEAT-049 · Route extracted items to core, working or review

## Problem & outcome

FEAT-025 returns the decisions, entities and actions in a meeting note or saved email, each with a destination, but nothing writes them. 01 (*Where extracted content goes*) says where each one belongs: a new entity goes to the core through the review queue unless autonomy trusts it, something planned becomes a target element, and a free-form fact or action goes to the working layer or updates the matching working item.

The user or an agent names one note in the vault. Its items are extracted and routed to those places, and the answer says where each one went. A dry run shows the routes first and writes nothing.

## Scope

**In:**

- One vault note per call, read from the vault. The `ingest.extract` setting chooses the kinds. An excluded folder is not read.
- A name that is the title or alias of a live core entity: linked to that entity, and its use counted.
- Actions and decisions that are not planned: working items, labelled with their kind, with the note's path as evidence and a working edge to the note node. A matching working item is reused, so its evidence grows.
- New entities: a working item with a promotion proposal in the review queue, at the lower of the extraction and classifier confidences. Autonomy for `working.promote` may promote it at once. An ambiguous type always waits for a person.
- Planned items: the same, proposed as a target element. Confirming it creates a core node in the target state.
- A dry run.
- An endpoint and an MCP tool.

**Out:**

- Running extraction on every ingested note. The caller names the note.
- Writing to the note file or moving it.
- A model proposal for an entity no type fits. It stays a working item (DEV-004).
- The daily promotion-candidate pass (FEAT-012).
- Q7 and Q8 stay as FEAT-025 leaves them.

## Acceptance criteria

- AC-049.1: Given a note with an action and a decision that is not planned, when it is routed, then each is a working item labelled with its kind, with the note path as evidence and a working edge to the note node.
- AC-049.2: Given an extracted entity whose name is the title or an alias of a core entity, when it is routed, then it is linked to that entity, the entity's use is counted, and no working item is created.
- AC-049.3: Given a new entity that the classifier types, when it is routed at the default levels, then the review queue lists a promotion of a working item to that type, at the lower of the two confidences.
- AC-049.4: Given a planned item that the classifier types, when it is routed and the promotion is confirmed, then the new core node is in the target state.
- AC-049.5: Given `working.promote: auto`, when an entity is routed at or above the promotion threshold, then a core node is created; an entity with an ambiguous type still waits in the review queue.
- AC-049.6: Given an entity that no type fits, when it is routed, then it stays a working item and nothing is queued.
- AC-049.7: Given a note that was routed and a promotion that a person rejected, when the note is routed again, then no item is duplicated and the rejected promotion does not come back.
- AC-049.8: Given a dry run, when a note is routed, then the answer lists every route and the graph is unchanged.
- AC-049.9: Given a note in an excluded folder, when it is routed, then it is not read and has no items; a path outside the vault is refused, and a missing note is not found.
- AC-049.10: Given the API registry, then `POST /ingest/extract` is served and mirrored as an MCP tool that is not read-only.

## Decisions

- Routing is automated classification, so promotion is decided at the agent levels whoever made the call (01 · Autonomy levels). A user call still needs no level to write the working items.
- The autonomy input type is the note's `note_kind`, so a workspace can set different levels for meetings and emails.

## Open questions

- Should ingest run extraction by itself on new meeting notes and emails? Today the user or an agent asks for it per note.

> **Changed by FEAT-070 (D60).** Extraction routing always proposes: a pipeline's core write waits in the review queue, the promotion proposal stores the classifier `score`, and the new node is unrated.
