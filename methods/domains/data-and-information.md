# Data and information

## Purpose and scope

Reference domain: Data and information.
This domain holds a key business object.
It also holds the place that object lives.
The workspace names the objects in the overlay.

## What does not belong

Do not put the system that stores the object here.
That system belongs in the systems domain.
Do not put the process that uses the object here.
Link to that process.

## Hierarchy

A business object can break down into a part.
Point the child part at the parent object.
A domain with no hierarchy relation is flat.

## Types

A business object and an information store can be types.
The workspace names the types.
Read the model for the types in this workspace.

## Placement

Put an object note in the folder the model names.
Use the placement hint in the model.

## Connections

An object can link to a process that uses it.
An object can link to a system that stores it.
Use a catalog relation for that link.
Read the vocabulary reading of the relation in the model.

## Expectations

A complete object names where it lives when an expectation says so.
Read the model for each expectation that applies.

## Working memory

Call `remember` for an object that is not confirmed yet.
Promote it when it matches a type in this domain.
Put a planned object on a target element.

## Common mistakes

Do not model a database server as the business object.
Do not copy a process note into this folder tree.
Do not invent a core relation for a weak mention.
