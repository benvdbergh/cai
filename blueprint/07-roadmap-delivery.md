# 07 — Roadmap & Delivery

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This document describes the planned evolution of the product and how development is organized toward it. It is expected to change frequently; the other seven documents change only when the design changes.

## 1. Scope

Owns: phases and exit gates, v1 definition, sequencing, assumptions still to verify, open questions, risks, delivery status and the revision history of the specification.

## 2. Roadmap overview and v1 definition

Phases 0 to 5 plus an optional phase 6, each ending with something usable and an exit gate that must be met before the next starts.

The specification does not name an MVP or MLP separately. **v1 is the scope delivered by phases 0 to 5** (this reading is inferred from the phase list and from the "v1" non-goals in 00). Phase 6 is optional and decided after phase 5, based on demand.

## 3. Phases

| Phase | Scope | Exit gate |
| --- | --- | --- |
| 0. Separate | Set up the platform repository and a first workspace; move the CAI skill's generic guidance into `methods/`; draft `domains.yaml`, `types.yaml`, `relations.yaml` and the first overlays. The first model is inspired by the CAI skill and/or proposed by an agent given access to the current vault, then reviewed; this is the first migration step. Add the Engine hygiene lint; save 30 benchmark questions with known answer nodes and record today's top-5 hit rate; create anonymized fixtures from the vault for tests | Engine repository passes the lint with zero company strings and type names; benchmark recorded; first model reviewed |
| 1. Engine | caid; autonomy-level enforcement; storage adapters; typed node and relationship tables generated from the model; generic Node and Edge tables (layer, validity, ranking and label columns); the Chunk table and vocabulary-aware Cypher templates; model loader and validation, including domains, roots and hierarchy relations; write-through export (`nodes`, `edges`, `decisions`) and reload; generic edge model with confidence and reconciliation; hybrid search with ranking and domain filter; baseline or target state, the relation vocabulary and the impact query; working layer with `remember`, resolution and promotion settings; the vault connector with change detection; ingestion; MCP server; operational CLI | From an empty `.state/` and the `graph/` export, `cai ingest run` and `cai check` reach a top-5 hit rate on the benchmark at least equal to Phase 0's |
| 2. Model and ingest | Model proposal (domains, types, relations with vocabulary terms, expectations) from existing content, scan, plan and apply, domain-first classifier, extraction from meeting notes and saved emails, ingest items and batches with revert, review queue, session recorder, inbox classification, per-folder enforcement, domain methods, cross-reference method and generated domain skills | The current vault has every in-scope note resolved (linked, in the review queue, or ignored) under a reviewed model with domains |
| 3. Studio v1 (VS Code) | Ingest (inbox and bulk adoption), Domains group with domain dashboards (including the org chart and wiki-style dashboards) and the Relation vocabulary view with impact query, Viewpoints (create, edit, agent tools, editable diagram layout), Review queue (including model proposals), Working memory, Settings (including the autonomy matrix and highlight color), Health overview, Front matter view, Completeness view with matrix, slice and gap lenses, Graph explorer, Workspace wizard, status bar, diagnostics | Fewer than 50 open review items and no failed check in the health overview |
| 4. Connectors and automations | Connector interface, then the reference connectors: Jira work items, Confluence links, Git repositories, org chart; source link integrity; connector status in the Studio; automation runner with dry-run; first automations including the domain tree review and question-driven ingestion | A Jira project is in the graph and Confluence pages are linked from notes, both from the platform |
| 5. Portability proof | Create a second, fictional workspace with a different domain set and model end to end; agent adapters for a second agent; verify the Studio package in Cursor | Second workspace runs with zero engine changes |
| 6. Share and sync (optional) | Confluence pull and publish; further connectors; accounts and permissions, packaging, docs, selected views for team leads | Decided after phase 5, based on demand |

Which document specifies each deliverable: engine and storage → 04 and 03; MCP tools, CLI and connectors → 05; Studio views → 02; ingest, review, health and automations behavior → 01; install and recovery → 06.

## 4. Sequencing and dependencies

- Phase 0 produces the benchmark and the first reviewed model that Phase 1 is measured against and Phase 2 builds on.
- Phase 1 delivers the engine without the Studio; agents and the CLI already work through MCP.
- Phase 2 needs the engine and a reviewed model; it resolves the current vault.
- Phase 3 needs the review queue and ingest from Phase 2 to have something to show; its exit gate (fewer than 50 open review items, no failed check) assumes Phase 2 results.
- Phase 4 adds remote connectors; the vault connector is already in Phase 1. Jira and Confluence exit-gate evidence needs the connector interface first.
- Phase 5 proves the engine owns no company model by running a different workspace.
- Autonomy enforcement is in Phase 1; the Graph explorer and the Workspace wizard are in Phase 3 (D29).
- The Relation vocabulary view and the impact query's Studio surface are Phase 3 scope (D35); the `impact` query itself is Phase 1.
- Feature-level dependencies are in 01 · Feature dependencies.

## 5. Assumptions to verify

Facts stay with their owning document; this list tracks what is still an assumption.

| Assumption | Owner | Verify |
| --- | --- | --- |
| The first model is drawn from the user's CAI skill and/or an agent reading the current vault, and reviewed before it is applied | 01 · Model | Phase 0 |
| The embedded database's vector and full-text extensions work as described, including filtered vector search; relationship tables can span several node tables (otherwise one is generated per pair of endpoint types) | 04 · Technology stack | Phase 1 |
| Typed storage is worth the cost of keeping generic tables in step; if not, they shrink to the search columns only | 04 · Storage architecture | Phase 1 |
| Ports 7421 and 11434 are defaults and changeable | 06 · Environment configuration | Phase 1 |
| Agents run with the vault as their working directory | Stated here only | Phase 2 |
| The vault lives inside the workspace repository by default; a referenced vault outside it is supported, with its own repository or a content-hash scan | 05 · Connector catalog | Phase 1 |
| All Jira work items in the configured projects become nodes; scope is set by JQL | 05 · Connector catalog | Phase 4 |
| Defaults chosen to be tuned on the real vault (thresholds, ranking, autonomy levels, promotion) | Settings in 01, 03, 06 | Phases 2 and 3 |

## 6. Open questions

The default applies until decided.

| # | Question | Default | Doc |
| --- | --- | --- | --- |
| Q1 | **Vault location.** Should the vault always live inside the workspace repository, or may it stay where it is and be referenced by the vault connector? | Inside for new workspaces; referenced vaults allowed | 05 |
| Q2 | **Jira scope.** Which projects and statuses are in scope first? | All items in the projects named | 05 |
| Q3 | **Agent profiles.** Which profiles first, and what may each do without approval? | One general profile with the 01 · Autonomy levels defaults | 01 |
| Q4 | **First views.** If only two Studio views could be built first, which? | Review queue and Health overview (the Ingest view may compete) | 02 |
| Q5 | **Hosted providers.** Is the employer comfortable with Jira content or notes being embedded by a hosted provider? | Local only | 05, 06 |
| Q6 | **Preferences.** Should agent and user preferences live as working nodes (which lose priority when unused) or in a pinned file that never decays? | Working nodes with the label `preference` | 01 |
| Q7 | **Exclusions.** Should mail and meeting content be excludable per sender before it is embedded? | Folder exclusion only | 01 |
| Q8 | **Transcripts.** How should long meeting transcripts be handled? | Extraction per heading section, no size limit | 01 |
| Q9 | **Batch revert.** Can any past ingest batch be reverted, or only the latest? | Any, as long as later changes do not conflict | 01 |
| Q10 | **First viewpoints.** Which stakeholder questions are the first three viewpoints? | None until the first model is applied | 01 |
| Q11 | **Later connectors.** Which platforms come after the v1 set (for example SharePoint, Azure DevOps, Miro, Productboard), and when does Confluence sync start? | None until phase 5 | 05 |
| Q12 | **Diagram export.** Should a diagram viewpoint export as an image? | Not in v1; an image export is a small later addition | 02 |
| Q13 | **Specific domain dashboards.** Which other domains besides Organization and Strategy get a specific dashboard first (for example a process map for Processes, a product tree for Portfolio)? | The generic dashboard | 02 |

**Gaps noted while splitting** (not open questions in v4.1; to be specified): supported operating systems and the platform's CI and release process (→ 06); interface payload schemas, error codes and connector mapping syntax (→ 05); UX empty and error states and accessibility criteria (→ 02). Add them to the design gap list when confirmed.

## 7. Risks and delivery constraints

Derived from the assumptions and non-goals above.

- **Technology fit.** The storage layer depends on extension behavior not yet verified (section 5). Mitigation: adapters hide the database, Phase 1 verifies first.
- **Untuned defaults.** Thresholds, ranking and autonomy are assumptions. Mitigation: all are settings; the benchmark and the Completeness view provide feedback.
- **Single maintainer.** v1 serves one person who also maintains the model, so review backlog is the delivery bottleneck. Mitigation: confidence thresholds, bulk accept, graduation per folder and the promotion and inbox backlog checks.
- **Employer data constraints.** Company content may not be copyable or hostable externally (→ 06 · Operational security). Mitigation: local-first, anonymized fixtures, hosted providers off by default.
- **Scope creep toward replacing platforms.** Held back by the non-goals (→ 00 · Scope and boundaries).
- **Studio dependence on caid.** The thin front end cannot work without the service (→ 04 · Architecture decisions and trade-offs).

## 8. Delivery status

**Phases.** v4.1 records no status per phase. Update this table as work starts.

| Phase | Status |
| --- | --- |
| 0 to 6 | Not recorded |

**Specification.** The v4.1 amendments (domain dashboards, theme and highlight color, Confluence agent search, vault-file evidence, Relation vocabulary in Phase 3, Slice modes, model proposal, retire and conflict surfaces, two additional health checks) are merged into rev 4.1 and into the modules in this set. The specification is now split into the eight documents 00 to 07.

**Studio design canvas** (status as of Nov 19, 2026, from the v4.1 amendments review). Done:

| Item | What changed |
| --- | --- |
| C1 | Mock front matter in Ingest and the Note tab uses `title, note_kind, status, summary, entity_id, related_entity_ids, source_refs`; no `domain`, no typed edges |
| C2 | Diagram panel wording fixed, diff-to-apply panel, "Retire element" |
| C3 | Promotion Off/Propose/Auto replaced by the four autonomy levels; Ingest and Working memory headers show the autonomy level |
| C4 | Confluence evidence is "agent: Confluence search" with page links; no connector reading content; pipeline stage 4 reworded |
| C5, C6 | Confluence publish, Inbox classification and Viewpoint change removed from Automations |
| C7, C8 | Health bands ok / warn / fail; staleness renamed to "not modified" |
| C9 | Git evidence replaced by vault file paths |
| C10 | American spelling applied to everything shown in the Studio |
| C11 | Default views removed from Viewpoints |
| C15 | Gap lens shows an Unchanged row |
| C19 | Supersede item RV-0314 lowered to 0.66 so it stays a proposal |
| C20, C21 | `_domain.md` hub names; tree has `TO BE SORTED`, `automations/`, `checks/`, `workspace.yaml` |
| C23, C24, C26 | Header shows rev 4.0; scan counts match the baseline; ambiguity example 0.52 / 0.46 |
| C28 | Theme variables with a highlight color picker in Settings |
| S1, S2 | Relation vocabulary is its own side-panel entry; Slice has node and question modes |
| Domains | Side-panel group; Organization org chart; Strategy wiki; other five keep the generic dashboard |
| Extras | Ingest batch history with revert and Run scan; Review diff, per-kind accept labels, "Open the note"; Working memory add item and working edges; Health 30-day trend and top problems |
| Blueprint alignment (Nov 19, 2026) | Header shows rev 4.1; Explore entry renamed Connectors; Front matter, Graph explorer, Connectors and Workspace views designed; Settings shows the full autonomy matrix and every settings key with its default, and writes `workspace.yaml` only after a diff; Ingest header defaults to `propose`; Review adds Unclassified and Model proposal kinds, and edge acceptance writes the graph, not front matter; Health lists all 23 checks in ok / warn / fail; Completeness bands read ok / warn / fail; working priorities follow the formula (C25); IN-04 is a note (C27); type labels in views (C12); catalog-only relations with *Propose model change* in diagrams and dashboards (C16); impact computed from vocabulary direction with `inverse` markers and a direction toggle (C17, C18); the question pipeline lists only saved viewpoints that name a question (C22); starter automation catalog complete; selection and focus accents follow `studio.highlight_color`; American spelling in the source, not only at runtime |

Still open in the design:

- C13 ID format in mock data: the prototype keeps short IDs (`AP-0021`) for readability instead of `XYZ-a1b2c3d4-e5f6`.
- Empty, error and loading states beyond the ones specified in 02 · States (to design with the gap list).

Further detail is in `cai-v4-design-gap-analysis.md`.

**Deployment diagram** (`design/cai-deployment-architecture.html`, aligned with 03 to 06 on Nov 19, 2026). The diagram now cites rev 4.1; shows `workspace.yaml`, `checks/` and `automations/` in the workspace; lists caid's model loading and schema generation, named query catalog and review queue; draws the org chart as a local file import rather than network traffic; notes agent search of Confluence; limits the 5-second vault poll to when the Studio is open; lists the full operational CLI; and labels the hosted model API as serving embeddings and agent steps. No blueprint change was needed.

**Studio canvas support files** (Nov 19, 2026). The design folder README, `canvas.json` and the extension map (`VSCode.dc.html`) are aligned with 02: the Studio is framed as the VS Code extension rather than a web app to migrate, the command palette lists `CAI: Open domain`, the Domains group follows the workspace model instead of a fixed seven domains and names the Organization and Strategy dashboards, and the map adds the hosted-provider indicator, diff before writing, the conflict prompt, MCP registration and the hand-off of questions to the IDE's agent. Remaining differences in `Main.dc.html` are listed in that change's pull request.

## 9. Revision history

- **4.1 (cleanup, Nov 19, 2026).** The temporary single-file `CAI Platform Specification v4.md` is removed from the repository root; the blueprint documents (00 to 07) are now the only source. No design change.
- **4.1 (modular, Nov 19, 2026).** The single-file specification is split into eight documents (00 to 07) by concern, with one owning document per fact, decisions distributed to their owners, settings distributed to their owners with an index in 06, and appendices folded into the relevant documents. No design change.
- **4.1 (Nov 19, 2026).** Domain views become domain dashboards in a Domains group of the side panel (Organization org chart, Strategy wiki browser, a read-only Relation vocabulary view with impact query); the default views leave the Viewpoints view. The Studio follows the VS Code theme with a `studio.highlight_color` setting. Confluence evidence may come from agent search, and the question-driven pipeline searches it in its agent step instead of pulling; evidence always names vault files, never Git. Slice lens has node and question modes; Matrix diagonal defined. Two new health checks (Edges missing evidence, Unmapped relations). Studio surfaces for model proposals, entity retirement and the export conflict prompt; the Studio hands questions to the IDE's agent. Decisions D31 to D35.
- **4.0 (Nov 19, 2026).** Restructured and de-duplicated the whole specification; added the settings reference, glossary, decision log and changelog; moved personal vault facts to the migration baseline document. Design changes: Confluence is link-only; the vault is a configurable connector; the CLI is reduced to an operational set with a full API and MCP mapping; autonomy is the single control and configurable from Settings; hierarchy declared in `domains.yaml` only; `type_label` replaces `kind_label`; `decisions.jsonl` added to the export; per-folder validation enforcement; explicit rules for retire versus delete, state versus cardinality, front matter versus graph, and impact direction; Studio targets VS Code first. All decisions are listed with their owning documents.
- **3.4.** Typed storage again: a node table per entity type and a relationship table per catalog relation, with generic Node and Edge projections; human-readable labels; vocabulary placeholders in the query layer.
- **3.3.** Viewpoints gain an editable diagram layout.
- **3.2.** Baseline and target `state`; configurable viewpoints; relation vocabulary and impact analysis; Completeness view gains matrix, slice and gap lenses; question-driven pipelines; ownership stays a relation.
- **3.1.** Domains: one folder tree and one hierarchy relation each, cross-domain references only by relations; domain skills; Domains view.
- **3.0.** The workspace owns the model; the engine ships methods instead of types.

## 10. Decisions owned by this document

Decisions are numbered as in the original log (D1 to D35): decisions taken in the revision 3.4 review (Nov 18 to 19, 2026), earlier defaults now settled, and the 4.1 amendments (D31 to D35). Each is held by its owning document. This document holds:

| # | Decision |
| --- | --- |
| D28 | Starter models, hierarchy required or optional, notes outside domain roots, a label per node by rule, free-form diagram shapes, rebuild on model change, Obsidian as a reading surface, mail connector, PDF text extraction: all settled in the body (optional or not in v1); no longer open. |
| D29 | Autonomy enforcement moves to Phase 1; Graph explorer and the Workspace wizard are in Phase 3. |
| D35 (part) | The Relation vocabulary view and the impact query's Studio surface are Phase 3 scope. (Other parts of D35: 01, 02.) |

**Decision index.** D1, D2, D3, D8, D10, D11, D12, D16, D17, D18, D19, D21, D22, D27, D30, D32 → 03 · D4, D9, D13, D20 → 01 · D5, D23, D25 → 00 · D6, D24 → 04 · D7 → 06 · D14, D15, D26, D31 → 05 · D33, D34 → 02 · D28, D29 → 07 · D35 → split across 01, 02 and 07.
