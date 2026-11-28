---
id: FEAT-016
title: API contract (payload schemas, error codes, versioning)
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05]
source: Phase 1 task "Specify payload schemas, error codes, pagination and API versioning for the HTTP API and MCP tools in 05 (G3)" (07 · Phase 1 — Engine)
---

# FEAT-016 · API contract (payload schemas, error codes, versioning)

## Problem & outcome

05 lists the HTTP endpoints and MCP tools but not their payloads, error codes, status conventions, pagination or versioning (05 · Not yet specified, gap G3). caid's first endpoints each check their own body by hand (FEAT-005, FEAT-008), and cai-mcp and the CLI need one description of every endpoint to call it, list it as a tool and check what comes back.

Outcome: one operation registry in the engine is the contract. Each entry names an endpoint, its request and response schemas and the MCP tool that mirrors it. caid routes and checks every request from it, cai-mcp lists and calls tools from it, and a test holds caid's answers to it. Later tasks extend the API by adding entries.

## Scope

**In:**

- The operation registry, `engine/api/operations.ts`: method, path, path and query parameters, body schema, response schema, the mirroring MCP tool (name, description, read-only or not) and the autonomy action class a write is checked against.
- Schemas written in a small JSON Schema subset (type, properties, required, additionalProperties, items, enum, minimum, maximum, minLength, maxLength, default), so the same objects serve as MCP input and output schemas. A validator for that subset, `engine/api/schema.ts`.
- Request checking in caid for every operation: path parameters, query parameters and body, before the handler runs.
- The error codes and their HTTP statuses, `engine/api/errors.ts`, with the error body `{"error": {"code", "message", "details"?}}`.
- API versioning: one major version, sent as a response header on every answer and checked when a client sends it.
- The caller header: cai-mcp marks its calls as agent actions, with the agent profile, so write endpoints can apply the autonomy levels (FEAT-006).
- The pagination convention for list endpoints, for the endpoints that come later, and the `queued` answer for an action the autonomy levels hold back.
- The endpoints that exist today in the registry: `GET /workspace`, `GET /model`, `POST /search`, `POST /graph/query`, `POST /graph/backup`, and the new `GET /node/{id}`.
- A shared caid client, `engine/api/client.ts`, for cai-mcp and the CLI: find the workspace, read the session file, call an operation, check the version.

**Out:**

- Endpoints for work still being built: edge writes, working memory and promotion, the impact query (graph semantics tasks), ingest (ingestion task), and the rest of 05 · HTTP API and MCP tools. Each comes with its task, which adds its registry entry and handler.
- Connector retry, rate limits and the mapping syntax in `workspace.yaml` (G3's Phase 4 part).
- An OpenAPI document. The registry is plain data, so one can be generated from it when a consumer needs it.
- `GET /events` and its event payloads (with the Studio, Phase 3).

## Behaviour

1. **Registry.** Every HTTP endpoint caid serves has exactly one entry in `OPERATIONS`, and every entry has a handler in caid keyed by its `id`; caid refuses to start if one is missing. An entry with a `tool` is an MCP tool; the tool's input schema is the entry's path parameters, query parameters and body properties merged into one object.
2. **Routing.** caid matches the path against the entries' paths (`{name}` segments are path parameters, URL-decoded). No entry for the path is `404 not-found`; an entry for the path but not the method is `405 method-not-allowed` with an `Allow` header.
3. **Request checking.** Before the handler runs, caid checks the path parameters, the query string (`true`/`false` and numbers are converted by the schema's type) and the body against the entry. A body that is not JSON, or not a JSON object, is `400 bad-request`. A value that fails its schema is `400 bad-param`, with `details` listing each issue as `{path, rule, message}` (`path` a JSON Pointer such as `/limit`). A body is optional where the schema requires nothing. Before the handler runs, caid checks a write operation against its `actionClass`. A write operation without an action class is for users only. caid refuses an agent call to it.
4. **Error codes.** caid answers errors with these codes and statuses only; clients branch on the code, never on the message:

   | Status | Codes |
   | --- | --- |
   | 400 | `bad-request`, `bad-param`, `unknown-query`, `no-hierarchy`, `unsupported-version`, `bad-cursor` |
   | 401 | `unauthorized` |
   | 403 | `forbidden` (origin or host), `blocked` (the action class is at autonomy level blocked) |
   | 404 | `not-found` (no endpoint, or no such node or item) |
   | 405 | `method-not-allowed` |
   | 409 | `conflict` (an ID in use, or an item changed since it was read), `vault-unreadable` (the vault root is missing or its settings are invalid, FEAT-013) |
   | 413 | `too-large` |
   | 500 | `internal`, without a stack trace |
   | 503 | `unavailable` (caid is stopping) |

   cai-mcp and the CLI add three codes of their own when caid cannot answer: `caid-unavailable`, `caid-start-failed` and `version-mismatch`.
5. **Success.** A request that ran answers `200` with the operation's response body. An agent action that the autonomy levels hold back also answers `200`, with `status: "queued"` and `decision: {class, level, reason}` in place of the result (per edge for `set_edges`, FEAT-010); nothing is applied until a person decides (FEAT-006 · Behaviour). Clients therefore read a queued action as a success, not an error.
6. **Versioning.** The API has one major version, `1`. Every answer, errors included, carries `CAI-API-Version: 1`, and `GET /workspace` returns `api_version`. A request may send `CAI-API-Version`; any value other than caid's version is `400 unsupported-version`. Adding an endpoint or an optional field keeps the version; removing or renaming anything, or changing a field's meaning, raises it. Paths carry no version. The shared client sends the header and refuses an answer whose header is missing or different (`version-mismatch`), so cai-mcp or the CLI from another platform checkout fail clearly.
7. **Caller.** cai-mcp sends `CAI-Actor: agent` and `CAI-Agent-Profile: <profile>` (default the general profile, FEAT-006). Without `CAI-Actor`, a call is the user's (the Studio, the CLI) and needs no autonomy level. Handlers receive the actor and profile with the checked inputs.
8. **Pagination.** A list endpoint takes `limit` (default 50, at most 500) and `cursor`, and answers its items with `next_cursor`: an opaque string, or `null` on the last page. A cursor caid did not issue is `400 bad-cursor`. `POST /search` keeps its own `limit` (at most 100) and no cursor, since its results are ranked rather than listed. `POST /graph/query` returns at most 500 rows. When a query has more rows, the answer sets `truncated` to true. The store method `readQuery` has no row limit.
9. **GET /node/{id}** returns `{node, notes, sources, edges}`: the node's generic projection (03 · Columns); the notes whose DESCRIBES edge points at it, with vault path and role; its sources over HAS_SOURCE, with kind, locator and direction; and its other edges in both directions, each with the relation type, direction, layer, state, confidence, status, `flagged` (a core edge below `confidence.trusted`) and the other end's ID, kind, layer, type, title and domain. Working-layer edges and nodes are left out unless `include_working=true`; target-state edges and nodes unless `include_target=true` (01 · Understand). An unknown ID is `404 not-found`.
10. **Response contract.** For each operation, caid's 200 answer validates against its response schema.

## Acceptance criteria

- AC-016.1: Given a schema and a value with several problems, when it is validated, then each problem is reported with its JSON Pointer path and the keyword that failed.
- AC-016.2: Given the registry, when it is read, then operation IDs, method-and-path pairs and tool names are unique, and each operation's path parameters are exactly the `{name}` segments of its path.
- AC-016.3: Given an error code, when caid answers with it, then the status is the one in the table and the body is `{"error": {"code", "message"}}`, with `details` only for schema issues.
- AC-016.4: Given a running caid with nodes and edges, when each operation in the registry is called, then it answers 200 and the body validates against its response schema.
- AC-016.5: Given a running caid, when any request is answered, then the answer carries `CAI-API-Version: 1`; when a request sends another version, then it is `400 unsupported-version`.
- AC-016.6: Given a running caid, when a body or query string fails its schema, then the answer is `400 bad-param` with one `details` entry per issue; a body that is not a JSON object is `400 bad-request`.
- AC-016.7: Given a node with a describing note, a source and edges in both layers and states, when `GET /node/{id}` is called, then notes, sources and edges are returned as in behaviour 9, working and target ones only when asked for, a core edge below `confidence.trusted` flagged; an unknown ID is `404 not-found`.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Version in a header, not the path.** One caid serves one platform checkout, and clients come from the same checkout, so a header check is enough to catch a stale client; paths stay as 05 lists them.
- **`GET /node/{id}` edge visibility.** The same defaults as search: working and target edges only on request. The graph semantics task may refine this with `as_of` and the edge rules.
- **Schemas as TypeScript data, not `.json` files.** The registry lives next to the code that serves it; `schema/` keeps the model file schemas, which users' editors read.

## Review notes

- **Deep C4 review (Nov 28, 2026).** The last three sentences of behaviour 3 follow point 9, and the row cap in behaviour 8 follows the row-cap item, of `architecture/analysis/28112026_deep-C4-analysis.md`. The code does not do either yet. 05 § 3 holds the same row cap (proposal P2, accepted).
