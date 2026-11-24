# Modeling enterprise entities

Use this method to propose a company model. The company model lives only in the workspace.

## Working rules

1. Start from a stakeholder question.
2. Model only what that question needs.
3. Ingest only what that question needs.
4. Describe today first.
5. Add a target element only for a question about change.
6. Populate every domain roughly before you deepen one domain.
7. Trace one thin slice through the domains before you add detail.
8. Prefer one cross-domain link over one extra attribute.
9. Repeat the work in a short cycle.
10. Ask the question.
11. Ingest for that question.
12. Check completeness.
13. Review the queue.
14. Adjust the model.

## Granularity

Add a type when a stakeholder question needs it.
Do not add a type for one attribute.
Keep one type when the same questions apply to each item.

## Similar concepts

Tell a sold thing apart from a thing that runs in code.
Put the sold thing in the portfolio domain.
Put the running thing in the systems domain.
Put an artifact that is only produced in the processes domain.

## Names, IDs, templates and labels

Name a type with a stable identifier.
Do not put a space in a type name.
Give each type a human-readable label.
Use the label when you answer a person.
Use the type name in a query.
Keep each ID prefix unique.
Do not use the prefixes NOTE, SRC, MEM or EDG.
Let `create_node` assign the ID.
The ID starts with the type prefix.
Do not invent a core ID by hand.
Point the type at one template in `model/templates`.
The template file lives in the workspace.

## Domains and hierarchy

Put each type in exactly one domain.
Give each domain one folder root.
Do not nest a domain root inside another domain root.
Choose at most one hierarchy relation for a domain.
Point that relation from the child to the parent.
Keep the from types and the to types inside the domain.
Leave the hierarchy empty when the domain is flat.
A flat domain still has its folder tree.

## Reference domains

The method recommends seven domains. A workspace may adopt, rename, merge, split or drop one.
Set `method` in `domains.yaml` to the file name below.

1. Strategy and governance uses `domains/strategy-and-governance.md`. It holds goals, initiatives, policies, risks and compliance.
2. Customers and markets uses `domains/customers-and-markets.md`. It holds segments, personas, partners and competitors.
3. Portfolio uses `domains/portfolio.md`. It holds products and services that the company offers.
4. Processes uses `domains/processes.md`. It holds how work happens.
5. Organization uses `domains/organization.md`. It holds departments, teams, roles and responsibilities.
6. Data and information uses `domains/data-and-information.md`. It holds key business objects and where they live.
7. Systems and applications uses `domains/systems-and-applications.md`. It holds the IT landscape that supports the processes.

Use `domains/template.md` for a domain the workspace invents.
Decisions, meetings and similar files are notes.
Do not add physical infrastructure unless a question needs it.

## Relation vocabulary

Pick the vocabulary term first.
Pick the company relation name second.
A relation with no term is allowed.
The engine lists that relation as unmapped.

1. Use `composition` when the source is a strong part of the target.
2. Use `aggregation` when the source is a loose part of the target.
3. Use `assignment` when the source is responsible for the target.
4. Use `realization` when a concrete source implements an abstract target.
5. Use `serving` when the source provides a function to the target.
6. Use `access` when the source reads or writes the target.
7. Use `flow` when the source passes information to the target.
8. Use `triggering` when the source passes control to the target.
9. Use `influence` when the source affects the target.
10. Use `specialization` when the source is a kind of the target.
11. Use `association` when the source is only related to the target.

Set `inverse` when the stored name reads against the term.

## Proposal order

1. Propose the domains first.
2. Propose the types for each domain.
3. Propose the relations.
4. Mark the hierarchy relation of each domain.
5. List the cross-domain relations.
6. Propose the expectations.
7. Stop for review.
8. Apply the model only after the user accepts it.
