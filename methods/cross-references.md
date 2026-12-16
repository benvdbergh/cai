# Cross-references

Use this procedure for a link from one domain to another domain.
The rules live in the domain model. This file is the agent procedure.

1. Decide whether the link is real.
   One entity in this domain must relate to one specific entity in another domain.
   Keep the evidence.
2. Look up the catalog with `get_model` or the header table.
   Find a relation between the two types.
3. Do not use a path or a title.
   Name both ends by node ID.
   Call `set_edges` for the edge.
   For a weak link from a note, set `related_entity_ids` in the front matter.
   When the catalog lists `Note` or `Source` for the relation, the note or source can be an end.
   For a URL, call `create_source` first.
4. Set the confidence to the strength the evidence shows, or leave it out.
   The autonomy level decides whether the edge applies or waits in the review queue.
5. Store one edge for one fact.
   Use the direction in the catalog.
6. Do not invent a core edge type.
   When no relation exists, call `propose_model_change`.
   Pick the vocabulary term first.
   Then pick the company relation name.
   Or call `remember` for a working edge while you wait.
7. Do not copy content into another domain folder.
   Do not nest folders across domains.
   Put the content in its own domain.
   Link to that content.
8. Check the expectations that cross this boundary.
   Mention each unresolved expectation in the answer.
