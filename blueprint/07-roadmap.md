---
id: "07"
title: Roadmap & Delivery
status: proposed
owner: Product management
last_reviewed: 2026-12-09
---

# 07 — Roadmap & Delivery

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This document describes the planned evolution of the product and how development is organized toward it, and is the active tracker for implementation. It is expected to change frequently; the other seven documents change only when the design changes.

**How to update.** When work starts or finishes, update the status at a glance (section 2), the phase table (section 5) and the task checkboxes (section 6). When an open question is decided, move it to the decision log (section 13) with a new decision number, update the owning document, and add one line to the change log (section 11).

## 1. Scope

Owns: phases and exit gates, v1 definition, per-phase task checklists, sequencing, assumptions still to verify, open questions and specification gaps, risks, delivery and design status, the decision log of questions resolved here, the change log, and the revision history of the specification.

## 2. Status at a glance

| | |
| --- | --- |
| **Current phase** | Phase 2 (Model and ingest) is in progress. The first model is reviewed (D48). |
| **Specification** | Rev 4.1, split into the modular documents 00 to 07; no design change pending |
| **Phase 0 tasks still open** | Set up the first workspace; move the CAI skill's guidance into `methods/`; pick the first three stakeholder questions (D39); draft the first model. The first model is reviewed (D48). |
| **Phase 1 exit gate** | Met: caid search scores 83 of 90 after a backup restore, against the keyword baseline's 80 (FEAT-014, `tests/fixtures/benchmark/v1/caid-search.json`). FEAT-016, FEAT-019 and FEAT-020 are implemented. Confirming the impact defaults against the benchmark is still open. The endpoints of 05 that no task owned yet are listed as G5 |
| **Before Phase 2 can start** | The Phase 1 exit gate is met. The first model is reviewed (D48). Phase 2 work is in progress. |
| **Open questions** | 9 open (Q2, Q4, Q7, Q8, Q9, Q11, Q12, Q13, Q14), none blocking Phase 0 |
| **Open gaps** | G2 to G5 (section 3) |
| **Revisit before real vault data enters this repository** | A safeguard against company strings in the engine: the Engine hygiene lint (D46) and health check (D47) are both dropped |
| **Last updated** | Dec 9, 2026 |

Status values used in this document: *Not started*, *In progress*, *Done*, *Blocked*.

## 3. Open questions and gaps

Only items still open are listed. Each open question's default applies until decided (→ 00 · About this specification). Resolved questions move to the decision log (section 13).

### 3.1 Open questions

| # | Question | Default until decided | Needed by | Doc |
| --- | --- | --- | --- | --- |
| Q2 | **Jira scope.** Which projects and statuses are in scope first? | All items in the projects named | Phase 4 | 05 |
| Q4 | **First views.** If only two Studio views could be built first, which? | Review queue and Health overview (the Ingest view may compete) | Phase 3 | 02 |
| Q7 | **Exclusions.** Should mail and meeting content be excludable per sender before it is embedded? | Folder exclusion only | Phase 2 | 01 |
| Q8 | **Transcripts.** How should long meeting transcripts be handled? | Extraction per heading section, no size limit | Phase 2 | 01 |
| Q9 | **Batch revert.** Can any past ingest batch be reverted, or only the latest? | Any, as long as later changes do not conflict | Phase 2 | 01 |
| Q11 | **Later connectors.** Which platforms come after the v1 set (for example SharePoint, Azure DevOps, Miro, Productboard), and when does Confluence sync start? | None until phase 5 | After Phase 5 | 05 |
| Q12 | **Diagram export.** Should a diagram viewpoint export as an image? | Not in v1; an image export is a small later addition | After v1 | 02 |
| Q13 | **Domain dashboards.** Which domains use a view kind other than the default? | The default dashboard | Phase 3 | 02 |
| Q14 | **Fallback caid.** When the open folder's session does not answer, the Studio attaches to another running caid (change log, Nov 25). Should that fallback stay? | The fallback stays | Phase 3 | 02 |

### 3.2 Open gaps

Gaps noted while splitting the specification: rev 4.1 does not specify these yet. This list replaces the separate design-gap analysis file that rev 4.1 referred to (that file is not part of the repository).

| # | Gap | Plan | Needed by | Doc |
| --- | --- | --- | --- | --- |
| G2 | **CI and release.** `.github/workflows/ci.yml` runs typecheck and the unit tests on Windows and Linux. No versioning scheme or release cadence yet. | Versioning and release cadence before the first install | Phase 5 | 06 |
| G3 | **Interface details.** Retry and rate-limit behavior for connectors, and the exact connector mapping syntax in `workspace.yaml`. Payload schemas, error codes and status conventions, pagination and API versioning are specified (FEAT-016, implemented). | Phase 4 task for connector retry, rate limits and mapping syntax | Phase 4 | 05 |
| G5 | **Endpoints without a task.** 05 · HTTP API and MCP tools lists endpoints that no phase task builds: `POST /graph/traverse` (`traverse`), `POST /nodes`, `PATCH /nodes/{id}` and `DELETE /nodes/{id}` (`create_node`, `update_node`, `delete_node`), `POST /notes/{id}/rename` and `/move` (`rename_note`, `move_note`), the health checks behind `GET /health`, `GET /events` and `POST /workspace/activate`. The others each belong to a named task (review queue, model proposal, viewpoints, connectors, automations, settings). | Proposed: traverse, node writes and note rename and move in Phase 2 with *Scan, plan and apply*; health checks in Phase 3 with the *Health overview*; events and workspace activation in Phase 3 with the Studio and the *Workspace wizard*. Needs the product owner's placement | Phase 2 | 05, 07 |
| G4 | **UX states and accessibility.** Empty and error states for the other views, loading and long-running-task feedback, and copy for common errors. The status item shows caid reachability and can start caid (FEAT-048). caid still refuses an invalid model (FEAT-005). Explicit accessibility criteria stay open (keyboard paths, screen reader labels, contrast of tints). | Phase 3 design task | Phase 3 | 02 |

## 4. Roadmap overview and v1 definition

Phases 0 to 5 plus an optional phase 6, each ending with something usable and an exit gate that must be met before the next starts.

The specification does not name an MVP or MLP separately. **v1 is the scope delivered by phases 0 to 5** (this reading is inferred from the phase list and from the "v1" non-goals in 00). Phase 6 is optional and decided after phase 5, based on demand.

## 5. Phases

| Phase | Scope | Exit gate | Status |
| --- | --- | --- | --- |
| 0. Separate | Set up the platform repository and a first workspace; move the CAI skill's generic guidance into `methods/`; draft `domains.yaml`, `types.yaml`, `relations.yaml` and the first overlays. The first model is inspired by the CAI skill and/or proposed by an agent given access to the current vault, then reviewed; this is the first migration step. Generate the synthetic benchmark: two or three fictional company workspaces under `tests/fixtures/`, each with 30 questions and known answer notes, and record the keyword-search baseline (D43) | Synthetic benchmark baseline recorded (the first model review moved to Phase 2's entry, D48) | Exit gate met; model tasks in progress alongside Phase 1 |
| 1. Engine | caid; autonomy-level enforcement; storage adapters; typed node and relationship tables generated from the model; generic Node and Edge tables (layer, validity, ranking and label columns); the Chunk table and vocabulary-aware Cypher templates; model loader and validation, including domains, roots and hierarchy relations; daily or manual graph backups and restore; generic edge model with confidence and reconciliation; hybrid search with ranking and domain filter; baseline or target state, the relation vocabulary and the impact query; working layer with `remember`, resolution and promotion settings; the vault connector with change detection; ingestion; MCP server; operational CLI | After restoring a graph backup, caid search reaches a top-5 hit rate on the synthetic benchmark at least equal to the Phase 0 keyword baseline, on the same question version (D43) | In progress; exit gate met (83 of 90, Nov 21, 2026); FEAT-016, FEAT-019 and FEAT-020 implemented; confirming the impact defaults is still open (Nov 22, 2026) |
| 2. Model and ingest | Phase 2 is in progress. The first model is reviewed (D48). Model proposal (domains, types, relations with vocabulary terms, expectations) from existing content, scan, plan and apply, domain-first classifier, extraction from meeting notes and saved emails, ingest items and batches with revert, review queue, session recorder, inbox classification, per-folder enforcement, domain methods, cross-reference method and generated domain skills | The current vault has every in-scope note resolved (linked, in the review queue, or ignored) under a reviewed model with domains; the first email replay on the real vault is recorded (D43) | In progress. The exit gate is not met. |
| 3. Studio v1 (VS Code) | Ingest (inbox and bulk adoption), Domains group with domain dashboards (generic org-chart and wiki-style view kinds) and the Relation vocabulary view with impact query, Viewpoints (create, edit, agent tools, editable diagram layout), Review queue (including model proposals), Notifications, Working memory, Settings (including the autonomy matrix and highlight color), Health overview, Front matter view, Completeness view with matrix, slice and gap lenses, Graph explorer, Workspace wizard, status bar, diagnostics | Fewer than 50 open review items and no failed check in the health overview | In progress |
| 4. Connectors and automations | Connector interface, then the reference connectors: Jira work items, Confluence links, org chart; source link integrity; connector status in the Studio; automation runner with dry-run; first automations including the domain tree review and question-driven ingestion | A Jira project is in the graph and Confluence pages are linked from notes, both from the platform | Not started |
| 5. Portability proof | Create a second, fictional workspace with a different domain set and model end to end; agent adapters for a second agent | Second workspace runs with zero engine changes | Not started |
| 6. Share and sync (optional) | Confluence pull and publish; further connectors; accounts and permissions, packaging, docs, selected views for team leads | Decided after phase 5, based on demand | Not decided |

Which document specifies each deliverable: engine and storage → 04 and 03; MCP tools, CLI and connectors → 05; Studio views → 02; ingest, review, health and automations behavior → 01; install and recovery → 06.

## 6. Phase task checklists

Tasks break the scope in section 5 into trackable items; the scope column stays the definition. Tick a box when the task is done; mark a blocked task with *(blocked: reason)*.

### Phase 0 — Separate

- [x] Set up the platform repository: TypeScript project in this repository with the 04 · Engine and workspace boundary folders; Node.js 26 LTS, npm, Vitest (D45)
- [ ] Set up the first workspace, with the current vault inside its repository (D36)
- [ ] Move the CAI skill's generic guidance into `methods/`
- [ ] Pick the first three stakeholder questions (D39)
- [ ] Draft `domains.yaml`, `types.yaml`, `relations.yaml` and the first overlays, from the CAI skill and/or an agent reading the current vault (D13), steered by the first stakeholder questions
- [x] Review the first model *(Phase 2 entry, D48; was the Phase 0 exit gate)*
- [ ] ~~Add the Engine hygiene lint in `tools/` (D44; spec FEAT-001)~~ *(dropped: built, then removed by the user's choice, D46. The repository holds only fictional fixtures, so the risk is low for now. Revisit before real vault data enters this repository)*
- [x] Set up continuous integration that runs `cai test` (G2); until the CLI exists it runs typecheck and the unit tests, on Windows and Linux
- [x] Generate the synthetic benchmark under `tests/fixtures/` (D7, D43) *(exit gate)*: three companies (ferry operator, lab-software startup, water utility), about 200 notes per vault, most of them everyday distractors (meetings, journal entries, saved emails, archived drafts); question set v1 with 10 questions per company by the vault generator and 20 by another model
  - Two or three fictional companies that differ in industry and size, each a complete fixture workspace with a vault of Markdown notes
  - 30 questions per company, with 1 to 3 known answer notes each (vault-relative paths). In Phase 1 each path maps to its note node or entity node, so both phases use the same answer key
  - A fixed mix per company: about 10 direct lookups, 8 relation or impact questions, 6 cross-domain questions, 3 target-state questions and 3 about recent work
  - Questions are phrased the way a person would ask them, not copied from note titles; at least a third are written by a different model than the one that generated the vault, or by hand
  - The question set is versioned and frozen once its baseline is recorded; a change means a new version and a new baseline run
- [x] Record the keyword baseline on the synthetic benchmark *(exit gate)*: v1 recorded and frozen in `tests/fixtures/benchmark/v1/keyword-baseline.json`, 80 of 90 (Kestrel Bay Ferries 27, Marrowfield Water 27, Pellucid Labs 26). Definition: a ranked keyword search (BM25) over each fixture vault returns its top 5 notes; a hit is at least one known answer note in the top 5; the score per company and overall is hits out of 30, logged with the question version in `tests/fixtures/`

### Phase 1 — Engine

- [x] caid service, single writer to the graph database *(FEAT-005, implemented in `engine/caid/`; `cai ingest run` through caid or one-shot: FEAT-020, implemented. Each later task adds its endpoints; those no task owns are G5)*
- [x] Autonomy-level enforcement, with one general agent profile (D29, D37) (FEAT-006, implemented in `engine/autonomy/`; the review queue and notifications that queued and reported actions land in come with Phase 2)
- [x] Storage adapters (FEAT-003, implemented in `engine/store/`)
- [x] Typed node and relationship tables generated from the model (FEAT-003)
- [x] Generic Node and Edge tables (layer, validity, ranking and label columns) (FEAT-003)
- [x] Chunk table and vocabulary-aware Cypher templates *(Chunk table built in FEAT-003; its word list and full-text index came with chunking, FEAT-013. Templates: FEAT-004, implemented in `engine/query/`)*
- [x] Model loader and validation, including domains, roots and hierarchy relations (FEAT-002, implemented in `engine/model/`; model file schemas in `schema/model/`)
- [x] Daily or manual graph backups and restore (FEAT-009, implemented in `engine/backup/` and `engine/store/backup.ts`; the `cai` commands come with the operational CLI)
- [x] Generic edge model with confidence and reconciliation (FEAT-010, implemented in `engine/graph/` and `PUT /nodes/{id}/edges`; the review queue that lists queued edges comes with Phase 2)
- [x] Hybrid search with ranking and domain filter (FEAT-008, implemented in `engine/search/` and `POST /search`; passages come from FEAT-013; query embeddings from FEAT-019)
- [x] Baseline or target state, the relation vocabulary and the `impact` query (D21) (FEAT-011, implemented in `engine/graph/state.ts`, `engine/query/impact.ts` and `POST /graph/query`)
- [ ] Confirm the impact defaults against the benchmark (D21). The benchmark runner (FEAT-014) scores search, not impact
- [x] Working layer with `remember`, resolution and promotion settings; preferences as working nodes (D38) (FEAT-012, implemented in `engine/working/`, `POST /working` and `POST /working/{id}/promote`; the candidate pass waits for the classifier, Phase 2)
- [x] Vault connector with change detection (FEAT-007, implemented in `connectors/vault/`; the hooks, the Studio poll and the check on caid start come with the CLI, ingestion and the Studio)
- [x] Ingestion (FEAT-013, implemented in `engine/ingest/` and `POST /ingest/run`: note nodes, entities from their primary notes, declared DESCRIBES links reconciled, one chunk per heading section with chunk full-text search, a catch-up run on caid start. The classifier and review queue are Phase 2; source links (`source_refs`, `jira_key`, `confluence`) come with the connector interface; embeddings from FEAT-019)
- [x] MCP server (FEAT-017, implemented in `mcp/`: `search_context`, `get_node`, `get_model`, `set_edges`, `remember`, `promote` and `impact` as a query tool; cai-mcp waits for a caid another session is starting; each later endpoint adds its tool through the operation registry)
- [x] Operational CLI (FEAT-018, implemented in `cli/`: `serve`, `check [--staged]`, `backup`, `restore`, and `ingest run [--full]` (FEAT-020); the other commands of 05 come with their tasks)
- [x] Specify payload schemas, error codes, pagination and API versioning for the HTTP API and MCP tools in 05 (G3) (FEAT-016, implemented in `engine/api/`, with `GET /node/{id}`; 05 points to it)
- [x] Benchmark runner in `tools/` that scores caid search against the synthetic benchmark's answer key (D43) (FEAT-014, implemented in `tools/benchmark/caid.ts`, `npm run benchmark:caid`)
- [x] Local embedding provider: settings, the Ollama-compatible client on `ports.embedding`, vectors in ingestion, search and `remember`, full-text fallback when the runtime is down (FEAT-019, implemented, `engine/embed/`)
- [x] Verify the Phase 1 assumptions A2, A3, A4, A6 and A9 (section 8). A2, A3, A6 and A9 checked (Nov 20 and 21, 2026); A4 holds for both ports (Nov 22, 2026)
- [x] Exit gate: after restoring a graph backup, caid search reaches a top-5 hit rate on the synthetic benchmark at least equal to the Phase 0 keyword baseline, on the same question version (met: 83 of 90 against 80 on question set v1, Nov 21, 2026, `tests/fixtures/benchmark/v1/caid-search.json`; `tools/benchmark/caid.test.ts` fails below the baseline)

### Phase 2 — Model and ingest

- [x] Entry: the first model is reviewed (D48)
- [x] Model proposal (domains, types, relations with vocabulary terms, expectations) from existing content (FEAT-022)
- [x] Scan, plan and apply (FEAT-023). Apply moves a note into the domain tree and records one Git commit.
- [x] Domain-first classifier (FEAT-024)
- [x] Extraction from meeting notes and saved emails (FEAT-025). Q7 and Q8 are not decided.
- [x] Ingest items and batches with revert (FEAT-026). Q9 is not decided. FEAT-021 ignore stays.
- [x] Review queue (FEAT-027). The queue lists stored edges, notes, promotions, merges, model proposals, and realization candidates. Reassign writes the domain.
- [x] Session recorder (FEAT-028)
- [x] Inbox classification (FEAT-029)
- [x] Per-folder enforcement (FEAT-030). Graduation writes `validation.enforced_folders`. `cai check` blocks Tier 1 errors and new unlinked notes in those folders.
- [x] Domain methods, cross-reference method and generated domain skills (FEAT-031)
- [ ] Verify assumption A5 and start tuning defaults (A8). A5 does not hold (DEV-002, Nov 24, 2026). A8 stays open.
- [ ] Email replay on the real vault (D43): take a set of real day-to-day emails, let an agent working through cai draft a response with cited node IDs, compare each with the user's own response and score it correct, partly correct or wrong. Results stay in the private migration baseline; they feed the tuning of defaults (A8). FEAT-032 scores a local file only. This checkbox stays open.
- [ ] Exit gate: every in-scope note of the current vault resolved under a reviewed model with domains; the first email replay recorded

**Status (2026-11-24).**

The review finds the ignore mark matches 01, the Phase 2 exit stays open, and the AC-013.4 buffer-pool failure stays open.
Phase 2 is in progress. The exit gate is not met. Q7, Q8 and Q9 stay open.

### Phase 3 — Studio v1 (VS Code)

- [ ] Decide which views come first (Q4) and which domains use a view kind other than the default (Q13)
- [ ] Ingest view (inbox and bulk adoption)
- [ ] Domains group with domain dashboards (generic org-chart and wiki-style view kinds) and the Relation vocabulary view with impact query (D35)
- [x] Shared UI kit and one view route. Domains is the reference view.
- [ ] Viewpoints (create, edit, agent tools, editable diagram layout)
- [ ] Review queue view (including model proposals) *(live `GET /review` and `POST /review/{id}/decide` wired; `GET /review` Cypher-filtered and coalesced; Edit remains inactive pending an edit endpoint)*
- [x] Notifications list *(`GET /notifications` in `engine/caid/notifications.ts`, live-wired in `studio/src/views/notifications/` and sidebar badge)*
- [ ] Working memory view
- [ ] Settings (including the autonomy matrix and highlight color)
- [ ] Health overview
- [ ] Front matter view
- [ ] Completeness view with matrix, slice and gap lenses
- [ ] Graph explorer and Workspace wizard (D29)
- [ ] Status bar and diagnostics
- [x] Studio caid lifecycle (FEAT-048). A trusted window starts caid when cai.autoStart is true.
- [ ] Design and build empty, error and loading states and accessibility criteria (G4)
- [ ] Exit gate: fewer than 50 open review items and no failed check in the health overview

### Phase 4 — Connectors and automations

- [ ] Connector interface; specify connector retry, rate limits and mapping syntax (G3)
- [ ] Jira work items connector (decide Q2; verify A7)
- [ ] Confluence links connector
- [ ] Org chart import
- [ ] Source link integrity
- [ ] Connector status in the Studio
- [ ] Automation runner with dry-run
- [ ] First automations, including the domain tree review and question-driven ingestion
- [ ] Exit gate: a Jira project is in the graph and Confluence pages are linked from notes, both from the platform

### Phase 5 — Portability proof

- [ ] Create a second, fictional workspace with a different domain set and model end to end (it may start from one of the synthetic benchmark companies, D43)
- [ ] Agent adapters for a second agent
- [ ] Define the versioning scheme and release cadence (G2)
- [ ] Exit gate: second workspace runs with zero engine changes

### Phase 6 — Share and sync (optional)

Decided after phase 5, based on demand (Q11). Candidate scope: Confluence pull and publish; further connectors; accounts and permissions, packaging, docs, selected views for team leads.

## 7. Sequencing and dependencies

- Phase 0 produces the benchmark that Phase 1 is measured against and the first reviewed model that Phase 2 builds on. Phase 1 develops and benchmarks the engine on the fixture models, so the model work runs alongside it and gates Phase 2 instead (D48).
- Phase 1 delivers the engine without the Studio; agents and the CLI already work through MCP.
- Phase 2 needs the engine and a reviewed model; it resolves the current vault.
- Phase 3 needs the review queue and ingest from Phase 2 to have something to show; its exit gate (fewer than 50 open review items, no failed check) assumes Phase 2 results.
- Phase 4 adds remote connectors; the vault connector is already in Phase 1. Jira and Confluence exit-gate evidence needs the connector interface first.
- Phase 5 proves the engine owns no company model by running a different workspace.
- Autonomy enforcement is in Phase 1; the Graph explorer and the Workspace wizard are in Phase 3 (D29).
- The Relation vocabulary view and the impact query's Studio surface are Phase 3 scope (D35); the `impact` query itself is Phase 1.
- Feature-level dependencies are in 01 · Feature dependencies.

## 8. Assumptions to verify

Facts stay with their owning document; this list tracks what is still an assumption.

| # | Assumption | Owner | Verify | Status |
| --- | --- | --- | --- | --- |
| A1 | The first model is drawn from the user's CAI skill and/or an agent reading the current vault, and reviewed before it is applied | 01 · Model | Phase 0 | Open |
| A2 | The embedded database's vector and full-text extensions work as described, including filtered vector search; relationship tables can span several node tables (otherwise one is generated per pair of endpoint types) | 04 · Technology stack | Phase 1 | Verified on Linux, Nov 20, 2026 (`lbug` 0.14.3, `tools/spikes/ladybug/`): one relationship table spans several node tables; vector search, filtered vector search through a projected graph and full-text search work and follow later inserts; export and import keep data and both indexes. Vector results come back unsorted, so queries order by distance. Verified on Windows and Linux CI, Nov 21, 2026 (`@ladybugdb/core` 0.22.3): the 18 store tests pass on both |
| A3 | Typed storage is worth the cost of keeping generic tables in step; if not, they shrink to the search columns only | 04 · Storage architecture | Phase 1 | Holds, Nov 21, 2026 (`tools/spikes/storage-cost/`, Linux, `@ladybugdb/core` 0.22.3): the typed row adds about 2 ms to a node write (5.9 against 3.8 ms for a generic-only working item) and about 5 ms to an edge write (15 against 10 ms), so a full rebuild of 20,000 nodes costs well under a minute more and an incremental ingest milliseconds. Ingesting a 200-note fixture vault takes about 5 s. The typed tables carry the named queries (FEAT-004), so the generic tables stay as they are |
| A4 | Ports 7421 and 11434 are defaults and changeable | 06 · Environment configuration | Phase 1 | Holds, Nov 21 and 22, 2026: 7421 is the default and caid listens on `ports.caid` from `workspace.yaml`; 11434 is the default and caid embeds through the runtime on `ports.embedding` (FEAT-019; `engine/caid/ports.test.ts`) |
| A5 | Agents run with the vault as their working directory | Stated here only | Phase 2 | Does not hold, Nov 24, 2026 (DEV-002, AC-033.1). Agents keep the process working directory. findWorkspace selects the workspace folder. The vault root is connectors.vault.root. |
| A6 | The vault lives inside the workspace repository by default; a referenced vault outside it is supported, with its own repository or a content-hash scan. The default is now decided (D36); what remains to verify is that the referenced-vault fallback works | 05 · Connector catalog | Phase 1 | Verified, Nov 21, 2026: a vault outside the workspace folder, named by an absolute `connectors.vault.root`, is ingested in Git mode when it has its own repository and by the content-hash scan when it has none, and a second run ingests only the change (AC-013.11) |
| A7 | All Jira work items in the configured projects become nodes; scope is set by JQL | 05 · Connector catalog | Phase 4 | Open |
| A8 | Defaults chosen to be tuned on the real vault (thresholds, ranking, autonomy levels, promotion) | Settings in 01, 03, 06 | Phases 2 and 3 | Open. Defaults were not tuned. One-shot cai ingest run now passes ranking.*. |
| A9 | The vector and full-text extensions can ship with the install. The `lbug` npm package does not bundle them: `INSTALL` downloads them from the vendor's extension server at runtime, which a locked-down workstation may block. Building them from the package's source works (`tools/spikes/ladybug/`); a static link into the engine's build is the other option | 04 · Technology stack, 06 · Network | Phase 1 | The user accepted the runtime download (Nov 20, 2026). CI found that the vendor's server returns 404 for `lbug` 0.14.3's build: `lbug` is a stale package name. The engine moved to LadybugDB's current package, `@ladybugdb/core` 0.22.3, whose builds the server serves (Nov 21, 2026). `CAI_LBUG_EXTENSION_DIR` loads local builds for a workstation that blocks the download. Verified, Nov 21, 2026: built from LadybugDB's repository at tag v0.22.3 (about two minutes on 4 cores, steps in `tools/spikes/ladybug/README.md`), the local builds load through `CAI_LBUG_EXTENSION_DIR` and every engine test passes on them, in a sandbox that could not reach the vendor's server. The runtime download stays the default |

## 9. Risks and delivery constraints

Derived from the assumptions and non-goals above.

- **Technology fit.** The storage layer depends on extension behavior verified on Linux only, and on a runtime download of the extensions that is accepted for now (section 8, A2 and A9). Mitigation: adapters hide the database, Phase 1 verifies first.
- **Untuned defaults.** Thresholds, ranking and autonomy are assumptions. Mitigation: all are settings; the benchmark and the Completeness view provide feedback.
- **Synthetic benchmark bias.** Questions generated together with the vault they are asked about can be easy for that generator's wording, and a benchmark tuned against can stop measuring. Mitigation: several fictional companies, questions partly written by another model or by hand, frozen versions, and the email replay on the real vault from Phase 2 (D43). Real questions the user writes down before then stay in a private held-out file next to the workspace, never in this repository or in the context of agents building the platform.
- **Single maintainer.** v1 serves one person who also maintains the model, so review backlog is the delivery bottleneck. Mitigation: confidence thresholds, bulk accept, graduation per folder and the promotion and inbox backlog checks.
- **Employer data constraints.** Company content may not be copyable or hostable externally (→ 06 · Operational security). Mitigation: local-first, fictional fixtures and a synthetic benchmark (D43), hosted providers off by default. There is no Engine hygiene lint (D46) or Engine hygiene health check (D47): while the repository holds only fictional data the risk is low, and a safeguard is revisited before any real vault data enters it.
- **Scope creep toward replacing platforms.** Held back by the non-goals (→ 00 · Scope and boundaries).
- **Studio dependence on caid.** The thin front end cannot work without the service (→ 04 · Architecture decisions and trade-offs).

## 10. Design status

Status of the design artifacts in `design/`. Changes over time are in the change log (section 11).

### 10.1 Studio design canvas

Done (from the v4.1 amendments review and the blueprint alignment of Nov 19, 2026):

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
| C23, C24, C26 | Header shows rev 4.0; scan counts match the private migration baseline; ambiguity example 0.52 / 0.46 |
| C13 | ID format settled (D42): the spec keeps `XYZ-a1b2c3d4-e5f6`; the prototype's short IDs (`AP-0021`) are an accepted illustrative shortening, noted in the design README |
| C28 | Theme variables with a highlight color picker in Settings |
| S1, S2 | Relation vocabulary is its own side-panel entry; Slice has node and question modes |
| Domains | Side-panel group; Organization org chart; Strategy wiki; other five keep the generic dashboard |
| Extras | Ingest batch history with revert and Run scan; Review diff, per-kind accept labels, "Open the note"; Working memory add item and working edges; Health 30-day trend and top problems |
| Blueprint alignment (Nov 19, 2026) | Header shows rev 4.1; Explore entry renamed Connectors; Front matter, Graph explorer, Connectors and Workspace views designed; Settings shows the full autonomy matrix and every settings key with its default, and writes `workspace.yaml` only after a diff; Ingest header defaults to `propose`; Review adds Unclassified and Model proposal kinds, and edge acceptance writes the graph, not front matter; Health lists all 23 checks in ok / warn / fail; Completeness bands read ok / warn / fail; working priorities follow the formula (C25); IN-04 is a note (C27); type labels in views (C12); catalog-only relations with *Propose model change* in diagrams and dashboards (C16); impact computed from vocabulary direction with `inverse` markers and a direction toggle (C17, C18); the question pipeline lists only saved viewpoints that name a question (C22); starter automation catalog complete; selection and focus accents follow `studio.highlight_color`; American spelling in the source, not only at runtime |
| Reconciliation (Nov 20, 2026) | Parallel edits to `design/studio/CAI Studio.html` were checked against 02. Health problem jumps open `viewpoint:<id>` (or a node). Edge acceptance writes the graph at a confidence. Phase 3 stays not started: aligning the mock does not meet its exit gate. |

Still open in the design (tracked in section 3.2):

- Empty, error and loading states beyond the ones specified in 02 · States (G4).

### 10.2 Deployment diagram

`architecture/cai-deployment-architecture.html` matches backup and restore in 06 and the CLI and v1 connectors in 05 (Nov 22, 2026). Recovery is a backup and a restore: the workspace holds git-ignored `backups/`, `.state/` is restored from a backup, and the diagram has no Git-tracked `graph/` export, no export writer and no `cai export` command. The CLI list includes `backup`, `restore` and `ingest run`. The v1 connectors drawn are the vault, Confluence links, Jira and an org-chart file; there is no Git remotes connector. The diagram cites rev 4.1; shows `workspace.yaml`, `checks/` and `automations/` in the workspace; lists caid's model loading and schema generation, named query catalog and review queue; draws the org chart as a local file import rather than network traffic; notes agent search of Confluence; limits the 5-second vault poll to when the Studio is open; and labels the hosted model API as serving embeddings and agent steps.

### 10.3 Functional map

`architecture/cai-functional-architecture.html` groups every feature spec by the job it serves (Nov 25, 2026). Write jobs own the model files, the ingest batch, the review decision, or the working layer. The graph is the source of truth. Answer, viewpoint and quality jobs read that graph. Callers share one contract. A solid chip marks an implemented spec. A dashed chip marks a proposed spec.

### 10.4 Studio canvas support files

The studio files in the repo are `design/studio/README.md`, `design/studio/CAI Studio.html`, `design/studio/VSCode.dc.html` and `design/studio/migration-to-vscode-extension.temp.md` (Nov 22, 2026). The README lists them. The extension map's restore prompt and the prototype's edge-acceptance and workspace-archive wording match backup and restore. The Studio is framed as the VS Code extension, the command palette lists `CAI: Open domain`, the Domains group follows the workspace model instead of a fixed seven domains and names the Organization and Strategy dashboards, and the map adds the hosted-provider indicator, diff before writing, the restore prompt, MCP registration and the hand-off of questions to the IDE's agent.

## 11. Change log

Newest first. One line per change to delivery status, design artifacts or this tracker; specification revisions are in section 12.

- **Dec 9, 2026.** Engine and Studio live Review queue and Notifications fixes: optimized `GET /review` by omitting unused `embedding` and `aliases_text` columns from generic node projections, pushing edge and node filters into Cypher, coalescing concurrent in-flight `review.list` calls, and scoping single-item `review.decide` lookups by review ID prefix; implemented `GET /notifications` (`notifications.list` in `engine/api/operations.ts` and `engine/caid/notifications.ts`) aggregating action log entries, ingest batches, and last ingest reports sorted newest-first; added typed `CaidResultKind` failure kinds (`timeout`, `unreachable`, `http_error`, `no_session`, `blocked_path`, `host_error`) across `studio/src/caid/` and `studio/src/host/caid-call.ts`, raised `PROBE_MS` to 2000 ms, exposed structured `caidState` on `HostReport`, invalidated panel sessions on `caid` start/stop, and refreshed sidebar badges non-blockingly without leaking fixture counts; wired `Notifications` to `GET /notifications`, added `<OfflineFixtureNotice />`, extracted `views/review/fixture.ts`, and aligned `review`, `domains`, `ingest`, `relation-vocabulary`, `working-memory`, and `completeness` so timeouts and secondary errors show error states instead of overwriting live views with fixtures.
- **Dec 9, 2026.** Studio native configuration and workspace switching (`DEV-003`, `FEAT-034` updated): removed custom `Settings` and `Workspace` webview views (`studio/src/views/settings/`, `studio/src/views/workspace/`) and the `Configure` sidebar group (leaving 5 groups: `Workflow`, `Domains`, `Explore`, `Viewpoints`, `Operate`); centralized all configurable CAI settings into VS Code's native `contributes.configuration` in `studio/package.json` (keeping `studio.highlight_color` and `cai.autoStart` unchanged); added `cai.openSettings` (`CAI: Open settings`) with a `view/title` gear icon filtering VS Code Settings to `@ext:cai.cai-studio`; and replaced `cai.switchWorkspace` with a native VS Code `QuickPick` listing discovered workspaces, `Open folder...`, `Open workspace.yaml`, and `Open CAI settings`.
- **Dec 9, 2026.** Studio sidebar and extension polish: removed the embedded `CAI` / `rev 4.0` header row so the sidebar starts directly with the workspace switcher card; switched the sidebar to a full-bleed transparent layout (`margin: 0; padding: 0; background: transparent`) inheriting the native VS Code sidebar background; removed all hard-coded design hex colors and custom font names in favor of VS Code theme variables with `studio.highlight_color` support (native theme tokens when `theme`, computed contrast foreground when hex); added native thin VS Code scrollbar styling across all Studio webviews; split a dedicated lightweight `sidebar.js` / `sidebar.css` webview bundle with embedded `#cai-initial-state` for instant first paint; and deferred startup model validation, `caid` probing, auto-start, and periodic Windows process scans off `activate()` while caching `nodeOnPath()`.
- **Dec 9, 2026.** Studio side panel upgraded from TreeView to a WebviewView (`StudioSidebarProvider`, `studio/src/sidebar/`), matching the design canvas while keeping the six collapsible section dropdowns (`Workflow`, `Domains`, `Explore`, `Viewpoints`, `Operate`, `Configure`). Includes the workspace switcher card, 16x16 SVG icons, orange count badges with live caid data and fixture fallbacks, `+ Create new viewpoint` opening Viewpoints in create mode, saved viewpoints with outline pills, active editor panel tracking, and disabled Phase 4 entries (`Connectors`, `Automations`). Browser preview reuses the sidebar component. FEAT-034 updated.

- **Nov 30, 2026.** Studio browser preview check. The extension build, the webview build and the preview dev server (`npm --prefix studio run preview`) work, and all 13 views render in a browser on fixture data. Two Studio test files had drifted (`front-matter`, `graph-explorer`) and are fixed: 372 of 372 Studio tests pass and the Studio typecheck is clean. The preview now passes the `filter` query like the webview (`?view=completeness&filter=<domain>`, `?view=viewpoints&filter=<id>`). Open findings: CI does not run the Studio; the preview cannot reach a live caid (no CORS headers, no token source); `vite build` of the preview emits a bundle that cannot load views.
- **Nov 30, 2026.** Studio Review queue (FEAT-038 behaviour 32): Open the note now works. The webview sends `cai-open-note`, and the host opens the file only when it is inside the vault root. Reassign now shows the new domain. An unlinked note stays in the queue. The view says why Edit and bulk accept are inactive. Reassign preselects only a proposed domain. Without a proposal, Reassign stays inactive until the user chooses a domain. Notifications, Domains, Health, Completeness and Graph explorer now send their open and jump actions to the host. A node id opens the note of the node through `GET /node/{id}`. The owner decided that `model/` is a second trusted folder. One rule in `studio/src/host/open-note.ts` allows a file when its real path is inside the vault root or the `model/` root and the file exists. A `model/` file opens read-only when VS Code allows it. Domains "Open overlay", Completeness "Open expectations.yaml", and Notifications file links use this rule. Another path is refused with a warning. `cai-open-view` opens another Studio view and now carries an optional filter: Domains "Open in Completeness" passes the domain, and a Health viewpoint problem opens Viewpoints at that viewpoint. Health "Show in Problems" now sends `cai-show-problems` and the host shows the Problems panel. The host publishes no diagnostics, because the rows are fixture data (FEAT-042). The `cai-open` window event is removed. FEAT-039 *Jump host* is decided, with a proposal for 05 (approved).
- **Nov 28, 2026.** The fixes for the deep C4 review are partly done and not committed. Done: points 1, 2, 13, 14, 16, 18 to 21, and 26 to 28. `POST /graph/query` now returns at most 500 rows. Studio: `useCaidLoad` keeps no fixture on an error, and the Workspace view shows the sample label. Not done: points 3 to 10, 15, 17, 22 to 25, 29 to 31, 33, 35, 37 to 39, and the other lower-severity points. Points 32, 34 and 36 are partly done. The store has `countUse`, but search does not call it yet. After a backup restore, caid search scores 82 of 90, against the keyword baseline's 80. The Phase 1 exit gate stays met. Question MFW-06 leaves the top 5. `caid-search.json` keeps the recorded 83.
- **Nov 28, 2026.** Four validators checked the deep C4 review (`architecture/analysis/28112026_deep-C4-analysis.md`) against the code at `31bd3b4`. The report removes 3 points and rewrites 14 points. FEAT-008, FEAT-016, FEAT-017, FEAT-019, FEAT-023, FEAT-026, FEAT-027, FEAT-029, FEAT-035, FEAT-038 and FEAT-047 hold the validated rules. The code does not follow them yet. The product owner accepted the review proposals P1 to P9, with P8 as option B. 02, 03, 04 and 05 now hold P1 to P7 and P9. FEAT-023, FEAT-026 and FEAT-035 add the graph changes to the batch record and the batch history. A new open question asks whether the Studio keeps the fallback caid.
- **Nov 28, 2026.** Review queue accents follow `studio.highlight_color`. Diff lines use added, removed, and changed text colors. An evidence reference uses the link color.
- **Nov 28, 2026.** The Review queue list and detail sit side by side. Filter chips show a space before the count. Bulk accept offers 0.80, 0.85, and 0.90. The detail pane keeps the existing decide calls.
- **Nov 28, 2026.** FEAT-048 is approved. A trusted window starts caid when `cai.autoStart` is true. 02, 05, and 06 match that build.
- **Nov 28, 2026.** Each domain opens as its own editor tab. The Domains view no longer switches domains inside the page. The Domains page no longer shows a title, a description, or the root folder line.
- **Nov 28, 2026.** Ingest, Review, Notifications, Working memory, Relation vocabulary, Viewpoints, Health, Front matter, Completeness, Graph explorer, Settings, and Workspace use the shared UI kit. Each view keeps its 02 job. Colors stay on the VS Code theme.
- **Nov 27, 2026.** The Studio adds a shared UI kit and one view route. Domains is the reference view. Colors stay on the VS Code theme. A short addition to 02 section 3 is proposed. It names the shared parts. It adds no second palette.
- **Nov 25, 2026.** The host reads the running cai serve when the open folder session does not answer. A view shows fixture rows only when no session answers.
- **Nov 25, 2026.** Studio views that call caid share one host session. The host reads the port and the token from the session file. The session is the one the Workspace view uses. A view shows fixture rows only when that session does not answer.
- **Nov 25, 2026.** The functional map groups every feature spec by the job it serves and the record it writes (`architecture/cai-functional-architecture.html`). 04 points to the map. Section 10.3 records it.
- **Nov 25, 2026.** The product owner confirms the first model review. The Phase 0 review task and the Phase 2 entry are checked.
- **Nov 25, 2026.** FEAT-023, FEAT-027, FEAT-030 and FEAT-031 now match the code. Section 5 says Phase 2 is in progress while the first model review stays open.
- **Nov 25, 2026.** Phase 2 is in progress. Apply moves files and records a Git commit. The review queue stores the 01 ·8 items and re-checks promote, merge, realize, and model change. Graduation writes `validation.enforced_folders`. `cai check` blocks in those folders. Specs stay proposed. The Phase 2 entry and the exit gate stay open.
- **Nov 24, 2026.** Phase 2 records FEAT-022, FEAT-023, FEAT-024, FEAT-025, FEAT-026, FEAT-027, FEAT-028, FEAT-029, FEAT-030, FEAT-031, FEAT-032 and FEAT-033. The exit gate stays open. Q7, Q8 and Q9 stay open.
- **Nov 24, 2026.** Phase 2 stays not started. The first model review stays open. An agent ignore is queued. The ignore mark stays one generic `props.ignored` value.
- **Nov 24, 2026.** A typed node read reports `ignored` as true when generic props hold that mark. The mark stays on the generic row. The Note table has no `ignored` column.
- **Nov 24, 2026.** `POST /ingest/items/{id}/decide` ignores one note. The handler stores `props.ignored` as true. Confirm, reject, merge and reassign stay out of this slice. The unlinked report skips that mark.
- **Nov 23, 2026.** Tests get 30 seconds each, and their setup and cleanup hooks get 30 seconds too (`vitest.config.ts`). Before this, Vitest's 5-second default turned Windows CI red on `main` and on open pull requests. The tests that timed out were ones that open LadybugDB (ingestion, the API on caid, the caid ports). They take about 1.5 seconds on a Windows runner and slow to 4 to 6 seconds while other test files run in parallel. Tests that set their own timeout keep it.
- **Nov 23, 2026.** Stored priority is now kept current as 03 · Priority and 04 · Search require: an ingest run recomputes it after its cursor is saved, and caid recomputes it once a day on its own schedule (`.state/cache/priority-recompute.json`), independent of daily backups. Hierarchy type labels follow hierarchy edge writes, baseline edges only, and are recomputed on open when the model's labels change (`engine/store/`).
- **Nov 22, 2026.** Documentation aligned with the implemented engine and the approved recovery model. The deployment diagram, the studio extension map and the studio prototype describe backup and restore, and the diagram's v1 connectors are the vault, Confluence links, Jira and an org-chart file. The roadmap marks FEAT-016 and FEAT-019 implemented, records `.github/workflows/ci.yml`, and leaves connector retry, rate limits and mapping syntax as the rest of G3. 01's inventory includes FEAT-019 and FEAT-020, and the working-layer candidate pass starts in Phase 2. 04's search steps no longer traverse. 03's note row matches `engine/store/schema.ts`. Code fixes for the audit are separate pull requests.
- **Nov 22, 2026.** Phase 1 review of the graph and storage slice, fixes decided by the user (D49): `GraphStore.atomic` makes reconcile, supersede, realization, `remember`, promotion and merge one transaction each; accepting a queued edge sets its confidence to 1 so it leaves the review queue (`acceptEdge`, FEAT-010 behaviour 10); a user's `PUT /nodes/{id}/edges` revives a rejected edge; a `not-core` finding follows the warning/error rule; promotion below `confidence.floor` is refused and a queued promote or merge needs a live working node (FEAT-012); backups into one folder run one at a time, a failed restore swap puts the live database back, and `backup.dir` may be a sibling such as `.state-archive/` (FEAT-009); an unreadable database lock counts as held for 10 seconds, and `replaceNode` keeps a node's embedding when none is passed (FEAT-003). This cloud session could not reach LadybugDB's extension server, so the database tests ran locally without the vector and full-text extensions and in full on CI.
- **Nov 22, 2026.** Graph domain audit fixes (FEAT-008, FEAT-010 to FEAT-012, FEAT-019): `set_edges` gates every edge before it writes and commits the request in one transaction; impact refuses a null edge confidence; reviving a rejected edge keeps the higher confidence; promotion embeds title and summary when an embedder is available; a returned search hit, and a returned passage's note, counts as a use (`last_seen`, `use_count`, stored priority) and `recomputePriorities` is exported; `type_label` follows `label_by`, is refreshed for the subtree when a baseline hierarchy edge changes, and is recomputed on open when a type's label rules change.

- **Nov 22, 2026.** Blueprint review of Phase 1 ingestion, search, embedding and the benchmark, with every finding fixed in one pull request (`engine/ingest/`, `engine/search/`, `engine/embed/`): rewriting a note keeps its aliases, usage and priority; moving an `entity_id` between notes in one run is no duplicate; notes that named an entity before it existed are linked when a later run creates it (`relinked` in the report); DESCRIBES links go through the edge rules with a state; the candidate escalation stops at 25,600; `nomic-embed-text` gets its query and document prefixes (`embedding.query_prefix` and `embedding.document_prefix` added to 06) and search waits at most 15 seconds for a query vector; the heading parser keeps a `#` inside a heading and closes fences only on a matching fence; `type` filters passages by the entity types of their note; 05 says `as_of` is not accepted yet; FEAT-019 is marked implemented. Embeddings made before the prefixes need one full ingestion. The recorded 83 of 90 is still the full-text score; `npm run benchmark:caid -- --embed` scores hybrid search against a local runtime and records it separately.
- **Nov 22, 2026.** Fixes from the Phase 1 blueprint review of the service and interfaces, approved by the product owner: `set_edges` checks `edge.supersede` when an edge would supersede a core edge (FEAT-010 behaviour 9, AC-010.11); cai-mcp keeps waiting when another process holds the database while it starts caid (FEAT-017, AC-017.8); `cai` and `cai-mcp` refuse a value option without its value (AC-017.9, AC-018.1). Docs follow the code: a held-back action answers `200` with `status: queued` rather than `202` (FEAT-016 behaviour 5, 05 · Error handling), `vault-unreadable` joins FEAT-016's error table, 04 · Security architecture names the trusted actor header as an accepted v1 limit. FEAT-020 approved by merging PR #30 (status implemented).
- **Nov 22, 2026.** Specs FEAT-019 Local embedding provider and FEAT-020 `cai ingest run` proposed, and built alongside them for review. FEAT-019 (`engine/embed/`): caid reads `embedding.provider` (`local`, or the proposed `none`), `ports.embedding`, the proposed `embedding.model` (default `nomic-embed-text`, added to 06), `embedding.idle_minutes` and `embedding.dimensions`, creates the database with that size, and embeds through the Ollama-compatible runtime on 127.0.0.1 for ingestion, search and `remember`; when the runtime is down, ingestion warns once (`embedding.unavailable`) and everything works on full text. The benchmark runner keeps embedding off, so its score stays the full-text one. A4 verified for `ports.embedding`, so the assumptions task is done. FEAT-020 (`cli/`): `cai ingest run [--full]` through the running caid or one-shot, the piece of the caid service task that was still missing (FEAT-018 had left it to ingestion); the caid service task is done, and the 05 endpoints no task owns are listed as gap G5 with a proposed placement. This cloud session could not reach LadybugDB's extension server, so the database tests ran on CI.

- **Nov 21, 2026.** FEAT-010 to FEAT-012 and FEAT-016 to FEAT-018 approved by the user by merging them (status implemented); FEAT-013 and FEAT-014 are marked implemented in their own pull request, so merging it approves them. The edge model, baseline and target with impact, working layer, MCP server, operational CLI, API contract, ingestion and benchmark runner tasks are done, and the Phase 1 exit gate is ticked.
- **Nov 21, 2026.** Specs FEAT-013 Ingestion of vault changes, with chunking, and FEAT-014 Benchmark runner for caid search proposed, and built alongside them for review. Ingestion (`engine/ingest/`): every text note becomes a note node; a note's `entity_id` creates or updates that entity and a primary DESCRIBES link, `related_entity_ids` become supporting links, and the open links always match the front matter; one chunk per heading section, with the section's words stored sorted (`Chunk.terms`, so no note text is in the graph) behind a new `chunk_text` full-text index (schema version 2); search returns passages; caid serves `POST /ingest/run` and catches up on start. The runner (`npm run benchmark:caid`) ingests each fixture through caid, backs it up, deletes `.state/`, restores and asks every question: 83 of 90 on question set v1 against the keyword baseline's 80, so the Phase 1 exit gate is met on review. Assumptions A3 (holds), A6 and A9 verified and A4 verified for caid (section 8).
- **Nov 21, 2026.** FEAT-006 to FEAT-009 approved by the user by merging them (status implemented); the autonomy, backup, hybrid search and vault connector tasks are done. Three specs proposed and built alongside them for review in one bundle: FEAT-010 Generic edge model with confidence and reconciliation (`engine/graph/`: the confidence floor, catalog checks as warning or error by `confidence.trusted`, add, update, supersede and ignore within one state, rejected edges not revived by automation, `PUT /nodes/{id}/edges`; the store gains `updateNode`, `updateEdge`, `findNodes` and `findEdges`); FEAT-011 Baseline and target state, the relation vocabulary and the impact query (baseline never depends on target, realization of a confirmed target element, the catalog by term in `GET /model`, `impact` through `POST /graph/query` with the travel of 03 · Impact semantics, default depth 3); FEAT-012 Working layer with remember, resolution and promotion (`POST /working` with exact-match reuse and merge proposals, promotion candidates, promote and merge with working edges following, `POST /working/{id}/promote` behind the autonomy gate). This cloud session could not reach LadybugDB's extension server, so the database tests ran locally without the vector and full-text extensions and in full on CI.
- **Nov 21, 2026.** Specs FEAT-016 API contract, FEAT-017 MCP server and FEAT-018 Operational CLI proposed, and built alongside them for review. FEAT-016 (`engine/api/`): an operation registry that holds each endpoint's request and response schemas (a JSON Schema subset) and its MCP tool, from which caid routes and checks every request; error codes and statuses (`blocked`, `conflict`, `unavailable`, `unsupported-version` and `bad-cursor` added); API version 1 in a `CAI-API-Version` header; the `CAI-Actor` and `CAI-Agent-Profile` headers for agent calls; a pagination convention and the `202` answer for queued actions for later endpoints; and `GET /node/{id}` with notes, sources and edges. FEAT-017 (`mcp/`): cai-mcp over stdio with `search_context`, `get_node` and `get_model`, starting caid on demand. FEAT-018 (`cli/`): `cai serve`, `check [--staged]`, `backup` and `restore`; the npm stand-in scripts now call it. G3 narrows to its Phase 4 part (connector retry, rate limits, mapping syntax); 05 points to FEAT-016 and lists `cai backup` and `cai restore`.
- **Nov 21, 2026.** Spec FEAT-009 Graph backups and restore proposed, and built alongside it in `engine/backup/` and `engine/store/backup.ts` for review: one Parquet file per table and endpoint pair plus a manifest, a daily backup while caid runs, `POST /graph/backup`, retention of `backup.keep` daily backups, and a restore (caid stopped) that rebuilds the tables and indexes beside the live database and swaps it in only when every row count matches. LadybugDB 0.22.3's `EXPORT DATABASE` refuses relationship tables with several endpoint pairs, so the A2 finding on export and import applies to `lbug` 0.14.3 only.
- **Nov 21, 2026.** Spec FEAT-008 Hybrid search with ranking and domain filter proposed, and built alongside it in `engine/search/` for review: full-text and vector matches on the Node table fused by reciprocal rank fusion (k = 60), the default visibility and the kind, layer, type, domain, folder and minimum-confidence filters, more candidates when filters drop too many, rank `fused_score × layer_weight × priority` with 03 · Priority's formula when no priority is stored, flags below `confidence.trusted`, and `POST /search` in caid. Proposed defaults: `ranking.core.*` and `ranking.working.*` settings, archived nodes not searchable. Passages wait for chunking (Ingestion) and query embeddings for the embedding provider, so caid search is full-text only for now.
- **Nov 21, 2026.** Spec FEAT-007 Vault connector with change detection proposed, and built alongside it in `connectors/vault/` for review: reads `connectors.vault.root` and `excluded_folders`, skips dot folders, and lists added, modified, deleted and renamed files with a SHA-256 content hash. Git mode diffs from `.state/last-commit` and includes saved but uncommitted edits (reported once, by Git blob ID); a vault outside Git falls back to a hash scan. The cursor is saved only when the caller has handled the changes. Its uncommitted and scan state live in `.state/cache/`.
- **Nov 21, 2026.** FEAT-005 approved by the user by merging it (status implemented). Spec FEAT-006 Autonomy-level enforcement and the action log proposed, and built alongside it in `engine/autonomy/` for review: class identifiers for the 16 rows of 01 · Autonomy levels, `autonomy` levels and overrides (profile, domain, input type, target type) read from `workspace.yaml` (caid refuses invalid ones, and `external.write` cannot be lifted in v1), the confidence and bulk-limit conditions of the table, one general profile, and the action log in `.state/logs/actions.jsonl` (06 · Monitoring updated). caid holds the gate for the endpoints later tasks add.
- **Nov 21, 2026.** FEAT-004 approved by the user by merging it (status implemented); the Chunk table and templates task is done. Spec FEAT-005 caid service skeleton proposed, and built alongside it in `engine/caid/` for review: caid starts on a workspace (`workspace.yaml`, model, store, query catalog), refuses an invalid one and a second instance, binds 127.0.0.1 at `ports.caid`, requires the per-session token from `.state/caid.json` (added to 06 · Storage locations), refuses non-local origins and hosts, serves `GET /workspace`, `GET /model` and `POST /graph/query` with a JSON error convention, and stops cleanly. The rest of the API, events and autonomy follow with their own tasks; G3 stays open.
- **Nov 21, 2026.** Spec FEAT-004 Named query catalog with vocabulary expansion proposed, and built alongside it in `engine/query/` for review: read-only Cypher templates with `{term:...}`, `{hierarchy:...}` and `{types:...}` placeholders expanded from the model (inverse relations matched with the arrow reversed; a term stored in both directions runs as merged branches), checked parameters, an expansion cache per catalog, and `GraphStore.readQuery`, which runs inside a read-only transaction. Seed templates `neighborhood`, `related` and `domain-tree`; `impact`, `completeness` and `gap` follow with their own tasks. The Chunk table already exists (FEAT-003); chunk text search stays with chunking.
- **Nov 21, 2026.** The storage adapters moved from the stale `lbug` npm package (0.14.3) to LadybugDB's current package, `@ladybugdb/core` 0.22.3, whose vector and fts extensions download from the vendor's server again. The store tests now pass on Windows and Linux CI, which verifies A2 on Windows. The source build of the extensions (`npm run build:extensions`) is removed; it was too slow on Windows CI.
- **Nov 20, 2026.** FEAT-003 approved by the user with the proposed defaults (`embedding.dimensions` 768 in 06; no catalog relation properties in v1, 03 corrected; the Chunk full-text index left to chunking) and implemented in `engine/store/` on `lbug` 0.14.3: GraphStore and VectorStore, the generated typed and generic tables, indexes, one-transaction projections and a single-writer lock file. The vendor's extension server returned 404 for this `lbug` build in CI, so `npm run build:extensions` builds the vector and fts extensions from the package's source (cached in CI), and the engine loads them from `.lbug-extensions/`.
- **Nov 20, 2026.** A9 accepted for now by the user: the engine keeps the runtime download of the LadybugDB extensions. Spec FEAT-003 Storage adapters and generated tables proposed, with three open questions (embedding size, relation properties, the Chunk full-text index).
- **Nov 20, 2026.** FEAT-002 Model loader and validation approved by the user, with a missing type label as a warning and no prefix format check, and implemented: `engine/model/load.ts`, JSON Schemas for the three model files in `schema/model/`, tests for AC-002.1 to AC-002.11. The three fixture models load with no findings.
- **Nov 20, 2026.** Phase 1 started by the user's choice (D48): the Phase 0 exit gate is met for the benchmark, and the first model review moves to Phase 2's entry, so the workspace, `methods/`, stakeholder-question and model tasks continue alongside Phase 1. First Phase 1 spec: FEAT-002 Model loader and validation (proposed). LadybugDB spike (`tools/spikes/ladybug/`): A2 holds on Linux; new assumption A9 on shipping the search extensions, which the npm package downloads at runtime.
- **Nov 20, 2026.** Engine hygiene health check removed from the specification by the user's choice (D47): the check leaves 01 · Health checks (now twenty-one checks), the matching target leaves 00 · Success metrics, principle 3 in 00 no longer names a check, and the references in 04, 06, `methods/README.md` and `tests/fixtures/README.md` are gone. The D44 follow-up for 01 and 06 is moot. Phase status unchanged.
- **Nov 20, 2026.** Engine hygiene lint removed by the user's choice (D46, supersedes D44): `tools/hygiene/`, the local deny list, the pre-push hook and `tools/install-hooks.ts`, the CI lint step, the `lint:hygiene` scripts and spec FEAT-001 are gone; the Phase 0 task is dropped and the lint leaves the Phase 0 exit gate. The TypeScript project, CI typecheck and unit tests, and the benchmark fixtures stay. Revisit before real vault data enters this repository.
- **Nov 20, 2026.** Phase 0 started. Platform project set up in this repository (04 and 06 drop the `cai-platform/` name; toolchain D45); Engine hygiene lint with local deny list and pre-push hook (FEAT-001, proposed); CI on Windows and Linux; synthetic benchmark fixtures and question set v1 for three fictional companies, with a BM25 runner. A first trial on vaults of about 40 notes scored 87 of 90, so by the user's choice each vault was grown to about 200 notes with distractors and more questions came from a second model; the keyword baseline on question set v1 is recorded and frozen at 80 of 90.
- **Nov 20, 2026.** Phase 0 benchmark and hygiene lint made concrete (D43, D44): a synthetic benchmark of fictional companies with a keyword-search baseline replaces "30 questions and today's top-5 hit rate"; the anonymized-vault fixtures task is dropped in favor of fictional fixtures; Phase 1's exit gate compares caid search with that baseline instead of naming `cai check`; Phase 2 adds an email replay on the real vault; the lint reads company strings from a git-ignored local list. Phase status unchanged.

- **Nov 20, 2026.** Studio prototype reconciled with the approved UX spec after parallel edits (section 10.1). Status at a glance, the phase table and the task checklists are unchanged: a mock alignment does not meet a phase exit gate.
- **Nov 20, 2026.** Added `blueprint/workflows/align.md` (`/blueprint-align`): a read-only pass for contradictions between 01–07 and the product core. Sync, audit and review stay the blueprint-to-code checks.
- **Nov 20, 2026.** Drift-review decisions applied in 01 to 07: generic dashboard view kinds, notifications separate from the review queue, note kind chosen at ingestion, evidence locators, edge confidence without a confirmed status, working-node exact match, vault file edits as ingestion, graph backups instead of a live git export, and the Git repositories connector removed from v1 scope.
- **Nov 20, 2026.** Blueprint setup slimmed to `product-blueprint` 0.3.0: the GitHub Actions, `.github/actions/`, PR template, issue forms, `scripts/`, `templates/`, `governance/`, `contracts/README.md` and the `_TEMPLATE.md` files are removed. The workflows are now plain instructions in `blueprint/workflows/` (sync, audit, review, define-feature, onboard), run on demand as `/blueprint-*` commands; no scheduled tasks are set up yet. `AGENTS.md`, the `CLAUDE.md` block and `blueprint/README.md` follow the new setup; the old `ai_workflows` front matter field is dropped. This also lands the renames and front matter from the previous entry, which had not reached `main`.
- **Nov 20, 2026.** Blueprint documents renamed to the installer's file names (`03-domain-data.md`, `04-architecture.md`, `05-interfaces.md`, `06-deployment.md`, `07-roadmap.md`; 00 to 02 unchanged) and given the installer's front matter: 00 to 06 `approved` (normative), this tracker `proposed` (not normative, changes after every task). Governance config, CODEOWNERS, the AI command prompts and the agent instructions now use the installer defaults; the blueprint structure check reports 0 errors.
- **Nov 20, 2026.** Governance and workflows added from the `product-blueprint` installer (0.2.0): `AGENTS.md`, `governance/` (ownership model, WF-00 to WF-07 specs), deterministic checks in `scripts/`, the GitHub workflows, PR template, issue forms and CODEOWNERS. The checks run in report mode and point at the existing 00 to 07 file names; the eight documents have no front matter yet, so the blueprint structure check reports them.
- **Nov 19, 2026.** G5 decided by the user: keep the hash ID format (D42); C13 closed.
- **Nov 19, 2026.** G1 decided by the user: Windows first (D41).
- **Nov 19, 2026.** Q5 decided by the user: local only for v1 (D40).
- **Nov 19, 2026.** Resolved Q1 (D36), Q3 (D37), Q6 (D38) and the timing of Q10 (D39) against 00 · Product Core; requested decisions on Q5, G1 and G5. Restructured this document into a tracker: status at a glance, per-phase task checklists, open questions and gaps with a "needed by" phase, numbered assumptions with status, decision log and change log. The references to the design-gap analysis and migration baseline files, which are not in the repository, are resolved: gaps are tracked in section 3.2, and the migration baseline is a private file outside the repository (→ 00 · About this specification).
- **Nov 19, 2026.** Studio canvas support files (README, `canvas.json`, `VSCode.dc.html`) aligned with 02 (section 10.3).
- **Nov 19, 2026.** Deployment diagram aligned with 03 to 06 (section 10.2).
- **Nov 19, 2026.** Studio prototype aligned with the blueprint (section 10.1, "Blueprint alignment").
- **Nov 19, 2026.** The v4.1 amendments (domain dashboards, theme and highlight color, Confluence agent search, vault-file evidence, Relation vocabulary in Phase 3, Slice modes, model proposal, retire and conflict surfaces, two additional health checks) are merged into rev 4.1 and into the modules in this set; the specification is split into the eight documents 00 to 07. Studio canvas items from the v4.1 amendments review done (section 10.1).

## 12. Revision history

- **4.1 (Nov 20, 2026).** Product core: v1 connectors are the vault, Confluence, Jira and an org chart import; the graph restores from a backup; the workspace has no graph export.
- **4.1 (cleanup, Nov 19, 2026).** The temporary single-file `CAI Platform Specification v4.md` is removed from the repository root; the blueprint documents (00 to 07) are now the only source. No design change.
- **4.1 (modular, Nov 19, 2026).** The single-file specification is split into eight documents (00 to 07) by concern, with one owning document per fact, decisions distributed to their owners, settings distributed to their owners with an index in 06, and appendices folded into the relevant documents. No design change.
- **4.1 (Nov 19, 2026).** Domain views become domain dashboards in a Domains group of the side panel (Organization org chart, Strategy wiki browser, a read-only Relation vocabulary view with impact query); the default views leave the Viewpoints view. The Studio follows the VS Code theme with a `studio.highlight_color` setting. Confluence evidence may come from agent search, and the question-driven pipeline searches it in its agent step instead of pulling; evidence always names vault files, never Git. Slice lens has node and question modes; Matrix diagonal defined. Two new health checks (Edges missing evidence, Unmapped relations). Studio surfaces for model proposals, entity retirement and the export conflict prompt; the Studio hands questions to the IDE's agent. Decisions D31 to D35.
- **4.0 (Nov 19, 2026).** Restructured and de-duplicated the whole specification; added the settings reference, glossary, decision log and changelog; moved personal vault facts to the migration baseline document. Design changes: Confluence is link-only; the vault is a configurable connector; the CLI is reduced to an operational set with a full API and MCP mapping; autonomy is the single control and configurable from Settings; hierarchy declared in `domains.yaml` only; `type_label` replaces `kind_label`; `decisions.jsonl` added to the export; per-folder validation enforcement; explicit rules for retire versus delete, state versus cardinality, front matter versus graph, and impact direction; Studio targets VS Code first. All decisions are listed with their owning documents.
- **3.4.** Typed storage again: a node table per entity type and a relationship table per catalog relation, with generic Node and Edge projections; human-readable labels; vocabulary placeholders in the query layer.
- **3.3.** Viewpoints gain an editable diagram layout.
- **3.2.** Baseline and target `state`; configurable viewpoints; relation vocabulary and impact analysis; Completeness view gains matrix, slice and gap lenses; question-driven pipelines; ownership stays a relation.
- **3.1.** Domains: one folder tree and one hierarchy relation each, cross-domain references only by relations; domain skills; Domains view.
- **3.0.** The workspace owns the model; the engine ships methods instead of types.

## 13. Decision log

### 13.1 Resolved open questions

Open questions decided since rev 4.1, with the reason. 00 · Product Core is the tiebreaker. Each decision is held by its owning document; this table is the log.

| Date | Was | Decision | Reason | Owner |
| --- | --- | --- | --- | --- |
| Nov 22, 2026 | Phase 1 review findings (graph and storage) | **D49.** Every graph operation of several writes runs as one store transaction; a person accepting a queued edge sets its confidence to 1, which takes it out of the review queue; a user's edge write through caid is a person's write. | Decided by the user, accepting the review's proposals. Without a transaction a failure part-way left two current edges on a cardinality-one relation; without a confidence change an accepted edge stayed in the queue, which is defined as edges stored below `confidence.trusted` (03 · Confidence). | FEAT-010, FEAT-012 (04 updated) |
| Nov 19, 2026 | Q1 Vault location | **D36.** The vault lives inside the workspace repository by default and for every new workspace. A referenced vault outside it stays supported as a fallback for a vault that cannot move. | 00 · Terminology defines the workspace as one folder and Git repository that contains the vault, and job 7 (Move) needs the workspace to be one unit. An applied batch is one Git commit of the vault's file moves and front matter (01 · Items, batches and undo), which only works when the vault is in that repository. | 05 |
| Nov 19, 2026 | Q3 Agent profiles | **D37.** v1 starts with one general agent profile that uses the default autonomy levels of 01 · Autonomy levels. Further profiles (such as a curator) are added when a skill needs one; the override mechanism is built in Phase 1 regardless. | 00 asks for graduated agent autonomy "with sensible defaults" and v1 serves one person; extra profiles add tuning work without a known need. | 01 |
| Nov 19, 2026 | Q6 Preferences | **D38.** Agent and user preferences are working nodes with the label `preference`. They rank and sink like other working items and are never deleted; there is no separate pinned file. | 00 job 2 (Remember) puts free-form knowledge in working memory ranked by recency and use; principle 8 (Rank, don't delete) and the non-goal "no automatic expiry of working memory" mean an unused preference sinks but stays. A pinned file would be a second memory store outside the graph, against 04's graph-as-source-of-truth principle. | 01 |
| Nov 19, 2026 | Q5 Hosted providers | **D40.** Local only for v1: embeddings and agent steps run on the workstation; `embedding.provider` stays `local` and `agent.provider` stays `none`. The provider settings remain, so a hosted provider can be enabled later once the employer approves it. | Decided by the user. Matches 00 principle 11 (Local first) and the employer data constraint in 06 · Operational security. | 05 |
| Nov 19, 2026 | G1 Supported operating systems | **D41.** Windows first: v1 supports Windows and uses Windows Credential Manager as the OS keychain, Task Scheduler as the OS scheduler and a Windows login item for `cai serve`. macOS and Linux come later. | Decided by the user; v1 serves one person on one workstation (00 · Target users). | 06 |
| Nov 20, 2026 | Phase 0 benchmark and baseline (vague in rev 4.1) | **D43.** The retrieval benchmark is synthetic: two or three fictional company workspaces under `tests/fixtures/`, 30 questions each with known answer notes. The Phase 0 baseline is ranked keyword search (BM25, top 5) over those vaults; Phase 1 compares caid search on the same question version. Performance on the user's real knowledge base is measured from Phase 2 by an email replay: real emails, cai's cited draft against the user's own response. | Decided by the user. In Phase 0 there is no graph, so answer keys use note paths; keyword search is repeatable and has the same shape as caid search, where an agent run varies between attempts. Real questions written now could bias platform development; a synthetic set keeps company data out of the repository and doubles as fixtures and as a start for Phase 5. | 07 |
| Nov 20, 2026 | Hygiene lint input (vague in rev 4.1) | **D44** *(superseded by D46)*. Company strings for the Engine hygiene lint come from a git-ignored local list in `tools/hygiene/`; type names are read from the active workspace's model. The full lint runs locally as a pre-push hook; CI runs it without the local list. The lint scans the whole repository, including `blueprint/` and `design/`, since platform code lives next to them. | Decided by the user. A committed list, or one kept in a CI secret, would itself put company strings outside the user's machine (00 · Boundaries). Follow-up: 01 · Health checks and 06 · Testing and release do not describe the list yet. | 07 (follow-up 01, 06) |
| Nov 20, 2026 | D44 Engine hygiene lint | **D46.** Phase 0 has no Engine hygiene lint: the lint, its local deny list, the pre-push hook and the CI lint step are removed, and the lint is no longer part of the Phase 0 exit gate. Revisit before real vault data enters this repository. The Engine hygiene health check (01 · Health checks) and the 00 · Goals target are unchanged. | Decided by the user, to keep process light. The repository holds only fictional fixtures and mock data, not the user's vault, so the risk the lint guarded against is mitigated for now. | 07 |
| Nov 20, 2026 | Engine hygiene health check (01 · Health checks, 00 · Success metrics) | **D47.** The Engine hygiene health check and its 00 · Success metrics target are removed. 00 · Boundaries and principle 3 (no company names or type names in the engine) still hold, as a design rule without an automated check. Revisit with D46 before real vault data enters this repository. | Decided by the user, following D46: without the lint the check had nothing behind it, and the risk it guards is low while the repository holds only fictional data. | 07 (00, 01, 04, 06 updated) |
| Nov 20, 2026 | Phase 0 exit gate: first model reviewed | **D48.** Phase 1 starts with the Phase 0 exit gate partly met: the benchmark baseline is recorded, and the first model review moves to Phase 2's entry. The open Phase 0 tasks (workspace, `methods/`, stakeholder questions, model draft and review) run alongside Phase 1. | Decided by the user. The engine is built and measured on the three fixture workspaces, each with its own model; the user's real model is first needed when Phase 2 resolves the current vault. | 07 |
| Nov 20, 2026 | Toolchain (not set in rev 4.1) | **D45.** Node.js 26 LTS for development and CI, with code kept to the Node 22.18 API (TypeScript runs through Node's built-in type stripping, and the Studio runs in the VS Code extension host); npm as the package manager; Vitest as the test runner. | Chosen at project setup; all three are easy to change later. npm ships with Node, which keeps a Windows install to one download (D41). | 04 |
| Nov 19, 2026 | G5 Core ID format (C13) | **D42.** Core IDs keep the 03 · IDs format `XYZ-a1b2c3d4-e5f6` (type prefix, 8 hex, 4 hex). The Studio prototype keeps short IDs such as `AP-0021` as an illustrative shortening for readability; the blueprint wins. | Decided by the user. Hash IDs can be minted by any agent or batch without a central counter and do not clash on Git merges; readable type labels cover display (03 · Entity types and human-readable labels). | 03 |
| Nov 19, 2026 | Q10 First viewpoints (timing) | **D39.** The first three stakeholder questions are chosen in Phase 0, alongside the first model, and steer it; they are saved as viewpoints once the model is applied. Which questions is the user's choice, tracked as a Phase 0 task. | 00 strategy and goals: "Question first. Work starts from a stakeholder question; the platform models and ingests just what answers it." Waiting until the model is applied (the old default) would model before asking. | 07 |

### 13.2 Decisions owned by this document

Decisions are numbered as in the original log (D1 to D35): decisions taken in the revision 3.4 review (Nov 18 to 19, 2026), earlier defaults now settled, and the 4.1 amendments (D31 to D35). New decisions continue from D36 (section 13.1). Each is held by its owning document. This document holds:

| # | Decision |
| --- | --- |
| D28 | Starter models, hierarchy required or optional, notes outside domain roots, a label per node by rule, free-form diagram shapes, rebuild on model change, Obsidian as a reading surface, mail connector, PDF text extraction: all settled in the body (optional or not in v1); no longer open. |
| D29 | Autonomy enforcement moves to Phase 1; Graph explorer and the Workspace wizard are in Phase 3. |
| D35 (part) | The Relation vocabulary view and the impact query's Studio surface are Phase 3 scope. (Other parts of D35: 01, 02.) |
| D39 | The first three stakeholder questions are chosen in Phase 0 with the first model and saved as viewpoints once it is applied (was Q10). |
| D48 | The first model review gates Phase 2 instead of Phase 1; the open Phase 0 model tasks run alongside Phase 1. |

**Decision index.** D1, D2, D3, D8, D10, D11, D12, D16, D17, D18, D19, D21, D22, D27, D30, D32, D42 → 03 · D4, D9, D13, D20, D37, D38 → 01 · D5, D23, D25 → 00 · D6, D24, D45 → 04 · D7, D41 → 06 · D14, D15, D26, D31, D36, D40 → 05 · D33, D34 → 02 · D28, D29, D39, D43, D44, D46, D47, D48 → 07 · D35 → split across 01, 02 and 07.
