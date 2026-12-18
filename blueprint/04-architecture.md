---
id: "04"
title: Architecture & Technology
status: approved
owner: Architecture
last_reviewed: 2026-12-18
---

# 04 — Architecture & Technology

How the system is structured and why. Detailed mechanics live in the code; this document gives the shape and the rules that new code must respect.

## Architectural principles

1. **The graph is the source of truth for structure and memory; notes and platforms hold the detail.** The live graph is the database. Embeddings, chunks, usage counters and caches are derived and can be rebuilt.
2. **Typed storage, one search surface.** The workspace's types and relations generate the database schema; generic tables serve search and type-agnostic traversal.
3. **Native or skill, by a simple rule.** Deterministic work that needs state, indexes or identical behavior in every agent is native. Judgment and writing quality stay in skills. A skill becomes native only when its steps stop needing judgment.
4. **One workspace is one folder tree and one Git repository** for notes, model and settings. The live graph, indexes, caches and logs sit in an ignored `.state/`.
5. **Thin front end, fat service.** All logic sits in one local service (caid) used by agents, the Studio and the CLI, so they all behave identically.
6. **Agent-agnostic by contract.** Agents edit note prose as plain files and use the MCP tools for everything structural.
7. **Single writer.** The embedded database allows one writer, so one caid owns a workspace's database. A second instance, including a one-shot CLI run, defers to the running one.
8. **Loopback only, token required.** Services bind to 127.0.0.1 and require a per-session token.

## Components

| Component | Role |
| --- | --- |
| caid (`engine/`) | The local engine service and only writer of the graph: query, validate, classify, ingest, rank, promote, run checks and automations, host the review queue and connectors. HTTP on loopback |
| cai-mcp (`mcp/`) | MCP over stdio for any agent; a stateless proxy to caid, one per agent session. Its tools come from the same operation registry as the HTTP API |
| cai CLI (`cli/`) | The few commands that hooks, the OS scheduler, install and tests need; uses caid or runs one-shot |
| Studio (`studio/`) | VS Code extension; webviews that call caid through the extension host, typed from the operation registry. From the engine it imports only the client surface (`engine/api`, the model loader, the asset resolver); the extension build carries no sample data |
| Connectors (`connectors/`) | Pull or link knowledge from company platforms, behind one interface, running inside caid |
| Session recorder | Agent hooks that log which notes a session read or edited, as context for classification |
| Embedding model | Local, Ollama-compatible, started on demand; replaceable by a hosted API |
| Methods (`methods/`) | Agent-neutral guidance: one agent guide, and domain methods as modeling examples |
| Claude Code plugin (`plugin/`, `.claude-plugin/`) | The CAI skill, generated from the agent guide, and the `cai-mcp` registration |

**Typical flow.** A note changes or a source updates; the ingestion pipeline parses it, decides its domain, links or classifies it with a confidence, reconciles the result with the graph and updates the indexes. Ambiguous items land in the review queue. The next agent query sees the new context.

## Technology stack

| Concern | Choice |
| --- | --- |
| Language | TypeScript for engine and extension; connectors may wrap native or Python libraries |
| Runtime | Node.js 26 LTS for development and CI; code stays within the Node 22 API so it also runs in the VS Code extension host. npm, Vitest (D45) |
| Storage | One embedded database holding graph, vector index and full-text index, behind two interfaces (GraphStore, VectorStore). LadybugDB is the first implementation; an in-memory one serves logic tests, and a shared contract suite keeps the two alike (named queries still need the database) |
| Queries | Cypher templates from a named catalog |
| Agent interface | MCP over stdio |
| Front end | VS Code extension with webviews; Cursor after v1 (D24) |
| Graph drawing | Three libraries with separate roles, bundled in the extension (D55). 3d-force-graph (Three.js, MIT) draws the Graph explorer, including its 2D mode. React Flow (`@xyflow/react`, MIT) draws every other graph. ELK.js (`elkjs`, EPL-2.0) is only the layout engine behind React Flow: it loads on demand and runs only in a web worker, bundled inline as a blob. The build has no main-thread ELK.js: when the worker cannot start, the view shows the nodes in a grid with a message. A shared Studio module (`studio/src/graph/`) holds the visual vocabulary that both renderers use and the shared detail panel; it never imports from a view. The vsix bundles elkjs unchanged and names it in `studio/THIRD-PARTY-NOTICES.md` (D57, D61) |
| Embeddings | Local Ollama-compatible model; hosted API optional |
| Secrets | OS keychain |

## Engine and workspace boundary

The platform repository (`cai`) is portable and never contains company data; a workspace repository is per company and disposable. Test fixtures are fictional or anonymized. The blueprint lives next to the code so both change in the same pull request.

| Item | Engine | Workspace |
| --- | --- | --- |
| Domains, types, relations, prefixes, templates, expectations, viewpoints | Never | `model/` |
| How this company works in a domain | Never | `model/domains/<domain>.md` |
| The agent guide and the domain examples | `methods/` | Never |
| Notes, folder structure, org chart, products | Never | Always |
| Nodes, edges, review decisions, working memory | Never | `.state/db/` |
| Connector configuration and all settings | Defaults only | `workspace.yaml` |
| Credentials | Never | OS keychain (entry name only in the workspace) |
| Typed tables | The generator | Declared in `model/`, built in `.state/db/` |
| Health checks and automations | Built-ins | Additions in `checks/` and `automations/` |

No automated check enforces the engine side of this table (D47); reviews do.

## Key mechanisms

- **Ingestion pipeline.** Detect a change, normalize connector input, parse front matter and assign a validation tier, link or classify top-down, reconcile with the graph (add, update, supersede or ignore), resolve declared links into edges, embed what changed. Emitting an event comes later.
- **Change detection.** Git first, no always-on watcher. caid remembers the last indexed commit and re-ingests only what `git diff` and `git status` report. The check runs when caid starts and on `cai ingest run`; Git hooks that trigger it come later. A moved folder is a set of renames, so IDs survive. A vault outside Git falls back to content hashes. The trade-off: unsaved editor buffers are not seen.
- **Search.** Full-text and vector search run in parallel over nodes and are fused by reciprocal rank fusion; visibility filters apply before fusion so hidden rows never change shown rows' rank. The same runs over chunks for passages. Final rank multiplies the fused score by layer weight and priority. Search does not traverse. A hit counts as a use; caid buffers the uses and writes them in one batch every few seconds and on stop, so a search does not wait for the writer.
- **Query layer.** Graph queries run from a catalog of named, parameterized, read-only Cypher templates; no free-form write queries exist. Templates are written in terms of the relation vocabulary and expanded per workspace, so a company that names its relations differently changes no query.
- **Transactions.** Typed rows and their generic projections are written in one transaction. A graph operation that takes several writes (reconcile, supersede, realize, promote, merge) is also one transaction (D49). Ingest writes a note in two transactions: the note node with the entity it defines, then, once every changed note is in the graph, its links and chunks. Archiving a note is one transaction. Provider calls and Git commands stay outside transactions.
- **Reads beside the writer.** Writes go through one connection, one at a time. Reads run on a small pool of read connections next to it, so a health run, the explorer or a search never waits behind ingest. A read sees the last committed state; a graph operation is seen whole or not at all. Reads push their filters into the store and skip the columns they do not use. The store counts its writes as a graph version, so a result derived from the graph, such as the health checks' graph read, is reused until the next write.
- **Schema follows the model.** Applying a model change backs up the graph, builds a new database from the new schema, copies every row and swaps it in; caid then serves the new model. A model changed while caid was stopped migrates on start. A migration never drops data: a table, endpoint pair or column that still holds data blocks it (retire, don't delete).
- **Persistence.** The live graph is the database; backups are daily or manual. If `.state/` is lost, restore from a backup; derived data rebuilds.
- **Embedding** is lazy and batched: only changed notes and summaries, packed across notes into full provider batches.
- **Settings.** The engine, the CLI and the connectors read `workspace.yaml` through one loader (`engine/config/`). caid holds one copy, reads it again when the file changes and applies it from the next request; settings fixed at start (port, embedding, backups) need a restart.
- **Errors and paths.** Engine errors share one base class that names the API error code caid answers with, so caid maps them in one place. Path handling (separators, "inside this folder", domain roots in the vault) lives in one module, `engine/paths.ts`.
- **Automations** are versioned workflow files (trigger, steps, outputs, autonomy, tests) that run in caid, independent of any agent's config folder. Steps are deterministic or call a model through the configured provider.
- **Workspace isolation.** caid holds one active workspace; switching closes the previous database. Nothing is shared across workspaces.

## Security architecture

v1 has no accounts or permissions (D6), so safety comes from staying local and keeping the surface small.

- caid binds to loopback, rejects non-local origins and requires a random per-session token from a user-only file.
- Secrets stay in the OS keychain; logs redact tokens.
- **The actor header is trusted, not proven.** cai-mcp marks calls as an agent's; a caller with the token who leaves it out is the user. An agent running commands as the same OS user could bypass the autonomy levels. v1 accepts this: one local user, and cai-mcp is the contract agents are given.
- Agents get only read-only named queries, never free-form writes. Tools that change settings, autonomy or the workspace are not exposed to agents. Skills grant no permissions.
- Working memory is untrusted by default: excluded from default search until promoted.
- Studio webviews load scripts and styles only from the extension's own resources. The content security policy also allows `worker-src blob:` for the inline layout worker (D55), and no worker from any other source.
- Data leaves the machine only for a hosted provider the user chose, and the Studio shows an indicator when one is active.

## Decisions and trade-offs

**Why not an existing agent-memory layer.** Those layers extract free-form entities and own their store; CAI needs a typed core defined per workspace in a local graph it can restore. It borrows ideas instead: bitemporal edges with evidence (Graphiti), add/update/supersede/ignore reconciliation (Mem0), lexical plus vector retrieval (Hindsight), memory tiers (Letta), linking new memories to existing ones (A-MEM), checking extractions against an ontology (Cognee), and small curated, inspectable memory (Hermes).

**Design basis.** The modeling method, domains, relation vocabulary and viewpoints follow ArchiMate practice, but the platform never refers to ArchiMate in its model files, views or tools (D27). Types declare a neutral element kind, and relations declare a neutral vocabulary term (D54).

**Trade-offs taken.**

- *Two kinds of tables:* validated typed columns and precise completeness queries, at the cost of keeping projections in step.
- *Git first, no watcher:* near-zero idle cost and simple recovery, but unsaved buffers are not seen.
- *Single writer:* simple and safe, but a second instance must defer.
- *Local first:* no accounts or cloud; team sharing is left to an optional later phase.
- *Thin front end:* identical behavior everywhere; the Studio cannot work without caid.
