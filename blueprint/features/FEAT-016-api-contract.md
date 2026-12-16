---
id: FEAT-016
title: API contract (payload schemas, error codes, versioning)
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05]
source: Phase 1 task "Specify payload schemas, error codes, pagination and API versioning for the HTTP API and MCP tools in 05 (G3)" (07)
---

# FEAT-016 · API contract (payload schemas, error codes, versioning)

## Problem & outcome

05 lists the HTTP endpoints and MCP tools but not their payloads, error codes, status conventions, pagination or versioning (05, gap G3). caid's first endpoints each check their own body by hand (FEAT-005, FEAT-008), and cai-mcp and the CLI need one description of every endpoint to call it, list it as a tool and check what comes back.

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

- Endpoints for work still being built: edge writes, working memory and promotion, the impact query (graph semantics tasks), ingest (ingestion task), and the rest of 05. Each comes with its task, which adds its registry entry and handler.
- Connector retry, rate limits and the mapping syntax in `workspace.yaml` (G3's Phase 4 part).
- An OpenAPI document. The registry is plain data, so one can be generated from it when a consumer needs it.
- `GET /events` and its event payloads (with the Studio, Phase 3).

## Acceptance criteria

- AC-016.1: Given a schema and a value with several problems, when it is validated, then each problem is reported with its JSON Pointer path and the keyword that failed.
- AC-016.2: Given the registry, when it is read, then operation IDs, method-and-path pairs and tool names are unique, and each operation's path parameters are exactly the `{name}` segments of its path.
- AC-016.3: Given an error code, when caid answers with it, then the status is the one in the table and the body is `{"error": {"code", "message"}}`, with `details` only for schema issues.
- AC-016.4: Given a running caid with nodes and edges, when each operation in the registry is called, then it answers 200 and the body validates against its response schema.
- AC-016.5: Given a running caid, when any request is answered, then the answer carries `CAI-API-Version: 1`; when a request sends another version, then it is `400 unsupported-version`.
- AC-016.6: Given a running caid, when a body or query string fails its schema, then the answer is `400 bad-param` with one `details` entry per issue; a body that is not a JSON object is `400 bad-request`.
- AC-016.7: Given a node with a describing note, a source and edges in both layers and states, when `GET /node/{id}` is called, then notes, sources and edges are returned, working and target ones only when asked for, a core edge below `confidence.trusted` flagged; an unknown ID is `404 not-found`.

> **Changed by FEAT-070 (D60).** Confidence can be left out or set to null on entities and core edges (AC-016.7). An edge in `get_node` carries `replaces` and `superseded_by`.
