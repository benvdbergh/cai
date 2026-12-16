---
id: FEAT-071
title: Typed relations for notes and sources
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [01, 03, 05, 07]
source: Product owner comments of Dec 16, 2026 (project thread "Confidence system investigation"); depends on FEAT-070
---

# FEAT-071 · Typed relations for notes and sources

## Problem & outcome

A note or a reference can matter to several parts of the organization in different ways. A reference can be a web link, a Power BI dashboard or a connector item. One dashboard can measure a process, serve a team and use data from an application. Today a note links to an entity only through DESCRIBES, from front matter. An entity links to a source only through HAS_SOURCE. Catalog relations connect only entities, and nothing creates a source node. FEAT-070 removes confidence from notes and sources, so the meaning has to sit on their relations.

**Outcome.** The relation catalog can name notes and sources as ends. A note or a source can have many typed relations to different entities, each with its own confidence and evidence. The same proposal and review rules apply as for any core edge. An agent or a person can add a source for a URL or a connector key and relate it.

## Scope

**In:**

- **Model.** In `relations.yaml`, the `from` and `to` lists of a relation can name `Note` and `Source` beside entity types. Model load accepts them. A vocabulary term applies as usual. The element-kind check skips a `Note` or `Source` end. A model change that adds such a relation migrates the live database (FEAT-022).
- **Catalog check.** A catalog relation can connect a note or a source end when the relation lists it. Both ends are core.
- **Engine relations stay.** DESCRIBES and HAS_SOURCE keep their meaning. Front matter declares only DESCRIBES links (D3). Other note relations live only in the graph and are not written back to front matter.
- **Create a source.** One caid call and MCP tool create a source node from a title, a source kind and a locator (a URL or a connector key). The call follows the autonomy level of `core.write`. A source with the same locator is not created again; the call answers with the existing source.
- **Writes.** `set_edges`, `propose_change`, `edit_proposal` and the review queue accept a note or a source as an end when the catalog allows it.
- **Reads.**
  - `get_node` of an entity lists these relations, with the note or source at the other end.
  - `get_node` of a note or a source lists all its relations.
  - The explorer shows these relations when notes are included.
  - Impact does not pass through a note or a source.

**Out:**

- Connectors that create sources (Phase 4).
- Reading the content behind a locator.
- Typed note relations in front matter, and their write-back.
- Source link integrity checks (Phase 4).
- Relations between two notes, or between two sources, unless the catalog lists them.

## Acceptance criteria

- AC-071.1: Given a relation in `relations.yaml` from `Source` to a process type, when the model loads, then it is accepted. A relation that names an undeclared type is still refused.
- AC-071.2: Given that relation, when an agent writes an edge from a source to a process at 0.6 with evidence, then it is stored at 0.6 under the agent's autonomy level, as current or as a proposal.
- AC-071.3: Given a source with relations of two different types to three entities, when `get_node` reads the source, then all three relations are listed, each with its type, confidence and other end.
- AC-071.4: Given a note related to an entity through a catalog relation, when `get_node` reads the entity, then the relation is listed with the note's title and vault path.
- AC-071.5: Given a catalog relation that does not list `Note`, when an edge from a note uses it, then the edge is refused as an error.
- AC-071.6: Given a note with a catalog relation in the graph, when the note is ingested again, then the relation stays, and the note's front matter is unchanged.
- AC-071.7: Given a call to create a source with a title, a source kind and a URL, when no source has that URL, then a source node with an SRC- ID is created. Given the same URL again, then the existing source is returned and nothing new is created.
- AC-071.8: Given a proposed edge from a source, when a person changes its relation in the review queue to one whose ends allow `Source`, then the proposal has the new relation. If the ends do not allow it, the change is refused.
- AC-071.9: Given an entity that is related only through a source to another entity, when impact runs from the first entity, then the other entity is not reached through the source.

## Blueprint changes (made with the build)

- 03:
  - § Node kinds and engine relations: a source can be created by hand.
  - § Relations: ends can be `Note` or `Source`.
  - § Links and ownership.
  - § Front matter: typed note relations live only in the graph.
- 01: the cross-reference procedure for agents, and adding a reference.
- 05: the create-source operation.

## Open questions

- **Front matter.** Should a note later declare typed relations in front matter? Proposed: no, because D3 holds.
- **HAS_SOURCE.** Should HAS_SOURCE become an ordinary catalog relation, now that sources can have typed relations? Proposed: keep it as an engine relation for now.
- **Locator matching.** When are two locators the same? For example, URLs that differ only in query parameters or a trailing slash. Proposed: an exact match after trimming whitespace.
- **Notes as references.** Should a web link always be a source, or can it also be a note in the vault? Proposed: an external location is a source, and a vault file is a note.
