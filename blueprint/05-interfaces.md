---
id: "05"
title: Interfaces & Integrations
status: approved
owner: API / Engineering
last_reviewed: 2026-11-28
---

# 05 — Interfaces & Integrations

CAI Platform Specification · Revision 4.1 (modular) · Nov 19, 2026 · Ben

This document is the canonical source of truth for communication contracts and integration behavior: how the application talks to agents, the Studio, the command line, company platforms, model providers and agent tools.

## 1. Scope

Owns: the HTTP API, the MCP tools, the operational CLI, events, the connector interface and catalog, source links, work items, providers, agent adapters and hooks, interface error handling.

Points elsewhere for: what the operations mean for the user (→ 01), data structures behind the payloads (→ 03), how caid works inside (→ 04), where processes run (→ 06).

## 2. Interface overview

`caid` serves one active workspace at a time on 127.0.0.1:7421. Three surfaces exist for three kinds of caller:

| Surface | Used by | Why |
| --- | --- | --- |
| **MCP** (`cai-mcp`, stdio) | Agents | The one contract agents use; a faithful mirror of the API |
| **HTTP API** and server-sent events | The Studio, and cai-mcp as a stateless proxy | Views and live updates |
| **Operational CLI** (`cai`) | Git hooks, the OS scheduler, install, tests, session recorder hooks | Callers that cannot speak MCP |

The engine and extension are TypeScript; connectors can wrap native or Python libraries.

## 3. HTTP API and MCP tools

The MCP tools mirror the API for agent use. Payloads, error codes, versioning and pagination are in FEAT-016; the operation registry `engine/api/operations.ts` holds each endpoint's request and response schemas and its tool, and cai-mcp is FEAT-017. Tools that change settings, autonomy or the workspace are not exposed to agents. Every tool call is checked against the autonomy levels (→ 01 · Autonomy levels).

| Area | HTTP endpoint (Studio, cai-mcp) | MCP tool |
| --- | --- | --- |
| Workspace | `GET /workspace`, `POST /workspace/activate` | none (Studio and CLI) |
| Control | `POST /control/stop` (FEAT-048). Loopback only. The caller sends the session token. The call returns 200 and then runs `caid.stop()`. A request without the token gets 401. The route is not in the operation registry. | none (Studio) |
| Search | `POST /search`: text; filters on kind, layer, type, domain, folder, minimum confidence; `include_working`, `include_target`; `as_of` is not accepted yet (refused as `bad-param`; it comes with the edge traversal, G5); returns nodes and chunks with rank | `search_context` |
| Node | `GET /node/{id}`: node with domain, notes, sources, edges, confidence, layer, priority (FEAT-016) | `get_node` |
| Traversal | `POST /graph/traverse` | `traverse` |
| Graph backup | `POST /graph/backup`: a manual backup of the graph (FEAT-009); restoring runs with caid stopped | none (Studio and CLI) |
| Named queries | `POST /graph/query`: read-only parameterized queries from a catalog of Cypher templates (for example `completeness`, `domain-tree`, `impact`, `gap`). `POST /graph/query` returns at most 500 rows. When a query has more rows, the answer sets `truncated` to true. The store method `readQuery` has no row limit. | `impact` (others through viewpoints and the Studio) |
| Node writes | `POST /nodes`, `PATCH /nodes/{id}`, `PUT /nodes/{id}/edges` | `create_node`, `update_node`, `set_edges` |
| Hard delete | `DELETE /nodes/{id}` | `delete_node` |
| Sources | `GET /sources/{node}`, `PUT /nodes/{id}/sources` | `link_source` |
| Working memory | `POST /working`, `POST /working/{id}/promote` | `remember`, `promote` |
| Review | `GET /review`, `POST /review/{id}/decide` (FEAT-027) | `list_review_items`, `resolve_review_item` (FEAT-027) |
| Notifications | `GET /notifications` | none |
| Model | `GET /model`; `POST /model/propose` and `POST /model/apply` (FEAT-022). Apply writes the model files and returns the typed schema plan. Apply does not change the live database yet (FEAT-022). A person approves the change. Apply has no MCP tool. | `get_model`, `propose_model_change` (FEAT-022) |
| Domains | `GET /domains`, `GET /domains/{id}`, `POST /place` | `get_domain`, `where_does_this_belong` |
| Viewpoints | `GET /viewpoints`, `GET/PUT/DELETE /viewpoints/{id}`, `POST /viewpoints/{id}/run` | `list_viewpoints`, `get_viewpoint`, `save_viewpoint`, `delete_viewpoint`, `run_viewpoint` |
| Notes | `POST /notes/validate`, `POST /notes/{id}/rename`, `POST /notes/{id}/move` | `validate_notes`, `rename_note`, `move_note` |
| Ingest | `POST /ingest/run` and `GET /ingest/run` (FEAT-013). `POST /ingest/scan`, `/ingest/plan` and `/ingest/apply` (FEAT-023; dry run by default; scan has no MCP tool). `GET /ingest/items` and `POST /ingest/items` (FEAT-029; the POST has no MCP tool). `POST /ingest/items/{id}/decide` (FEAT-021). `GET /ingest/batches` and `POST /ingest/batches/{id}/revert` (FEAT-026). | `ingest_plan`, `ingest_apply` (FEAT-023), `list_ingest_items` (FEAT-029), `decide_ingest_item` (FEAT-021), `revert_ingest_batch` (FEAT-026) |
| Health | `GET /health`, `GET /health/{check}` (optionally per domain) | `health_summary` |
| Connectors | `GET /connectors`: per connector, last sync, error counts and skipped items | none |
| Automations | `GET /automations`, `POST /automations/{id}/run` | `run_automation` |
| Settings | `GET /settings`, `PUT /settings` | none |
| Events | `GET /events`: server-sent events for ingest, health, review and run status | none |

## 4. Tool notes

- `get_domain` returns what a domain skill needs: root, hierarchy levels and tree, types with placement hints and templates, the cross-domain relations leaving and entering the domain, and applicable expectations.
- `where_does_this_belong` returns domain first, then type, then folder, each with confidence.
- `rename_note` and `move_note` change files and update the note node and every inbound link.
- `save_viewpoint` validates a definition and writes `model/viewpoints/<id>.yaml`. `run_viewpoint` returns the same result the Studio shows: tree, rows, matrix, heatmap, or for a diagram the elements, relations and laid-out positions.
- `impact` takes a node ID and returns what depends on it, grouped by vocabulary term (semantics → 03 · Relations and vocabulary). Over HTTP it is `POST /graph/query` with `name: impact` and `node_id`, `direction` (`dependents` or `dependencies`), `depth` (1 to 5, default 3), `include_target`, `min_confidence` and `terms`; the rows carry each node's term (FEAT-011). `GET /model` lists the catalog by term as `vocabulary`.
- `set_edges` (`PUT /nodes/{id}/edges`) proposes each edge it names; each is reconciled as add, update, supersede or ignore and answered with its outcome (FEAT-010). It removes no edge it leaves out.
- `remember` (`POST /working`) reuses a core or working node on an exact title or alias match; `promote` (`POST /working/{id}/promote`) takes a type and confidence, or `merge_into` (FEAT-012). A promotion or merge the autonomy level queues is answered `queued`.
- `create_node` assigns the prefixed ID, applies the template and fills required fields.
- `delete_node` removes the node, its edges and its note links. Agent calls are gated at autonomy level `propose`. Retire is a status change through `PATCH /nodes/{id}`.
- `validate_notes` returns each error with field and rule.
- All other graph writes go through caid.
- `/ingest/apply` is a dry run by default.

## 5. Authentication and authorization

- **Interface access.** caid binds to 127.0.0.1, rejects non-local origins and requires a random per-session token in a user-only file. The Studio, cai-mcp and the CLI read the token from that file (design → 04 · Security architecture).
- **Authorization.** There are no accounts or roles. The only gate is the autonomy level of the action class a call belongs to (→ 01 · Autonomy levels): `auto` and `notify` calls execute; `propose` calls are queued; `blocked` calls are refused. Actions the user performs in the Studio are not agent actions and need no level.
- **Platform credentials.** Connectors authenticate to platforms with API tokens over HTTPS. Tokens live in the OS keychain under a workspace-scoped name; `workspace.yaml` holds only the entry name.
- **No external writes** of any kind in v1.

## 6. Events

`GET /events` streams server-sent events for ingest, health, review and run status. The Studio subscribes to refresh its views (→ 02).

## 7. Operational CLI

The CLI is deliberately small (first commands: FEAT-018): it exists for hooks, the OS scheduler, install and tests, none of which can speak MCP (D15). Every command works without a running daemon by running one-shot.

| Command | Used by |
| --- | --- |
| `cai setup`, `cai migrate` | Install and update (→ 06) |
| `cai serve` | Login item, manual start |
| `cai backup`, `cai restore [<backup>]` | Manual graph backup and restore (FEAT-009, FEAT-018) |
| `cai workspace new`, `use`, `archive`, `wipe` | Lifecycle (the Studio wizard calls the same operations; → 01 · Workspace lifecycle) |
| `cai ingest run [--full]` | Git hooks, OS scheduler (FEAT-020) |
| `cai check [--staged]` | Pre-commit hook |
| `cai run <automation> [--dry-run]` | OS scheduler |
| `cai test` | Fixture tests against sample workspaces |
| `cai sync-agents` | Generating agent adapters and domain skills (FEAT-031) |
| `cai session record` | Session recorder hooks (FEAT-028) |

## 8. Connector interface

One interface for every platform: **authenticate, list changes since a cursor, fetch an item, map it to notes and nodes with a source link and content hash.**

- A connector's mapping in `workspace.yaml` names the model types and relations it fills, so the engine knows no platform and no type by name. The mapped types' domains decide where a connector writes notes.
- Adding SharePoint, Azure DevOps, Miro or similar means adding a connector. Which platforms come after the v1 set is open (→ 07).
- Connectors run inside caid. Secrets live in the OS keychain.

## 9. Connector catalog (v1)

| Connector | Reads | Writes | Linked to | Sync |
| --- | --- | --- | --- | --- |
| Vault (local file system) | The configured vault root: Git diff and status, or a hash scan; the inbox and excluded folders | Notes (agents and the user, as plain files) | Note node to entity node | On change; configured by `connectors.vault.root` (D26) |
| Confluence (v1: links only) | Nothing automatically. An agent may search the linked spaces through its own tools and cite page links as evidence | Nothing | Entity node to a page, through a source node of kind `confluence_page` | A link is created when a note declares `confluence` or an agent calls `link_source`; no sync and no publish in v1, both come later |
| Jira | All work items in configured projects (JQL) | Nothing | Nodes of the mapped type with key and URL; relations as mapped | Incremental by updated timestamp, every 15 minutes while caid runs or on a scheduled one-shot |
| Org chart | CSV or JSON export from the HR system | Nothing | Nodes of the mapped types | Manual import |

**Vault connector.** Change detection mechanics are in 04 · Change detection. The vault connector does not follow a symbolic link or a junction. This rule applies to each folder along a path, including a watched folder. The inbox list and a paste use the same rule. A vault outside the workspace repository is supported; change detection then uses the vault's own repository if it has one, otherwise a content-hash scan. The vault lives inside the workspace repository by default and for every new workspace, so an ingest batch is one commit; a referenced vault is a fallback for a vault that cannot move (D36).

**Jira scope.** All work items in the configured projects become nodes; scope is set by JQL. Which projects and statuses come first is open (→ 07).

## 10. Source links

A source node has a kind, locator, content hash (where the connector fetches content) and last-synced time (fields → 03 · Storage structure). HAS_SOURCE links an entity to it, with direction `pulled` (content came from the source), `linked` (reference only) or `both`.

For Confluence in v1 every link is `linked` and carries no content hash, including pages an agent found by search. Nothing from those pages is copied into the vault: the link is the evidence.

The Source link integrity check (→ 01 · Health checks) reports linked sources that disappeared where the connector can verify, and content-hash changes for sources whose content is pulled.

## 11. Work items

A work item node is lightweight: key, URL, type, summary, cached status and parent. Its summary is embedded; its description is not. Notes can be attached for comments or research. Jira stays the system of record; the platform never writes to it in v1. Imported notes keep a source link and content hash, and local edits live in a separate local section so the next sync does not overwrite them.

## 12. Confluence and agent search

Confluence makes no calls from caid. An agent may search the linked spaces through its own tools, outside caid, and cite page links as evidence (D31). Pages found this way become linked source nodes of kind `confluence_page` and evidence on nodes (evidence rules → 03 · Columns). The question-driven pipeline's agent step may search the wikis named in `agent_search`; it has no Confluence pull (→ 01 · Question-driven pipelines).

## 13. Providers

| Provider | Purpose | Notes |
| --- | --- | --- |
| Embedding | Embeds note summaries and chunks | Default local: Ollama-compatible API on 127.0.0.1:11434; replaceable by a hosted API (`embedding.provider`). The Studio shows an indicator for a hosted provider. Client and settings: FEAT-019 |
| Model (agent steps) | Agent steps in automations | `agent.provider`, default none |

v1 is local only: no hosted embedding or model provider is configured, and the settings stay at their defaults until the employer approves a hosted provider (D40).

## 14. Agent adapters and hooks

The platform ships agent-neutral instruction files; thin adapters generate each tool's native format. Neutral definitions live in `methods/` and `automations/` in the engine and in the workspace's `model/` (including `model/domains/`) and `automations/`. Adapters are generated by `cai sync-agents` and are build output, not edited by hand. Changing a domain overlay or the model regenerates the affected domain skills at the next sync.

| Target | Generated from the neutral definitions |
| --- | --- |
| Claude Code | Skills and commands in its project folder, one skill per domain, plus MCP registration |
| Cursor | Rules, commands and agents in Cursor's project folder, one skill per domain, plus MCP registration |
| Other MCP agents | MCP registration only, with the neutral instructions and domain skills as a system prompt file |

**Hooks and schedulers.**

- Git hooks: post-commit, post-merge and post-checkout call `cai ingest run`; pre-commit calls `cai check --staged`.
- caid runs its batch commit and its batch revert without the workspace Git hooks.
- Apply writes valid front matter, so the commit gate does not check a batch commit.
- The change check after the commit picks up the batch.
- Session recorder: the agent's hook events call `cai session record`, which appends touched paths and graph calls to `.state/sessions/`; no file contents are stored.
- The OS scheduler calls `cai run` and `cai ingest run` one-shot.
- The Studio registers the MCP server in the IDE it runs in. The registration uses the resolved workspace and passes `--workspace`. A checkout outside the editor registers the current executable and `mcp/main.ts`. A checkout inside the editor registers the Node binary on PATH and `mcp/main.ts`. Do not use the editor executable. An installed extension registers `cai-mcp`.

## 15. Error handling and constraints

- caid refuses to start on an invalid workspace config or model (→ 04 · Responsibilities of caid) and when another caid holds the database lock.
- Non-local origins and calls without the session token are rejected.
- `validate_notes` returns each validation error with its field and rule; the Studio shows the same as diagnostics.
- Tool calls at autonomy level `propose` are queued, not executed (answered `status: queued`, FEAT-016); at `blocked` they are refused (`403 blocked`).
- Error codes, their HTTP statuses and the error body are in FEAT-016; MCP tools return the same codes as tool errors (FEAT-017).
- Connector status is `GET /connectors` (→ 02 · Connectors).
- Source freshness and Source link integrity are the health checks that surface connector problems (→ 01).
- v1 connectors perform no writes, so no write-failure handling exists.

## 16. Not yet specified

v4.1 defines the endpoint and tool inventory above but not: retry and rate-limit behavior for connectors, or the exact connector mapping syntax in `workspace.yaml`. These are the rest of gap G3, for Phase 4 (→ 07 · Open questions and gaps). Payload schemas, error codes and status conventions, pagination and API versioning for the HTTP API and MCP tools are specified in FEAT-016; each later endpoint adds its schemas to the operation registry. `POST /control/stop` is the exception. It is not in the operation registry and it has no MCP tool (FEAT-048).

## 17. Settings owned by this document

| Key | Default | Meaning |
| --- | --- | --- |
| `connectors.vault.root` | `vault/` | Root folder of the vault |
| `excluded_folders` | none | Folders skipped by ingestion |
| `embedding.provider` | local | Embedding model provider; `none` turns embedding off (FEAT-019) |
| `agent.provider` | none | Model provider for agent steps in automations |

## 18. Decisions owned by this document

| # | Decision |
| --- | --- |
| D14 | Confluence is link-only in v1: no sync and no publish; automation of sync comes later. Amended by D31: agents may search it for evidence. |
| D15 | The CLI is reduced to an operational set (hooks, scheduler, install, tests). Agents use MCP; ad hoc user commands are dropped. |
| D26 | The vault (local file system) is a configurable connector pointing at the vault root. |
| D31 | Confluence evidence may come from an agent's search in the linked spaces; there is still no sync, and nothing is copied into the vault (amends D14). The question-driven pipeline searches Confluence in its agent step and has no Confluence pull. |
| D36 | The vault lives inside the workspace repository by default and for every new workspace; a referenced vault outside it stays supported as a fallback (was Q1). |
| D40 | v1 is local only: embeddings and agent steps run on the workstation, and no hosted provider is configured until the employer approves one (was Q5). |
