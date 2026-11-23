---
id: FEAT-011
title: Baseline and target state, the relation vocabulary and the impact query
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 03, 04, 05]
source: Phase 1 task "Baseline or target state, the relation vocabulary and the impact query" (07 · Phase 1 — Engine)
---

# FEAT-011 · Baseline and target state, the relation vocabulary and the impact query

## Problem & outcome

Nodes and edges already carry a `state` column (FEAT-003) and the query catalog expands vocabulary terms (FEAT-004), but no rule keeps baseline independent of target, nothing realizes a target element, and the `impact` query that 03 · Impact semantics defines does not exist. Agents need `impact` to answer "what is affected if this changes", and the Studio's Relation vocabulary view (Phase 3) needs the catalog by term.

Outcome: edge writes keep baseline independent of target and evaluate cardinality within one state; a confirmed realization flips a target element to baseline; the engine lists the catalog by vocabulary term; and `POST /graph/query` answers `impact` for a node, grouped by term.

## Scope

**In:**

- State rules on edge writes (03 · Baseline and target): a baseline edge connects baseline nodes only; a target edge may connect baseline and target nodes; cardinality and supersede evaluate within one state, so a target edge never supersedes a baseline edge.
- Realization (03 · Realization) as an engine function a confirmed review decision calls: the element becomes baseline, the engine stamps the moment, and a realized edge supersedes the baseline edge it replaces.
- The relation vocabulary by term: each term's reading, its default impact travel and its catalog relations, plus the unmapped relations; served in `GET /model` as `vocabulary`.
- The `impact` query with the default travel of 03 · Impact semantics, a `direction` flip, depth, minimum confidence, target elements on request, and assignment for ownership questions on request.

**Out:**

- Realization candidates in the review queue and the `target.realize` decision (Phase 2, review queue); realization runs only as the result of that decision.
- The `gap` query and the Gap lens (Phase 3, 02 · Completeness): 03 does not yet say how a target element is matched to its baseline counterpart.
- The Relation vocabulary view (Phase 3, D35).
- Confirming the impact defaults against the benchmark (D21): needs the benchmark runner, which a parallel task builds; the defaults are kept in one table (`IMPACT_TRAVEL`) so the check can change them.

## Behaviour

1. **State on write.** A core edge is baseline unless the proposal says target. A baseline edge whose endpoint is a target node is refused (error, `baseline-depends-on-target`). Update, ignore and supersede (FEAT-010) look only at edges in the proposal's state.
2. **Realize an edge.** A current target edge whose endpoints are both baseline becomes baseline with `valid_from` set to the moment of realization. When its relation has cardinality `one`, the current baseline edges of that type from the same node get that moment as `valid_to` and `props.superseded_by`. An edge with a target endpoint is refused until the node is realized.
3. **Realize a node.** A target core entity becomes baseline, with `last_modified` set to the moment; its target edges stay target.
4. **Vocabulary.** For each of the eleven terms: what it reads as, how impact travels over it (null when impact does not follow it), and its catalog relations with their `inverse` flag. Relations without a term are listed as unmapped.
5. **Impact.** `POST /graph/query` with `{"name": "impact", "params": {...}}` takes `node_id` and optional `direction` (`dependents` by default, or `dependencies`), `depth` (1 to 5, default 3), `include_target` (default false), `min_confidence` (default `confidence.trusted`) and `terms`.
6. Impact follows serving, realization, flow and triggering from source to target in the term's reading, and access, composition and aggregation from target to source; `dependencies` reverses each. `terms` narrows the list or adds assignment, which follows source to target (what a team is responsible for). Influence, specialization and association are never followed.
7. It walks breadth first over current, non-rejected edges at or above the minimum confidence, through the typed tables, expanding each term with FEAT-004's vocabulary placeholders (two catalog templates, `impact-hop` and `impact-hop-back`). Target edges and nodes are followed only with `include_target`; archived nodes are left out.
8. Each node is listed once, at its shortest distance, with the node it was reached from, the relation and the edge. The engine groups nodes by the term of the edge that reached them; `POST /graph/query` answers the groups as `rows`, one per node with its `term` and `travel`, group after group (FEAT-016's `{rows}` answer). An unknown node or a bad parameter is `400 bad-param`.
9. The MCP tool `impact` is a query tool of the operation registry (FEAT-016, FEAT-017) that calls `POST /graph/query` with `name: impact`.

## Acceptance criteria

- AC-011.1: Given a baseline node and a target node, when a baseline edge between them is proposed, then it is refused; a target edge between them is added.
- AC-011.2: Given a baseline edge of a cardinality-one relation, when a target edge of that relation from the same node is proposed, then it is added and the baseline edge stays current.
- AC-011.3: Given a target edge that replaces a baseline edge of a cardinality-one relation, when it is realized, then it is baseline in both tables with `valid_from` at the moment of realization and the baseline edge is closed at that moment; an edge with a target endpoint is refused until that node is realized.
- AC-011.4: Given a model, when its vocabulary is listed, then each term shows its relations, inverse flags and impact travel, and the relations without a term are listed as unmapped.
- AC-011.5: Given an application that serves a process which triggers another, a business object the process uses, and a team with a child team, when impact runs on each, then it reaches the process and the next one, the process from the object, and the child team, grouped by term with distances.
- AC-011.6: Given the same graph, when impact runs with `direction: dependencies`, then it answers what the node depends on.
- AC-011.7: Given target edges, low-confidence edges and rejected edges, when impact runs, then target elements appear only with `include_target`, edges below the minimum confidence only when it is lowered, and rejected edges never.
- AC-011.8: Given a process owned by a team, when impact runs on the team with `terms: ["assignment"]`, then it reaches the process.
- AC-011.9: Given an impact request with a missing node ID, an unknown parameter, a depth out of range, a term impact does not follow or an unknown node, when it runs, then it is refused with `bad-param`.
- AC-011.10: Given caid on a workspace, when `POST /graph/query` names `impact`, then it answers one row per reached node with its term, and `GET /model` lists the vocabulary.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Default depth 3, at most 5.** 03 does not set a depth; three hops reach an application's processes, their next steps and what those use.
- **Assignment is optional.** 01 · Understand says ownership questions follow assignment; it is not in 03's impact table, so it is followed only when `terms` names it, from the responsible node to what it is responsible for.
- **Realizing a node does not realize its edges.** Each edge is its own element and its own review decision.

## Implementation notes

Built in `engine/graph/state.ts`, `engine/query/impact.ts` and caid's `POST /graph/query` alongside this proposal, for review together (Nov 21, 2026); tests in `engine/graph/graph.test.ts` and `engine/caid/graph-routes.test.ts` name their `AC-011.n`.
