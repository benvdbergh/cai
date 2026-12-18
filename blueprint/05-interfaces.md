---
id: "05"
title: Interfaces & Integrations
status: approved
owner: API / Engineering
last_reviewed: 2026-12-18
---

# 05 — Interfaces & Integrations

How CAI talks to agents, the Studio, the command line, company platforms and model providers.

## Three surfaces

| Surface | Used by | Why |
| --- | --- | --- |
| MCP (`cai-mcp`, stdio) | Agents | The one contract agents use; a faithful mirror of the API |
| HTTP API | The Studio, and cai-mcp as a proxy | Views; live updates through server-sent events come later |
| Operational CLI (`cai`) | The OS scheduler, install, tests, session hooks (Git hooks later) | Callers that cannot speak MCP |

## HTTP API and MCP tools

The operation registry, `engine/api/operations.ts` (its entries grouped by component in `engine/api/ops/`), is the source of truth for every endpoint: its request and response schemas, its MCP tool (if any) and its autonomy action class. A new endpoint with a tool entry appears in cai-mcp without further changes. FEAT-016 defines payload, error and pagination conventions.

Rules for the contract:

- Agents get tools for search, traversal, nodes and edges, sources, working memory, review, model proposals, viewpoints, ingest and health. Automations get tools when Phase 4 builds them.
- Tools that change settings, autonomy or the active workspace, apply a model change, or stop caid are never exposed to agents.
- Every agent call is checked against its autonomy level: `propose` calls are queued and answered `queued`; `blocked` calls are refused. An agent's `run_ingest` at `propose` runs, and files its graph changes as one review batch (FEAT-075).
- Graph queries come only from the named, read-only catalog; result sizes are bounded.
- Structural writes are dry-run by default where they act in bulk (ingest apply).
- MCP tools return the same error codes as the HTTP API.
- Confidence can be left out or set to empty on entities and core edges; the item is then unrated (FEAT-070). Tool descriptions call it strength on an edge and relevance on an entity. Impact, search and expectations take their own minimum confidence, with defaults under `minimum_confidence.*` in `workspace.yaml`. `get_node` returns current edges unless asked for history; then a closed edge has `valid_to`. `get_node` and review items return `replaces` and `superseded_by` on an edge (FEAT-074).
- One call and MCP tool (`create_source`) add a source for a title, a source kind and a locator, and return the existing source or open proposal for the same locator. Evidence can cite NOTE- and SRC- node IDs. A source can have typed catalog relations; only HAS_SOURCE records whether its content is pulled or link-only (FEAT-071).
- `propose_change` can propose to retire a current core edge, or a note link's new role; `set_edges` can propose a note link with its role. caid writes the note's front matter when a note-link change applies (FEAT-072).
- One call and MCP tool (`propose_change_set`) files new nodes, changes and new edges as proposals in one review batch, all or nothing. It is the default agent write path; the tools that write directly say to use them only when the user asks (D64). `list_review_items` filters by node, proposer and batch; `resolve_review_item` decides a list of items (FEAT-073).

## Operational CLI

The CLI is deliberately small (D15): it exists for hooks, the OS scheduler, install and tests. Agents use MCP instead. Every command works without a running caid by running one-shot. `cai help` lists the commands.

## Connectors

One interface for every platform: authenticate, list changes since a cursor, fetch an item, map it to notes and nodes with a source link and content hash. A connector's mapping in `workspace.yaml` names the model types and relations it fills, so the engine knows no platform or type by name. Adding a platform means adding a connector. Connectors run inside caid; secrets live in the OS keychain. v1 connectors never write.

| Connector | v1 behavior |
| --- | --- |
| Vault | The local folder of notes, read through Git diff or a hash scan (D26). It lives inside the workspace repository by default, so an ingest batch is one commit; a vault elsewhere is a fallback (D36). Symbolic links and junctions are never followed |
| Confluence | Links only (D14). caid makes no Confluence calls; agents may search linked spaces with their own tools and cite pages as evidence (D31). Nothing is copied into the vault |
| Jira | Work items in configured projects become lightweight, read-only nodes, synced incrementally. Only the summary is embedded; local notes on an item survive the next sync |
| Org chart | Manual import of an HR export |

**Source links.** A source node records where detail lives. HAS_SOURCE says whether content was pulled from it, it is only linked, or both. Confluence links are always link-only.

## Providers

| Provider | Purpose |
| --- | --- |
| Embedding (`embedding.provider`) | Local Ollama-compatible model by default; hosted API optional |
| Model (`agent.provider`) | Agent steps in automations; none by default |

v1 runs local only: no hosted provider is configured until the employer approves one (D40).

## Agent adapters and hooks

The platform ships agent-neutral instructions (`methods/`, `automations/`, and the workspace's `model/`). `cai sync-agents` writes one CAI agent skill from the agent guide and a header from the model (FEAT-031). Claude Code installs the CAI plugin instead: the same guide as a skill, and `cai-mcp` registered (FEAT-076). Native formats for other agents come later. Generated files are build output, never edited by hand.

- Git hooks that trigger the change check after commits, merges and checkouts, and a pre-commit hook that validates staged notes (`cai check --staged`), come later.
- caid's own batch commits and reverts run without the workspace hooks.
- Session recorder hooks append touched paths and graph calls to `.state/sessions/`; never file contents.
- The OS scheduler runs automations and ingest one-shot.
- The Studio registers the MCP server for the open workspace in the IDE it runs in.

## Still open

Connector retry and rate limits, and the exact connector mapping syntax, are part of gap G3 (Phase 4).
