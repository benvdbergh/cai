---
id: FEAT-017
title: MCP server (cai-mcp)
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [01, 04, 05, 06]
source: Phase 1 task "MCP server" (07 · Phase 1 — Engine)
---

# FEAT-017 · MCP server (cai-mcp)

## Problem & outcome

Agents use the graph through one contract, cai-mcp (01 · Agent behavior, 05 · Interface overview), but there is no MCP server yet: an agent can reach search, the model and the graph only by calling caid's HTTP API itself, with the token.

Outcome: `cai-mcp` is an MCP server over stdio that any MCP-speaking agent starts as a child process. It lists one tool per registry operation that has one (FEAT-016), checks the arguments, calls caid as an agent, and returns caid's answer. It starts caid when none runs. New tools appear when their task adds a registry entry; cai-mcp itself does not change.

## Scope

**In:**

- The MCP lifecycle and tool methods over the stdio transport: `initialize` (protocol version negotiation), `notifications/initialized`, `ping`, `tools/list`, `tools/call`.
- The tools for what caid serves today: `search_context`, `get_node`, `get_model`, and since the graph semantics tasks `set_edges`, `remember` and `promote`. Tools that mirror a named query (05: `impact`) are a second list in the registry, `QUERY_TOOLS`, which call `POST /graph/query`.
- Input and output schemas and the read-only hint on each tool, from the registry.
- Calling caid through the shared client, marked as an agent action with the configured profile (FEAT-016 behaviour 7).
- Starting caid on demand when no caid runs on the workspace (06 · Processes), and reporting why when it does not start.
- The entry point `cai-mcp [--workspace <folder>] [--profile <name>] [--no-start]`, also `npm run cai-mcp --`; an option without its value exits 2. An unknown option exits 2.

**Out:**

- The tools of endpoints not built yet (05 · HTTP API and MCP tools): each comes with its task through the registry.
- MCP resources, prompts, sampling and the HTTP transport. The neutral instructions and domain skills reach agents through the generated adapters (`cai sync-agents`, Phase 2), not MCP prompts.
- Registering cai-mcp in an agent's or IDE's configuration: `cai sync-agents` and the Studio do that (05 · Agent adapters and hooks).
- Stopping a caid it started: caid keeps serving for the next agent session and the Studio.

## Behaviour

1. cai-mcp reads one JSON-RPC 2.0 message per line on stdin and writes one per line on stdout; nothing else goes to stdout. Requests are answered as they finish, so a slow call does not hold back the others. A line that is not JSON gets a `-32700` parse error.
2. `initialize` answers with the client's protocol version when cai-mcp speaks it (2025-06-18, 2025-03-26, 2024-11-05), otherwise the newest; the `tools` capability; the server name and version; and short instructions for agents (search first, follow IDs, cite IDs). Notifications get no answer; unknown methods get `-32601`.
3. `tools/list` returns every registry operation with a tool, then the query tools. Each has its description, its input schema (path, query and body parameters in one object, unknown properties refused), its output schema (the operation's response schema) and annotations: `readOnlyHint` from the registry, `destructiveHint` from the registry's `destructive` flag, `openWorldHint` false. A tool that only adds data, such as `propose_model_change`, has `destructiveHint` false.
4. `tools/call` with an unknown tool name is a `-32602` protocol error. Arguments that fail the input schema are a tool error (`isError: true`) whose text is `bad-param: <each issue>`, without calling caid.
5. Otherwise cai-mcp calls the operation on caid with `CAI-Actor: agent` and the profile, and returns caid's 200 answer both as `structuredContent` and as JSON text. A caid error is a tool error with text `<code>: <message>`, so the agent sees the same codes as the HTTP API (FEAT-016 behaviour 4). A query tool calls `POST /graph/query` with `{name: <query>, params: <arguments>}`.
6. **Finding caid.** The workspace is `--workspace`, else `CAI_WORKSPACE`, else the nearest folder up from the working folder with a `workspace.yaml`; without one cai-mcp exits with code 2 and says so on stderr. caid is found through `.state/caid.json`; a session file whose process has ended counts as no caid.
7. **Starting caid.** When no caid runs, the first tool call starts `cai serve` on the workspace as a detached process, its output appended to `.state/logs/caid.log`, and waits up to 60 seconds for its session file. Concurrent calls share one start. If caid exits first or the wait runs out, the call is a tool error `caid-start-failed` that quotes the log's last line. A caid that exits because another live process holds the database lock (`.state/db.lock`), such as a caid another agent session started at the same moment, is not a failure: the call keeps waiting for that caid's session file until the wait runs out. With `--no-start` the call is `caid-unavailable` instead.
8. cai-mcp keeps no state between calls beyond the start in progress: every call reads the session file again, so a restarted caid is picked up.

## Acceptance criteria

- AC-017.1: Given cai-mcp, when a client initializes with a protocol version cai-mcp speaks, then the answer uses that version and announces the tools capability; with an unknown version it answers its newest; notifications get no answer and unknown methods `-32601`.
- AC-017.2: Given the registry, when `tools/list` is called, then there is one tool per operation with a tool, each with an object input schema, an output schema and the read-only hint, and `search_context` requires `text`.
- AC-017.3: Given a running caid, when `search_context` is called, then cai-mcp calls `POST /search` with the arguments and returns caid's answer as structured content and as JSON text.
- AC-017.4: Given cai-mcp, when a tool is called with arguments that fail its schema, then it is a `bad-param` tool error and caid is not called; a caid error or an unreachable caid is a tool error with its code; an unknown tool is a `-32602` error.
- AC-017.5: Given cai-mcp started with `--profile`, when a tool is called, then caid receives the session token, `CAI-API-Version: 1`, `CAI-Actor: agent` and the profile.
- AC-017.6: Given no running caid and `--no-start`, when a tool is called, then it is a `caid-unavailable` tool error.
- AC-017.7: Given a workspace with no running caid, when the first tool is called, then cai-mcp starts caid and answers from it.
- AC-017.8: Given another process holding the database lock when cai-mcp starts caid, when its own caid exits on the lock, then the call waits and answers from the other caid's session file; with no lock holder, a caid that exits is `caid-start-failed` at once.
- AC-017.9: Given `--workspace` or `--profile` without a value, when cai-mcp starts, then it exits 2 and says the option needs a value.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **No SDK.** The stdio protocol cai-mcp needs is four methods; writing them keeps the engine at two runtime dependencies and the registry as the only source of tool schemas. Moving to the official SDK later changes `mcp/server.ts` only.
- **Start timeout.** 60 seconds covers the first start, which downloads the database extensions (07 · A9).
- **Profile.** One general agent profile in v1 (D37); `--profile` is there for the per-profile overrides FEAT-006 already reads.

## Review notes

- **Deep C4 review (Nov 28, 2026).** The unknown-option rule and the `destructiveHint` source follow the cai-mcp item of `architecture/analysis/28112026_deep-C4-analysis.md`. The registry has no `destructive` flag yet. cai-mcp still ignores an unknown option and sets `destructiveHint` to `!readOnly`.
