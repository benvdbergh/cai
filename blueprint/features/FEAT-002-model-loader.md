---
id: FEAT-002
title: Model loader and validation
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [03, 04, 05]
source: Phase 1 task "Model loader and validation, including domains, roots and hierarchy relations" (07 · Phase 1 — Engine)
---

# FEAT-002 · Model loader and validation

## Problem & outcome

Every other Phase 1 part (typed tables, ingestion, search with a domain filter, the `impact` query) reads the workspace's model. caid must refuse to start on an invalid model (04 · Responsibilities of caid), and the user must be able to see why. Today nothing reads `model/` at all.

Outcome: one engine module that reads a workspace's model files, checks them against the rules in 03, and returns either the loaded model or a list of findings that name the file, the item and the rule. The three fixture workspaces load with no errors.

## Scope

**In:**

- Reading `model/domains.yaml`, `model/types.yaml` and `model/relations.yaml` of a workspace (03 · Model files). A missing file counts as an empty list; a model with no domains and no types is valid (03 · Node kinds and engine relations).
- Reading `model/expectations.yaml` when present, checking only that it parses.
- The model rules of 03 · Domains, 03 · Entity types and human-readable labels, 03 · Relations and the relation vocabulary and 03 · Integrity constraints that can be checked from the model files alone.
- JSON Schemas for the three model file formats in `schema/` (04 · Engine and workspace boundary).
- A finding format that caid, the CLI and later the Studio diagnostics can show unchanged.

**Out:**

- Generating typed tables from the model (separate Phase 1 task).
- Checking `workspace.yaml` (part of the caid service task).
- The rules inside `expectations.yaml` and viewpoints (Phase 3 completeness and viewpoints).
- Model proposals, review and apply with a version bump (Phase 2, 01 · Model).
- Checking notes or front matter against the model (`validate_notes`, Tier 1 validation).

## Behaviour

1. The loader takes a workspace folder and returns a result with `valid` (true when there are no errors), the loaded domains, types and relations, and a list of findings.
2. Each finding has a severity (`error` or `warning`), the model file, the item it concerns (a domain id, a type name or a relation type), a rule identifier and a one-sentence message. Findings are sorted by file, then item, then rule, so the same files always give the same list.
3. A YAML syntax error is an error finding with the line number. The loader still reports what it can from the other files.
4. Errors (the model is invalid):
   - a domain without `id` or `root`, or a duplicate domain id;
   - two domain roots that are equal, or one inside the other;
   - a type without a domain, or with a domain that `domains.yaml` does not list;
   - a duplicate type name or prefix, or a prefix equal to a reserved engine prefix (NOTE, SRC, MEM, EDG);
   - a relation whose from or to list names a type that `types.yaml` does not list;
   - a relation whose `cardinality` is not `one` or `many`, or a duplicate relation type;
   - a relation whose `vocabulary` is not one of the standard terms in 03 · Relations and the relation vocabulary;
   - a `hierarchy_relation` that is not in the catalog, or whose from or to types are not all types of that domain.
5. Warnings (the model stays valid):
   - a relation without a vocabulary term (it is listed as unmapped);
   - a type without a `label` (views and agents fall back to the type `name`);
   - a domain whose `overlay` file does not exist, or whose `method` is not in `methods/domains/`;
   - an unknown key in any model file entry.
6. The loader never reads note contents and contains no company or type names of its own (00 · Boundaries).

## Acceptance criteria

- AC-002.1: Given each of the three fixture workspaces under `tests/fixtures/`, when the model is loaded, then the result is valid, has zero errors, and lists every domain, type and relation in its files.
- AC-002.2: Given a workspace with no `model/` folder, when the model is loaded, then the result is valid with no domains, types or relations.
- AC-002.3: Given a type whose domain is missing or not listed in `domains.yaml`, when the model is loaded, then the result is invalid and has an error naming that type and the domain rule.
- AC-002.4: Given two domains whose roots are equal or nested (for example `vault/a` and `vault/a/b`), when the model is loaded, then the result is invalid and has an error naming both domains.
- AC-002.5: Given a domain whose `hierarchy_relation` is not in the catalog, or allows a from or to type outside that domain, when the model is loaded, then the result is invalid and has an error naming the domain and the relation.
- AC-002.6: Given two types with the same prefix, or a type with a reserved prefix such as `NOTE`, when the model is loaded, then the result is invalid and has an error naming the type and its prefix.
- AC-002.7: Given a relation that names an unknown type, has a cardinality other than `one` or `many`, or a vocabulary term outside the standard vocabulary, when the model is loaded, then the result is invalid and has an error naming the relation and the rule.
- AC-002.8: Given a relation without a vocabulary term, when the model is loaded, then the result is valid and has a warning that lists the relation as unmapped.
- AC-002.9: Given a model file with a YAML syntax error, when the model is loaded, then the result is invalid, the error names the file and line, and findings from the other model files are still reported.
- AC-002.10: Given the same model files, when the model is loaded twice, then both results list the same findings in the same order.
- AC-002.11: Given a type without a `label`, when the model is loaded, then the result is valid, has a warning naming the type, and the loaded type uses its `name` as label.

## Decisions

Answered by the product owner on Nov 20, 2026, before approval:

- A type without a `label` is a warning, not an error; the type `name` is used as its label (AC-002.11).
- ID prefixes have no fixed format. Model load checks only that they are unique and not reserved.
