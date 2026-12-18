---
id: "07"
title: Roadmap & Delivery
status: proposed
owner: Product management
last_reviewed: 2026-12-18
---

# 07 — Roadmap & Delivery

The active tracker: where the build stands, what is next, what is still undecided. Not normative.

**How to update.** When work starts or finishes, update *Status*, the phase table and the task checkboxes. When the product owner decides an open question, move it to the decision log with the next decision number. Add one short line to the change log per milestone (a phase gate, a feature approved or implemented, a decision); commit-level detail belongs in Git, not here.

## Status

- **Current phase:** Phase 2 (Model and ingest) is in progress; its exit gate is not met. Phase 3 (Studio) runs alongside it.
- **Phase 1 exit gate met:** caid search scores 83 of 90 on the synthetic benchmark after a backup restore, against the keyword baseline's 80.
- **Still open from Phase 0:** set up the first real workspace, pick the first three stakeholder questions (D39), draft the first model.
- **Fix on the next pass:** `npm run lint:deps` warns that dependency-cruiser does not support TypeScript 7.0, so the import-boundary check may miss TypeScript dependencies. Move to a TypeScript version it supports, or a dependency-cruiser release that supports 7.0.
- **Revisit before real vault data enters this repository:** there is no automated guard against company strings in the engine (D46, D47).

## Open questions

Each default applies until the product owner decides.

| # | Question | Default until decided | Needed by |
| --- | --- | --- | --- |
| Q2 | Which Jira projects and statuses are in scope first? | All items in the named projects | Phase 4 |
| Q4 | Which two Studio views come first? | Review queue and Health overview | Phase 3 |
| Q7 | Can mail and meeting content be excluded per sender before embedding? | Folder exclusion only | Phase 2 |
| Q8 | How are long meeting transcripts handled? | Extraction per heading section, no size limit | Phase 2 |
| Q9 | Can any past ingest batch be reverted, or only the latest? | Any, unless later changes conflict | Phase 2 |
| Q11 | Which connectors come after v1, and when does Confluence sync start? | None until Phase 5 | After Phase 5 |
| Q12 | Should a diagram viewpoint export as an image? | Not in v1 | After v1 |
| Q13 | Which domains get a dashboard other than the default? | The default dashboard | Phase 3 |
| Q14 | When the open folder's caid does not answer, should the Studio attach to another running caid? | Yes | Phase 3 |
| Q18 | Should `review.decide` and `node.retire` default to `propose` for agents? | No change yet: `edit_proposal` shares `review.decide`, and a node retire has no proposal form; the guide and the tool descriptions say to use them only when the user asks (D64) | Phase 2 |
## Open gaps

| # | Gap | Needed by |
| --- | --- | --- |
| G3 | Connector retry, rate limits and mapping syntax | Phase 4 |
| G4 | Empty, error and loading states, and accessibility criteria, in the Studio | Phase 3 |
| G5 | Endpoints no task builds yet: node update and hard delete, note rename and move, the event stream (spec FEAT-058, proposed), workspace activation. Graph traversal has the `neighborhood`, `related` and `domain_tree` tools (FEAT-075). Placement needs the product owner | Phase 2 |
| G6 | Retiring an entity leaves it in the front matter of the notes that declare it. An agent's ingest run does not archive a deleted note; the next run by a person does. Rejecting a link proposal leaves its key in the note. The Studio cannot edit a link role | Phase 2 |

## Phases

v1 is the scope of Phases 0 to 5. Each phase ends with something usable and an exit gate.

| Phase | Scope | Exit gate | Status |
| --- | --- | --- | --- |
| 0. Separate | Platform repository, first workspace, methods, first model, synthetic benchmark and keyword baseline (D43) | Benchmark baseline recorded (model review moved to Phase 2, D48) | Gate met; model tasks open |
| 1. Engine | caid, storage, model loader, named queries, autonomy, vault connector, hybrid search, backups, edge model, state and impact, working layer, ingestion, embeddings, API, MCP server, CLI | caid search after a backup restore at least matches the keyword baseline | Gate met; confirming impact defaults is open |
| 2. Model and ingest | Model proposal, scan/plan/apply, domain-first classifier, meeting and email extraction, batches with revert, review queue, session recorder, inbox, per-folder enforcement, the agent skill | Every in-scope note of the real vault resolved under a reviewed model; first email replay recorded | In progress |
| 3. Studio v1 | All Studio views, status bar and diagnostics, caid lifecycle | Fewer than 50 open review items and no failed health check | In progress |
| 4. Connectors and automations | Connector interface, Jira, Confluence links, org chart, source link integrity, automation runner and first automations | A Jira project in the graph and Confluence pages linked, both from the platform | Not started |
| 5. Portability proof | A second, fictional workspace with a different model; a second agent's adapters | The second workspace runs with zero engine changes | Not started |
| 6. Share and sync (optional) | Confluence pull and publish, more connectors, accounts, packaging, views for team leads | Decided after Phase 5 | Not decided |

## Phase task checklists

### Phase 0 — Separate

- [x] Platform repository and toolchain (D45)
- [ ] First workspace, with the real vault inside its repository (D36)
- [x] Move the CAI skill's generic guidance into `methods/` (the agent guide, FEAT-031)
- [ ] Pick the first three stakeholder questions (D39)
- [ ] Draft the first model (D13)
- [x] Review the first model (D48)
- [x] CI on Windows and Linux
- [x] Synthetic benchmark under `tests/fixtures/` and the keyword baseline, frozen as question set v1 (D43)

### Phase 1 — Engine

- [x] Engine tasks FEAT-002 to FEAT-020 implemented
- [x] Exit gate met (`tests/fixtures/benchmark/v1/caid-search.json`)
- [ ] Confirm the impact defaults against the benchmark (D21)

### Phase 2 — Model and ingest

- [x] Entry: first model reviewed (D48)
- [x] FEAT-021 to FEAT-031 built
- [x] Applying a model change migrates the live database (FEAT-022)
- [x] Extraction routing to core, working or review (FEAT-049, spec proposed; DEV-004 open)
- [ ] Remaining fixes from the deep C4 review (`architecture/analysis/28112026_deep-C4-analysis.md`)
- [x] In-memory store for logic tests, checked by a store contract suite against LadybugDB
- [x] Search and ingest throughput from the Dec 11 optimization review: search usage buffered, priority set-based, embeds and chunk writes batched, ingest writes grouped into transactions per note, batch Git calls async
- [x] Agents re-read edited notes as one review batch (`run_ingest`, optional paths, a direct run on request) and walk the graph with the neighborhood, related and domain-tree queries (FEAT-075)
- [x] Proposals as proposed copies; confidence as strength (FEAT-060)
- [x] Confidence means strength only: no confidence on notes and sources, unrated items, pipeline scores only in proposals, thresholds per view, a back link on replacement (FEAT-070)
- [x] `get_node` reads current links by default, with history, note link IDs, a relation filter and paging on request (FEAT-074)
- [x] Typed relations for notes and sources, and creating a source by hand (FEAT-071)
- [x] The front matter tag `cai/vault-only` counts as ignored (FEAT-021, AC-021.4)
- [x] Note links made, moved or closed in the graph are written back to the note's front matter, and ingest leaves open link proposals alone (FEAT-013, AC-013.12 to AC-013.16)
- [x] Retire an edge and change a note link's role by proposal; agents change note links through the graph (FEAT-072, D62)
- [x] Agent change sets as one review batch, agent filters and bulk decisions on the review queue, and proposals as the default agent write path (FEAT-073, D63, D64)
- [x] Apply files a linked note outside its domain root at that root, keeps a note already in its type's placement folder where it is, and scan, plan and apply select single notes by path (FEAT-023, AC-023.13 to AC-023.15)
- [ ] Element kinds (D54), spec first: an optional element kind per type in the model schema (its field name must not clash with the node `kind`), the engine's element-kind vocabulary with the vocabulary terms each element kind allows, the relation-check warning, and the two model quality checks in 01
- [ ] `propose_model_change` sets a type's description and element kind, and can add a type (spec first)
- [x] One CAI agent skill replaces the domain skills and the intent router, and the domain methods become examples; Claude Code installs it as the CAI plugin (FEAT-031 revision, FEAT-076, D65)
- [ ] Tune defaults on the real vault (A8); A5 is verified (FEAT-033)
- [ ] Email replay on the real vault (D43): the harness scores a draft from a local file (FEAT-032); the user runs the first replay privately
- [ ] Exit gate

### Phase 3 — Studio v1

- [ ] Decide Q4 and Q13
- [x] Shared UI kit and view routing
- [x] Studio typecheck, tests and build in CI on Windows and Linux
- [x] Studio build: no engine source rewriting, one React bundle, no sample data in the extension, typed caid client from the registry
- [x] Notifications list
  - [x] Design layout, named links to the Graph explorer and the editor, seen state and an unseen badge (FEAT-062, spec proposed)
- [x] Studio caid lifecycle (FEAT-048)
- [ ] Ingest view
- [ ] Domain dashboards and Relation vocabulary (D35)
- [ ] Viewpoints with the diagram editor
- [ ] Element group as a filter in the Graph explorer and as a viewpoint grouping (D54)
- [ ] Review queue view (live)
  - [x] Edit a proposal before accepting it (FEAT-061)
  - [x] Item panel draws each change as a small graph (FEAT-059)
  - [x] Ingest batches with a size limit, filters and filtered bulk accept (FEAT-069)
- [x] Engine health checks behind `GET /health`, `get_health` and `cai health` (FEAT-050, spec proposed)
- [ ] Working memory, Health overview, Front matter, Completeness views
- [x] Native settings and workspace switching (FEAT-041, D50)
- [x] Graph explorer (D29)
  - [x] 3D canvas, camera and selection on sample data (FEAT-045, spec proposed)
  - [x] Node detail panel on sample data (FEAT-053, spec proposed)
  - [x] Filters and search (FEAT-052, spec proposed); as-of on live data re-reads through caid
  - [x] Local neighborhood (FEAT-055, spec proposed); the "Local view" entry in the detail panel follows FEAT-053
  - [x] Layouts and display (FEAT-054, spec proposed)
  - [x] Path and impact (FEAT-056, spec proposed): path in the Studio over the filtered graph; impact from caid, or by the same rules on sample data
  - [x] Save filters as a viewpoint (FEAT-057, spec proposed): writes through caid's viewpoint route after the diff; the sample graph shows the diff only
  - [x] Live graph read in caid (FEAT-051, G5)
- [ ] Graph drawing (D55, D56): FEAT-062 first, then FEAT-063, then FEAT-064 to FEAT-067 in parallel
  - [x] Shared graph vocabulary, cards, 2D canvas and layout service; the 3D explorer adopts the rules (FEAT-062, implemented)
  - [x] Shared detail panel for nodes and edges, in the explorer and Completeness (FEAT-063, implemented); `GET /node/{id}` edges carry evidence, valid-from and the other end's type label and state
  - [ ] Change graph: Review queue first, then Ingest plan, Notifications, model proposals and batch revert (FEAT-064, in progress)
    - [x] Phase 1: the Review item panel draws every queue kind with the shared change graph (`studio/src/graph/change/`), and a node opens the shared detail panel; edge notes show on the line, the picked domain shows "chosen", and a proposed node with no ID opens in the shared detail panel
    - [ ] Phase 2: Ingest plan
    - [ ] Phase 3: Notifications
    - [ ] Phase 4: model proposals outside the Review queue
    - [ ] Phase 5: batch revert
  - [x] Neighborhood snippet in detail panels and the Review item panel (FEAT-065, implemented)
    - [x] Snippet in the shared detail panel of every host view except the Graph explorer, with groups above five neighbors per relation and a fixed layout without ELK.js
    - [x] Snippet under the change graph in the Review item panel (AC-065.8), folded until opened, after FEAT-064 phase 1
- [x] Store read path for the hot Phase 3 reads: filters in the store, read connections beside the writer, health graph read reused per graph version (codebase optimization review, P4 and P8)
- [x] Module structure by component: registry entries in `engine/api/ops/`, caid handlers in `engine/caid/routes/`, no feature numbers in file names, unused MCP tool files removed (codebase optimization review, P10)
- [x] Rest of the module cleanup before Phase 4: one engine error base, one workspace config loader that caid reloads when the file changes (settings apply without a restart, except port, embedding and backups), shared path helpers (codebase optimization review, B-8, B-9, C-10)
- [ ] Event stream for live views (FEAT-058, spec proposed): `GET /events` on caid, one subscription in the extension host, replaces polling (G5)
- [ ] Status bar and diagnostics (FEAT-046)
- [x] User-centred design guidance: the user at the screen, design principles and the *Designing a view* checklist in 02
- [ ] Re-check the Ingest, Working memory and Health overview designs against *Designing a view* in 02
- [ ] UX states and accessibility (G4)
- [ ] Exit gate

### Phase 4 — Connectors and automations

- [ ] Connector interface (G3)
- [ ] Jira (Q2, A7), Confluence links, org chart import
- [ ] Source link integrity and connector status in the Studio
- [ ] Automation runner with dry-run and the first automations
- [ ] Daily promotion-candidate pass
- [ ] Git hooks for the change check and the pre-commit validation
- [ ] Exit gate

### Phase 5 — Portability proof

- [ ] Second fictional workspace end to end
- [ ] Agent adapters for two agents (Claude Code done: the CAI plugin, FEAT-076)
- [x] npm package for `cai` and `cai-mcp`, and a vsix that uses it (D52); a version tag publishes both (D61)
- [ ] First public release: npm and GitHub release (D61)
- [x] Versioning and release cadence (G2, closed by D61)
- [ ] Exit gate

## Assumptions to verify

| # | Assumption | Status |
| --- | --- | --- |
| A1 | The first model comes from the CAI skill and/or an agent reading the vault, reviewed before applying | Open |
| A5 | `cai`, `cai-mcp` and caid select the workspace folder (`--workspace`, `CAI_WORKSPACE`, or the nearest folder with `workspace.yaml`); the vault is `connectors.vault.root` inside it by default | Holds (FEAT-033) |
| A7 | All Jira work items in configured projects become nodes, scoped by JQL | Open |
| A8 | Thresholds, ranking, autonomy and promotion defaults are tuned on the real vault | Open |
| A9 | The database extensions download at runtime; local builds via `CAI_LBUG_EXTENSION_DIR` are the fallback | Accepted |

A2, A3, A4 and A6 (storage behavior, cost of the generic tables, configurable ports, a vault outside the workspace) were verified in Phase 1.

## Risks

- **Untuned defaults.** Thresholds, ranking and autonomy are guesses until the real vault is ingested. All are settings.
- **Synthetic benchmark bias.** A benchmark built with its vault can flatter search. Mitigated by several companies, questions from another model or by hand, frozen versions and the real-vault email replay. Real questions stay in a private file outside this repository.
- **Single maintainer.** Review backlog is the bottleneck; review batches, filtered bulk accept and per-folder graduation keep it manageable.
- **Employer data.** Mitigated by local-first, fictional fixtures and no hosted providers.
- **Storage technology.** Extension behavior is verified on Windows and Linux CI; adapters hide the database. CI caches the downloaded extensions, so a fresh download is tested only when the database version changes.

## Design status

The Studio design canvas (`design/studio/`), deployment diagram and functional map (`architecture/`) match the blueprint as of Nov 25, 2026; the Graph explorer screen in the canvas was redrawn on Dec 11, 2026 (FEAT-045, FEAT-051 to FEAT-057), and the Review queue item panel on Dec 14, 2026 (FEAT-059). On Dec 16, 2026 the canvas got a redraw of the Review queue list, which the product owner approved as a design (FEAT-069): ingest batches as stacked rows with a batch panel, filters on kind, confidence range, domain, node and proposer, bulk accept of what the filters show, and a batch size limit. It replaces the fixed bulk thresholds of FEAT-038. The canvas still draws a checkbox per change in the batch panel, which the built view leaves out (D59). The Studio uses native VS Code settings and a workspace QuickPick instead of the designed Settings and Workspace views (D50). Short IDs in the prototype are illustrative (D42). The system overview (`design/cai-system-overview.html`) was rewritten for end users on Dec 16, 2026, after FEAT-069 and FEAT-070; it marks each part as working today, in progress or planned.

## Change log

Newest first. One line per milestone.

- **Dec 18, 2026.** FEAT-031 revised and FEAT-076 built; D65 decided: one CAI agent skill from one guide, shipped to Claude Code as a plugin.
- **Dec 18, 2026.** FEAT-073 built; D63 and D64 decided: agent change sets are one review batch, and agents propose by default.
- **Dec 18, 2026.** FEAT-075 built: `run_ingest` files graph changes as one review batch; traversal query tools.
- **Dec 18, 2026.** FEAT-072 built; D62 decided: agents change note links through the graph, and a retire is a proposal.
- **Dec 18, 2026.** FEAT-013 amended: write-back removes closed and moved note links; ingest leaves open link proposals alone.
- **Dec 17, 2026.** FEAT-074 built: `get_node` reads current links, with history on request.
- **Dec 16, 2026.** D61 decided: CAI is public under MIT, released at one version from a tag to npm (`@benvdbergh/cai`) and a GitHub release with the Studio vsix (`benvdbergh.cai-studio`); G2 closed.
- **Dec 16, 2026.** FEAT-071 built: the catalog can name `Note` and `Source` as relation ends, `create_source` adds a source once per locator, impact does not pass through notes or sources, and ingest proposes a note's one fitting catalog relation.
- **Dec 16, 2026.** FEAT-070 built: D60 in effect; unrated items, no confidence on notes and sources, a one-time migration of existence flags, pipelines always propose, `minimum_confidence.*` per reader and `classifier.*` scores replace `confidence.*`, and a replacing edge names the edge it replaced.
- **Dec 16, 2026.** FEAT-070 and FEAT-071 specs proposed: confidence is strength on an edge and relevance on an entity, notes and sources have none, thresholds belong to views (D60 proposed), and notes and sources get typed relations.
- **Dec 16, 2026.** FEAT-069 built: D59 decided and ingest runs become review batches (largest batch `cai.review.maxBatchSize`, default 15), the Review queue filters on kind, confidence, domain, node and proposer, and accepts a batch or a filtered set whatever its confidence.
- **Dec 16, 2026.** D58 decided: confidence is information, not a gate for accept; bulk accept applies to any filtered set the user confirms; 02 updated (FEAT-069 proposed).
- **Dec 16, 2026.** D57 decided: the vsix bundles elkjs while CAI is for personal local use, and ELK.js runs only in the inline worker; Q17 closed.
- **Dec 15, 2026.** FEAT-062 and FEAT-063 built: the shared graph module (`studio/src/graph/`) with cards, legend, 2D canvas, ELK.js layout in an inline web worker and the shared detail panel; the Graph explorer and Completeness adopt it, and the explorer no longer draws weak current edges as proposed (D53).
- **Dec 15, 2026.** D55 and D56 decided: three graph libraries with separate roles and one visual vocabulary, and the model chooses a domain dashboard's view kind; FEAT-062 to FEAT-068 proposed, Q15 closed, Q17 opened.
- **Dec 15, 2026.** D54 decided: each type may declare a neutral element kind; 00, 01, 03 and 04 updated, and Q16 closed.
- **Dec 15, 2026.** FEAT-061 built: the Review queue edits a proposed edge (relation, ends, direction, state, confidence) or node before accepting it.
- **Dec 15, 2026.** FEAT-060 built: suggestions are proposed copies in the graph, accept applies their values and keeps the replaced version as superseded, reject keeps the proposal as rejected, and confidence means strength (D53).
- **Dec 15, 2026.** FEAT-060 spec proposed: confidence means strength and accepting applies the proposed values (D53).
- **Dec 14, 2026.** 02 describes the user at the screen and gains principles and a *Designing a view* checklist (show the change, say what actions do, audit the data, drop what the user does not need, name data gaps), taken from the Review queue redesign; 00 sharpens the user.
- **Dec 14, 2026.** FEAT-059 built: the Review queue item panel draws each change as a small graph, and `GET /review` names the nodes, proposer and changes it needs.
- **Dec 11, 2026.** Distribution decided: one npm package plus a vsix (D52).
- **Dec 11, 2026.** Graph explorer built as a 3D view of the live graph: filters, detail panel, layouts, local view, path and impact, and saving the filters as a viewpoint (FEAT-045, FEAT-051 to FEAT-057).
- **Dec 11, 2026.** Graph explorer redesigned as a 3D view of the graph; FEAT-045 rewritten and split into FEAT-051 to FEAT-057 (proposed).
- **Dec 10, 2026.** The Health overview reads `GET /health` instead of its fixture.
- **Dec 9, 2026.** D50: native VS Code settings replace the Settings and Workspace views, and the workspace wizard is dropped; FEAT-021 to FEAT-031 marked implemented.
- **Dec 9, 2026.** FEAT-050 built: the 21 health checks of 01 run in caid, with `health.thresholds`, `health.weights`, domain cuts and a 30-day trend.
- **Dec 9, 2026.** Studio backend routes: working list and archive, node create and retire, folder graduation, saved viewpoints and the gap query (D51) are live in caid and wired to their views.
- **Dec 9, 2026.** FEAT-049 built: extracted items from a meeting note or email are routed to the core, the working layer or the review queue.
- **Dec 9, 2026.** Blueprint slimmed to high-level intent: detailed specs, settings tables and history removed in favor of the code, the operation registry and Git history.
- **Dec 9, 2026.** Studio uses native VS Code settings and workspace switching (D50); sidebar is a webview; Review queue and Notifications are live.
- **Nov 28, 2026.** FEAT-048 approved: a trusted window starts caid.
- **Nov 25, 2026.** First model review confirmed; Phase 2 in progress with FEAT-021 to FEAT-031 built.
- **Nov 22, 2026.** Phase 1 reviews done; multi-write graph operations are transactional (D49).
- **Nov 21, 2026.** Phase 1 exit gate met (83 of 90 against 80).
- **Nov 20, 2026.** Phase 0 started; synthetic benchmark and baseline recorded; Phase 1 started early (D48).
- **Nov 19, 2026.** Specification 4.1 split into the modular blueprint 00 to 07.

## Decision log

Decisions keep their numbers. The rule each one set lives in the document that owns the topic; this is the index.

| # | Decision |
| --- | --- |
| D1 | Viewpoint measures may use a numeric property of the type |
| D2 | Retire is the normal removal; hard delete is an explicit, proposed action |
| D3 | Typed edges are written to the graph, not front matter |
| D4 | The autonomy table is the single authority on automatic behavior |
| D6 | "No auth" means no accounts; a per-session token is still required |
| D7 | Test fixtures are fictional or anonymized, under `tests/fixtures/` |
| D8 | Generic tables are a projection for core and the native store for working items |
| D9 | "Stale owner sweep" becomes "Ownership sweep" |
| D10 | Staleness uses `last_modified` |
| D11 | A domain's hierarchy is declared only in `domains.yaml` |
| D12 | Cardinality, expectations and checks evaluate within one state |
| D13 | The first model is drawn from the CAI skill and/or an agent reading the vault |
| D14 | Confluence is link-only in v1 (amended by D31) |
| D15 | The CLI is an operational set only; agents use MCP |
| D16 | Hub notes are exempt from entity-link checks; member lists are generated |
| D17 | Review decisions are stored in the graph |
| D18 | Front matter is authoritative for the links it declares; rejections are not revived (a rejected proposal stays rejected under D53) |
| D19 | Validation is enforced per folder |
| D20 | Default search returns core baseline and flags core entities rated below the search's minimum confidence, which each query can set (D60) |
| D21 | Impact direction per vocabulary term is fixed; relations may be `inverse` |
| D22 | `kind_label` is renamed `type_label` |
| D23 | Studio text uses American spelling |
| D24 | VS Code first; Cursor after v1 |
| D26 | The vault is a configurable connector |
| D27 | No external framework is named in the product; the vocabulary is neutral |
| D28 | Starter models, Obsidian, mail connector, PDF extraction and similar: settled as optional or not in v1 |
| D29 | Autonomy enforcement in Phase 1; Graph explorer in Phase 3 (workspace wizard dropped by D50) |
| D30 | Systems and applications is its own reference domain |
| D31 | Agents may search Confluence for evidence; still no sync or copy |
| D32 | Git is not an evidence kind |
| D33 | Domain dashboards live in a Domains group and are not viewpoints |
| D34 | The Studio follows the VS Code theme with one accent setting |
| D35 | Slice node and question modes; the Studio never calls a model; Relation vocabulary view in Phase 3 |
| D36 | The vault lives inside the workspace repository by default |
| D37 | One general agent profile in v1 |
| D38 | Preferences are working items labeled `preference` |
| D39 | The first three stakeholder questions are chosen with the first model |
| D40 | Local only in v1: no hosted providers until the employer approves |
| D41 | Windows first |
| D42 | Core IDs keep the `XYZ-a1b2c3d4-e5f6` format |
| D43 | The retrieval benchmark is synthetic; real-vault quality is measured by email replay |
| D44 | Superseded by D46 |
| D45 | Node.js 26 LTS (Node 22 API), npm, Vitest |
| D46 | No engine hygiene lint for now |
| D47 | No engine hygiene health check for now |
| D48 | The first model review gates Phase 2, not Phase 1 |
| D49 | Multi-write graph operations are one transaction; accepting a queued edge sets confidence to 1 (both confidence parts, this one and "a promotion below `confidence.floor` is refused", are replaced by D53 and D60) |
| D50 | Settings are native VS Code settings that the Studio writes to `workspace.yaml`; a QuickPick switches workspaces; no Settings view, Workspace view or workspace wizard |
| D51 | The gap query matches target to baseline through target-state edges: a baseline node a target edge touches is carried forward |
| D52 | CAI installs as one npm package (`cai` and `cai-mcp`, bundled, LadybugDB external) plus a small vsix that uses the `cai` on PATH |
| D53 | Confidence is how strong and established an item is; accepting a proposal applies its proposed values, which can lower confidence; weak items are kept and filtered, not refused; a rejected proposal is kept as rejected and the version an accepted change replaces as superseded (product owner, PR 93 review). In effect since FEAT-060 was approved on Dec 15, 2026 |
| D54 | Each entity type may declare one element kind from a neutral, engine-owned vocabulary that follows ArchiMate practice but never names ArchiMate, like the relation vocabulary under D27, which stays unchanged. Type names stay in the company's words, domains stay business areas, and the element group derived from the element kind is only a filter and a grouping. A relation whose term the element kinds of its ends do not allow is a warning (product owner, Dec 15, 2026; input `architecture/analysis/archimate-vs-business-types.md`; resolves Q16) |
| D55 | The Studio draws the graph with three libraries with separate roles. 3d-force-graph stays the Graph explorer, for looking around the whole graph (3D, domain layers, its own 2D mode, local view, path and impact). React Flow (`@xyflow/react`, MIT) draws every other graph: snippets, change graphs, the hierarchy chart, viewpoint layouts and the diagram editor. ELK.js (`elkjs`, EPL-2.0) is only the layout engine behind React Flow, loaded on demand in a web worker; small fixed shapes may use a fixed layout. The worker is bundled inline as a blob, and the webview policy adds only `worker-src blob:` (product owner, Dec 15, 2026). Both renderers share one visual vocabulary, a node card, an edge card, one detail panel and the same hover and selection rules. The elkjs license waits for legal confirmation (Q17, closed by D57) (product owner, Dec 15, 2026; input `architecture/analysis/configurable-views-and-dashboards.md`; resolves Q15; specs FEAT-062 to FEAT-067) |
| D57 | The vsix bundles elkjs (EPL-2.0) unchanged, as its own module. ~~CAI is for the product owner's personal local use only~~ (replaced by D61). Before a vsix is published, the product owner examines the elkjs license again. ELK.js runs only in the inline web worker, and the build has no main-thread ELK.js. When the worker cannot start, the view shows the nodes in a grid with a message (product owner, Dec 16, 2026; resolves Q17; FEAT-062) |
| D58 | Confidence is information, not a gate for accepting. A low confidence records a weak link, and accepting keeps it at that confidence. The user reviews every change, one by one or as a set they confirm (an ingest batch or a filtered list), and bulk accept applies to that set whatever its confidence unless the user filters on confidence (product owner, Dec 16, 2026; FEAT-069) |
| D59 | Accepting a review batch accepts all its open changes, or only those that match the filters when a filter is on; the batch panel has no per-change checkboxes, and each change can still be decided on its own (product owner, Dec 16, 2026; FEAT-069) |
| D60 | Confidence is strength on a core edge and relevance on an entity, and nothing else: notes and sources have none, an item nobody rated is unrated, a classifier score is never written as confidence, pipelines always propose, no write is refused or gated on confidence, and each reader (impact, search flag, explorer, health check, expectations, viewpoints) takes its own minimum; a new edge that replaces an old one names it (product owner asked to build FEAT-070 and approved the new 00 principle 6, Dec 16, 2026) |
| D61 | CAI is published openly under the MIT license. Every component shares one version, set by a tag `v<major>.<minor>.<patch>`, with no release channels: the latest release is the only one. A tag publishes the engine package `@benvdbergh/cai` (`cai`, `cai-mcp`) to npm and both files to a GitHub release, where the Studio `benvdbergh.cai-studio` is installed and updated from its vsix. Open VSX and the VS Code Marketplace are optional later (Open VSX publishes once its token is set) This replaces D57's "personal local use only"; the vsix keeps elkjs unchanged and lists it in `studio/THIRD-PARTY-NOTICES.md` (product owner, Dec 16, 2026; resolves G2) |
| D62 | Agents change a note link through the graph, not the file: `set_edges` proposes a new link with its role, `propose_change` proposes a new end, a new role or a retire, and caid writes the front matter when the change applies. Editing notes at `auto` excludes the link keys. A retire is a proposal that closes the edge with no successor (product owner, Dec 17, 2026; resolves the 01 autonomy-table contradiction) |
| D63 | An agent files related proposals as one change set: always proposals, all or nothing, one review batch with source kind agent, new nodes included. Agents get FEAT-069's batch decisions through `list_review_items` filters and `resolve_review_item` bulk ids under `review.decide` (product owner, Dec 17, 2026; closes the FEAT-069 agents question) |
| D64 | Agents propose by default. An agent files changes to the core as proposals (related changes as one change set) and re-reads notes as one review batch (FEAT-075). It calls a tool that writes directly only when the user asks: `set_edges`, `create_node`, `create_source`, `retire_node`, `promote`, `resolve_review_item`, the ingest decide, apply and revert tools, and `run_ingest` with `direct`. The autonomy level still decides, and only the user raises it, in the settings or for a profile. No default level changes (product owner, Dec 17, 2026) |
| D65 | Claude Code gets the CAI skill and the `cai-mcp` registration as a plugin from the cai repository's marketplace. The plugin runs the installed engine, and its skill is generated from the agent guide. Each release tag stamps the plugin version and moves the `release` branch that users install from (product owner, Dec 17, 2026) |
