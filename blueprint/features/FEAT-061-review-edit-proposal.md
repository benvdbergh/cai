---
id: FEAT-061
title: Edit a proposal before accepting it
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-15
docs: [02, 05, 07]
source: Product owner request, Dec 15, 2026 (project thread "Edit suggestions before accepting")
---

# FEAT-061 · Edit a proposal before accepting it

## Problem & outcome

The Review queue item panel (FEAT-038, FEAT-059) offers accept or reject only. When an agent proposes the right link with the wrong relation, the wrong end or the wrong confidence, the person must reject it and recreate it by hand. The product owner's queue showed many proposals that all used DESCRIBES: the agent linked from a note, and DESCRIBES is the only relation the catalog allows from a note to an entity, so no other relation was possible from that end.

Depends on FEAT-060, which makes every suggestion a proposed copy and adds the edit operation.

Outcome: in the item panel the person edits a proposal, then accepts it. They can change the relation, either end, the direction, baseline or target, and confidence, and see the change graph update before accepting. Edits go through FEAT-060's edit operation, so the catalog check and the proposal model hold.

## Scope

**In:**

- An Edit control on proposed edges and proposed nodes in the item panel. It replaces FEAT-038's inactive Edit and lifts FEAT-059's "no Edit button".
- Edges: a relation choice that offers only the catalog relations allowed between the two ends' types, and notes which relations work in the other direction; a swap-direction control; a node picker with search for each end; baseline or target; confidence as an absolute value from 0 to 1.
- Nodes: title, summary, state, confidence and the typed properties of its type.
- The change graph and the accept and reject descriptions follow the edited values before anything is saved.
- Saving the edit stores it on the proposal (FEAT-060 edit operation). Accept applies the proposal's values, including its confidence, once FEAT-060 replaces "accept sets confidence to 1" (D49, AC-010.12, AC-027.4). This feature is built after FEAT-060.
- A refusal from the catalog check is shown on the field it concerns, and the proposal stays as it was.

**Out:**

- The engine proposal model and the edit operation (FEAT-060).
- Editing current, non-proposed items from the review panel.
- Creating a new node from the panel, for example an entity for a note that has none. The person creates it elsewhere and picks it as an end.
- Showing confidence as a change (+0.05) instead of an absolute value (a later UI choice).
- Bulk edit.

## Acceptance criteria

- AC-061.1: Given a proposed edge, when the person opens Edit, then the relation choice lists only catalog relations allowed from the from-end's type to the to-end's type.
- AC-061.2: Given a proposed edge from a note to an entity, when the person opens Edit, then the relation choice offers only DESCRIBES and the panel says that another relation needs an entity at that end.
- AC-061.3: Given a proposed edge in Edit, when the person picks another node for an end, then the relation choice lists the relations allowed for the new pair of types.
- AC-061.4: Given a proposed edge in Edit, when the person swaps direction, then the ends trade places and the relation choice follows the new pair.
- AC-061.5: Given edited values that are not saved, when the person looks at the change graph, then it draws the edited relation, ends and confidence.
- AC-061.6: Given an edited proposal, when the person saves the edit, then the queue item shows the new values and keeps its evidence.
- AC-061.7: Given an edit the engine refuses, when the person saves it, then the refusal is shown on the relation or end field and the proposal is unchanged.
- AC-061.8: Given a proposal edited to confidence 0.55, when the person accepts it, then the accepted item has confidence 0.55.
- AC-061.9: Given a proposed node, when the person edits its title or a typed property and saves, then the queue item shows the new values.
- AC-061.10: Given Edit with unsaved changes, when the person cancels, then the panel shows the proposal as stored.

> **Changed by FEAT-064.** The shared change graph draws the edited relation and ends, and the confidence bar shows the edited confidence (AC-061.5). The Edit form does not change.

## Open questions

- **One step or two.** Should "Accept with changes" save the edit and accept in one press, or does the person save first and accept second?
- **Node picker reach.** Should the end picker search only entities, or also target-state and working nodes?
- **Unknown relations.** When no relation fits the pair of types, should the panel offer to draft a model proposal (FEAT-022)?

> **Changed by FEAT-070 (D60).** The edit form can clear a confidence back to unrated: an empty field means unrated.

> **Changed by FEAT-071.** DESCRIBES is no longer the only relation from a note (line 15, AC-061.2). The relation choice also offers catalog relations that list `Note` or `Source` for that end, and says so when none fits.
