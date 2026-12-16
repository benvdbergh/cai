---
id: DEV-004
title: An extracted entity that fits no type stays a working item
status: open
blueprint_ref: 01 · Where extracted content goes; FEAT-049
review_by: Phase 2 exit gate
---

## What the blueprint says

01, *Where extracted content goes*: content that is ambiguous, a duplicate, or fits no type or domain goes to the review queue as an unlinked note, a merge proposal or a model proposal.

## What the code does

Extraction routing (FEAT-049) sends an ambiguous type to the review queue as a promotion proposal, and a near-duplicate of a core entity as a merge proposal (through `remember`). An extracted entity that no type fits, or whose classifier score is below `classifier.min_type_score`, becomes a working item with no proposal. Nothing is queued for it.

## Why

A model proposal is a change to the model files, built from the model and its findings (FEAT-022). The router has one name and one passage, which is not enough to propose a type. A working item keeps the name and its evidence, stays out of default search, and can still be promoted later once a type exists.

## Resolution plan

Decide whether unfit extracted entities should feed model proposals in bulk (for example a weekly digest), or whether the working layer is the right home and 01 should say so.
