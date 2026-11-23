---
id: FEAT-005
title: caid service skeleton
status: implemented
owner: Ben (product owner)
last_reviewed: 2026-11-22
docs: [04, 05, 06]
source: Phase 1 task "caid service, single writer to the graph database" (07 · Phase 1 — Engine)
---

# FEAT-005 · caid service skeleton

## Problem & outcome

The model loader (FEAT-002), the store (FEAT-003) and the named query catalog (FEAT-004) are libraries. Nothing runs them as the one local process that the Studio, cai-mcp and the CLI talk to (04 · Components, 04 · Responsibilities of caid).

Outcome: caid starts on a workspace, refuses an invalid one, holds the database as its only writer, serves a first slice of the HTTP API on 127.0.0.1 behind the per-session token, and stops cleanly. Later Phase 1 tasks add their endpoints to it.

## Scope

**In:**

- Starting caid on a workspace folder: read `workspace.yaml`, load the model, open the store, prepare the query catalog, listen on `127.0.0.1` at `ports.caid` (default 7421, 06 · Settings).
- Refusing to start, with a message that says why: a missing or unparseable `workspace.yaml`, a `ports.caid` that is not a port number, an invalid model (with its error findings), a store that will not open (another caid holds the database, the model changed, the extensions will not load).
- The session file `.state/caid.json`: process ID, port, the random per-session token and the start time, readable by the user only. It is written once caid listens and removed when it stops.
- Interface access (05 · Authentication and authorization): loopback bind, the token on every request, non-local origins and hosts refused.
- Endpoints: `GET /workspace`, `GET /model`, `POST /graph/query`.
- A first error convention for these endpoints (part of G3).
- Stopping: on request or on SIGINT or SIGTERM, caid stops accepting requests, closes the store and removes the session file and the lock.
- A start script, `npm run caid -- <workspace>`, until the operational CLI's `cai serve` exists.

**Out:**

- Every other endpoint in 05 · HTTP API and MCP tools, and `GET /events`: each comes with the task that builds what it serves. `GET /health` is the health checks summary, so it waits for the health checks.
- `POST /workspace/activate` and switching workspaces.
- Autonomy enforcement and the action log (next Phase 1 task).
- The CLI deferring to a running caid, and cai-mcp starting caid on demand (CLI and MCP server tasks).
- The vault change check on start, scheduled syncs, automations.
- Payload schemas, pagination and versioning for the whole API (G3 stays open for those).

## Behaviour

1. `startCaid(workspaceDir, options?)` returns a running service with its port and a `stop()`; the start script calls it and stops it on SIGINT or SIGTERM. Options may override the port (`0` picks a free one, for tests) and the store options.
2. Start-up runs in this order: `workspace.yaml`, model, store, query catalog, listen, session file. If any step fails, the steps already done are undone (the store closed, the lock released) and the error says which step failed.
3. A second caid on the same workspace refuses to start and names the process that holds the database (04 · Single writer). The first keeps serving.
4. Every request needs `Authorization: Bearer <token>` with the token from `.state/caid.json`; without it caid answers 401. A request whose `Origin` is not local (`http://127.0.0.1:*`, `http://localhost:*`, or a VS Code webview, `vscode-webview://`) or whose `Host` is not `127.0.0.1` or `localhost` at caid's port gets 403. A request without an `Origin` header (the CLI, cai-mcp) is accepted.
5. `GET /workspace` returns the workspace name (from `workspace.yaml`, otherwise the folder name), its absolute path, caid's start time, and the model's domain, type and relation counts and warning count.
6. `GET /model` returns the loaded model: domains, types, relations, unmapped relations and findings.
7. `POST /graph/query` takes `{"name": "<query>", "params": {...}}`, runs that named query read-only (FEAT-004) and returns `{"rows": [...]}`.
8. Errors are JSON, `{"error": {"code": "<code>", "message": "<text>"}}`, with these statuses: 400 for a malformed body, an unknown query or a bad parameter (`bad-request`, `unknown-query`, `bad-param`, `no-hierarchy`); 401 `unauthorized`; 403 `forbidden`; 404 `not-found` for an unknown path; 405 `method-not-allowed`; 413 `too-large` for a body over 1 MB; 500 `internal` for anything else, without a stack trace.
9. The session file is created with user-only permissions where the operating system supports them, and is never logged.

## Acceptance criteria

- AC-005.1: Given a fixture workspace, when caid starts, then it listens on 127.0.0.1, `.state/caid.json` holds its process ID, port and a token, and `GET /workspace` with that token returns the workspace's name and model counts.
- AC-005.2: Given a workspace whose model has an error, when caid starts, then it refuses, names the model as the failing step and quotes the first error finding, and no lock or session file is left behind.
- AC-005.3: Given a folder without a readable `workspace.yaml`, or one whose `ports.caid` is not a port number, when caid starts, then it refuses and says so.
- AC-005.4: Given a running caid, when a second caid starts on the same workspace, then the second refuses, naming the process that holds the database, and the first still answers.
- AC-005.5: Given a running caid, when a request has no token or a wrong token, then the answer is 401 and the body has error code `unauthorized`.
- AC-005.6: Given a running caid, when a request carries a non-local `Origin` or `Host`, then the answer is 403, even with the right token; a request from a `vscode-webview://` origin with the token is served.
- AC-005.7: Given a running caid on a fixture workspace, when `POST /graph/query` runs `domain-tree` for a domain with a hierarchy relation, then it returns `rows`; with an unknown query name or a missing parameter it returns 400 with `unknown-query` or `bad-param`.
- AC-005.8: Given a running caid, when `GET /model` is called, then it returns the model's domains, types and relations as loaded.
- AC-005.9: Given a running caid, when it is stopped, then the port is closed, `.state/caid.json` and `.state/db.lock` are gone, and a new caid can start on the workspace.
- AC-005.10: Given a running caid, when an unknown path, a wrong method or a body over 1 MB arrives, then the answers are 404, 405 and 413 with JSON error bodies.

## Open questions

Proposed defaults, used by the implementation unless the product owner decides otherwise:

- **Where the token lives.** 04 says "a user-only file"; this spec puts it in `.state/caid.json` with the process ID and port, so clients find caid and its token in one read. 06 · Storage locations lists it.
- **Allowed origins.** Loopback origins and `vscode-webview://` (the Studio's webviews). Cursor's webview scheme is added when Cursor support is verified (after v1).
- **No liveness endpoint.** `GET /workspace` serves as the check that caid is up, since `GET /health` is reserved for the health checks.
