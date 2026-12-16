---
id: FEAT-071
title: Typed relations for notes and sources
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-12-16
docs: [01, 03, 05, 07]
source: Product owner comments of Dec 16, 2026 (project thread "Confidence system investigation"), and the blueprint alignment check of Dec 16, 2026; depends on FEAT-070
---

# FEAT-071 · Typed relations for notes and sources

## Problem & outcome

A note or a source can matter to several parts of the organization in different ways. A source is an external location, such as a web link, a Power BI dashboard or a Confluence page. One dashboard can measure a process, serve a team and use data from an application. Today a note links to an entity only through DESCRIBES and front matter links. An entity links to a source only through HAS_SOURCE. Catalog relations connect only entities, and nothing creates a source node by hand. FEAT-070 removes confidence from notes and sources, so the meaning has to sit on their relations.

**Outcome.** The relation catalog can name notes and sources as ends. A note or a source can have many typed relations to different entities, each with its own confidence and evidence. The same proposal and review rules apply as for any core edge. An agent or a person can add a source for a URL and relate it.

**Product owner decisions (Dec 16, 2026):**

- Connector items, such as Jira issues, stay entities until the Phase 4 connector spec decides.
- Evidence can cite NOTE- and SRC- node IDs, as well as vault paths and source locators.

## Scope

**In:**

- **Model.** In `relations.yaml`, the `from` and `to` lists of a relation can name `Note` and `Source` beside entity types. Model load accepts them. A vocabulary term applies as usual. The element-kind check skips a `Note` or `Source` end. A model change that adds such a relation migrates the live database (FEAT-022).
- **Catalog check.** A catalog relation can connect a note or a source end when the relation lists it. Both ends are core.
- **Engine relations stay.** DESCRIBES and HAS_SOURCE keep their meaning. Front matter declares DESCRIBES links and source references as today (D3). A typed catalog relation from a note lives only in the graph. It is not written back to front matter.
- **Create a source.** One caid call and MCP tool create a source node from a title, a source kind and a locator (a URL). A person's call creates the source. An agent's call follows its `core.write` level: the source is current or a proposal. A source with the same locator, current or in an open proposal, is not created again. The call answers with the existing source or proposal.
- **No domain.** A source has no domain. Domain filters and domain cuts place it under "no domain". Cross-domain derivation ignores a source end. A note keeps its derived domain.
- **Writes.** `set_edges`, `propose_change`, `edit_proposal` and the review queue accept a note or a source as an end when the catalog allows it. Ingest and extraction routing can propose typed note relations through the same catalog check. These are always proposals (FEAT-070).
- **Evidence.** The evidence of a node or an edge can cite NOTE- and SRC- node IDs.
- **Reads.**
  - `get_node` of an entity lists these relations, with the note or source at the other end.
  - `get_node` of a note or a source lists all its relations.
  - The explorer shows these relations when notes are included.
  - The neighborhood snippet shows a source's kind instead of a type and a domain.
- **Paths.** Impact and expectation paths do not pass through a note or a source. A viewpoint's depth passes through them only when its scope includes notes.

**Out:**

- Connectors that create sources (Phase 4).
- Connector items as sources.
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
- AC-071.7: Given a person's call to create a source with a title, a source kind and a URL, when no source has that URL, then a current source node with an SRC- ID is created. Given the same URL again, then the existing source is returned and nothing new is created.
- AC-071.8: Given `core.write` at `propose` for agents, when an agent creates a source, then the source is a proposal. When an agent then creates a source with the same URL, the open proposal is returned and nothing new is created.
- AC-071.9: Given a proposed edge from a source, when a person changes its relation in the review queue to one whose ends allow `Source`, then the proposal has the new relation. If the ends do not allow it, the change is refused.
- AC-071.10: Given an entity that is related only through a source to another entity, when impact runs from the first entity, then the other entity is not reached through the source.
- AC-071.11: Given a source related to entities in two domains, when the domain filter is set to either domain, then the source is not listed. When the filter is "no domain", the source is listed, and its edges are not marked as cross-domain because of the source.
- AC-071.12: Given an edge whose evidence cites a NOTE- ID and an SRC- ID, when it is written and read, then both IDs are kept and returned as evidence.
- AC-071.13: Given an ingest run on a note that names a dashboard it measures, when a catalog relation from `Note` fits, then the typed relation is a proposal in the review queue.

## Blueprint changes (made with the build)

- 01:
  - § Notes are nodes too (line 58): notes link by DESCRIBES, and also by the catalog relations that list `Note`.
  - § Cross-reference procedure: relating a note or a source, and adding a source.
- 03:
  - § Domains, rule 4: a source has no domain.
  - § Node kinds and engine relations: a source can be created by hand.
  - § Relations: ends can be `Note` or `Source`.
  - § Impact (line 84): impact does not pass through a note or a source.
  - § Links and ownership.
  - § Front matter: typed note relations live only in the graph and are not written back.
  - § Columns: `evidence` can name NOTE- and SRC- node IDs.
  - § Terminology: add "source kind" and "locator".
- 05:
  - The create-source operation.
  - § Source links (line 49): a source can have typed catalog relations. Only HAS_SOURCE records pulled or link-only.
  - The evidence schema: NOTE- and SRC- node IDs.
- `methods/cross-references.md` (step 3, line 14): a weak link from a note can also be a typed catalog relation.
- Notes "Changed by FEAT-071" in these feature specs:
  - FEAT-061 (line 15 and AC-061.2): DESCRIBES is no longer the only relation from a note.
  - FEAT-065 (data audit, line 29): a source shows its kind instead of a type and a domain.

## Open questions

- **Front matter.** Should a note later declare typed relations in front matter? Proposed: no, because D3 holds.
- **HAS_SOURCE.** Should HAS_SOURCE become an ordinary catalog relation, now that sources can have typed relations? Proposed: keep it as an engine relation for now.
- **Locator matching.** When are two locators the same? For example, URLs that differ only in query parameters or a trailing slash. Proposed: an exact match after trimming whitespace.
- **Notes or sources.** Should a web link always be a source, or can it also be a note in the vault? Proposed: an external location is a source, and a vault file is a note.
