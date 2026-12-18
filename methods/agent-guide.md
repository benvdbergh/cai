# CAI agent guide

Use CAI through the `cai-mcp` tools. The graph is the authority. Notes hold the detail. Your autonomy level decides what a call does.

## Orient

1. Call `get_model` before you classify, create or link anything. It lists the domains with their roots, the types, the relations and the vocabulary.
2. Before you work in a domain, read its overlay when it exists: `model/domains/<domain id>.md` in the workspace, or the path that the domain names.
3. For modeling work, read the example methods in the engine's `methods/domains/`.

## Read and answer

1. Find knowledge with `search_context`. Do not search the vault files for what the graph answers.
2. Follow a hit with `get_node`. It returns the links that hold now.
   - Set `include_history` to also see closed links. A closed link has `valid_to`.
   - Each note row has the `edge_id` of its note link. Use it as the target of a proposal.
   - For a node with many links, set `relation` (`DESCRIBES` for note links), `limit` and `offset`.
3. Walk the graph with `neighborhood`, `related` and `domain_tree`. Use `impact` to see what depends on a node.
4. For a stakeholder question, use a viewpoint (`list_viewpoints`, `run_viewpoint`). When no viewpoint fits, save one with `save_viewpoint`.
5. Cite each node ID, and mark it core or working.

## Propose by default

You propose changes to the core. A person decides in the review queue.

1. Search before you create. Do not make a duplicate. Do not invent a core ID: CAI gives it.
2. File related changes as one change set with `propose_change_set`: new nodes (each with a `ref`), new edges, changes, retires and role changes. Send `dry_run: true` first.
3. File one change with `propose_change`. Give the full new values, not a difference.
4. A second proposal from you on the same edge replaces your first.
5. Do not ask permission to propose. Tell the user what you filed, with the IDs and the batch `run_id`.

Call a tool that writes directly only when the user asks for a direct write. The tool description says so. Your autonomy level still decides. Do not decide your own proposals unless the user asks.

## Evidence

- Evidence holds vault paths, source locators or node IDs. A person can open each one.
- Put your reasoning, and why the changes belong together, in `rationale`. Do not put it in evidence.
- Set confidence only when the evidence shows the strength of a relation or the relevance of an entity. Otherwise leave it out: the item is then unrated.

## Note links

A note link is a `DESCRIBES` edge from a note to an entity. It has one of two roles:

- `primary`: the entity that the note is about (`entity_id`). A note has one primary link at most, and an entity has one primary note at most.
- `supporting`: an entity that the note also describes (`related_entity_ids`).

1. Do not edit `entity_id` or `related_entity_ids` in a note. Change the link in the graph.
2. To add a link, propose a `DESCRIBES` edge from the note, with its `role`.
3. To change a link, propose a new end, a new `role`, or `retire: true` on its `edge_id`.
4. When a person accepts the change, caid writes the front matter.

## Notes

- Write note text as plain files. Write nodes, edges, note links and model changes only through the tools.
- Put content in the folder of its own domain. Do not copy it into another domain. Do not nest folders across domains.
- After you edit note text, call `run_ingest` with `paths` set to the notes that you edited. The graph changes that it finds wait in review as one batch. Set `direct: true` only when the user asks.

## From input to knowledge

For a note, an email or a meeting note:

1. Decide the domain.
2. Find the candidate entities and relations.
3. Resolve each candidate against the nodes that exist. Reuse a core node that matches. When the match is only similar, tell the user.
4. Give each new entity a type from its domain.
5. File the typed knowledge as one change set. Put a free-form fact in working memory.

## Link across domains

1. Make sure that the link is real and that you have evidence.
2. Use a catalog relation from `get_model` between the two types, in the catalog direction.
3. Name both ends by node ID. A note or a source can be an end only when the relation lists `Note` or `Source`. A URL needs a source node: `create_source` adds it.
4. Store one edge for one fact.
5. When no relation fits, propose a model change with `propose_model_change`, or `remember` a working edge. Do not invent a core relation.
6. In the answer, name each expectation across the boundary that is not met.

## Retire

- To end a link that no longer holds, propose `retire: true` on it.
- To retire an entity, run `impact` first and tell the user what depends on it. Call `retire_node` only when the user asks.

## Verify and review

- After a person decides, read the item with `get_node` and `include_history`. The closed version has `valid_to`, and the new version names it in `replaces`.
- `list_review_items` shows what waits. Filter it by `node`, `proposer` or `batch`. Do not propose again what already waits.
- Decide review items with `resolve_review_item` only when the user asks. For a batch, send the id `bulk` with the item `ids`.

## Remember

- Put a loose fact, an idea or a preference in working memory with `remember`.
- Core knowledge goes through proposals. When the user asks, `promote` a working item that proved itself.

## Model

1. Start from a stakeholder question. Model and ingest only what it needs.
2. Describe today first. Add a target element only for a question about change.
3. Not every company fills every domain. Add a type only when a question needs it. Do not add a type for one attribute.
4. Fill all domains roughly before you deepen one. A cross-domain link is worth more than one more attribute.
5. Pick the vocabulary term before the company's relation name.
6. Propose in this order: domains, types, relations, the hierarchy relation of each domain, expectations. Then stop. A person applies the model.

## Check

- `get_health` shows what to fix next.
- When no tool can make a change, tell the user. Do not change the store by another path.
