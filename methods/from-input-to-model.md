# From input to model

Use this method to go from unfiltered input to entities and relations.
Input can be a note, an email, a meeting note or a page.

1. Decide the domain.
2. Extract the candidate entities.
3. Extract the candidate relations.
4. Resolve each candidate against the existing nodes.
5. Reuse the core node when the title matches.
6. Keep a working node when the match is only similar.
7. Add a merge proposal for that similar match.
8. Assign a type from the chosen domain.
9. When the content spans more than one domain, assign a type in each domain.
10. Relate the nodes with a catalog relation.
11. Set the confidence to the strength the evidence shows, or leave it out when you cannot tell.
12. Record the evidence.
13. Write the core when the model allows the item.
14. The autonomy level decides whether the write applies or waits in the review queue as a proposal.
15. Write a free-form fact to the working layer.

Do not invent a core type for a new fact.
Do not put a free-form fact in the core.
