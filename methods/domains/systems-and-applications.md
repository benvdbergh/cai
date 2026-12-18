# Systems and applications

## Purpose and scope

Reference domain: Systems and applications.
This domain holds the IT landscape that supports the processes.
A platform that a connector uses can sit here.
A source link can join that platform to the source record.
The workspace names the landscape in the overlay.

## What does not belong

Do not put a sold offer here when it is only an offer.
That offer belongs in the portfolio domain.
Do not add physical infrastructure unless a question needs it.
Link a system to the process it supports.

## Hierarchy

A system can sit under a platform.
Point the child system at the parent platform.
A domain with no hierarchy relation is flat.

## Types

An application, a platform and an interface can be types.
The workspace names the types.
Read the model for the types in this workspace.

## Placement

Put a system note under its parent platform when the hierarchy says so.
Use the placement hint in the model.

## Connections

A system can link to a process, a business object, a team or an offer.
Use a catalog relation for that link.
Read the vocabulary reading of the relation in the model.

## Expectations

A complete system names the process it supports when an expectation says so.
Read the model for each expectation that applies.

## Working memory

Call `remember` for a system fact that is not confirmed yet.
Promote it when it matches a type in this domain.
Put a planned system on a target element.

## Common mistakes

Do not model code that the company sells as a landscape fact.
Do not copy a process note into this folder tree.
Do not drop a source link when a connector already has one.
