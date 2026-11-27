# CAI target architecture

Status: proposal. This file leaves `blueprint/04-architecture.md` unchanged.
An owner accepts this proposal before `blueprint/04-architecture.md` changes.
The target below is the architecture to build toward.

## 1. Purpose and scale

CAI is a local-first corporate knowledge graph.
One person works on one machine.
That person uses one workspace.
The workspace has no accounts.
The engine owns mechanism.
The workspace owns the workspace model.
The vault holds the notes.
The graph has one writer.
That writer is caid.

Scale means more notes and more entities on this machine.
Scale means more connectors and more operations.
Scale means more Studio views.
Scale means the workspace model changes over years.
Horizontal scale-out is out of scope.
A multi-tenant cloud is out of scope.
A service split is out of scope.

Search and ingest run on the same machine as the vault.
Default search excludes the working layer.
A backup restore returns nodes, edges, review decisions, and items from the working layer.

## 2. Decision

Keep one modular monolith.
caid writes the graph.
The Studio, cai-mcp, and the CLI call caid.
The database opens in the caid composition root.

The operation registry is the contract.
Node `http` is the HTTP adapter.
cai-mcp is the stdio adapter.
Policy middleware runs on every operation.
The ingest pipeline is a sequence of stages inside caid.
The query catalog is the only Cypher outside the store adapter.
A model change uses expand-contract.
`GET /events` is server-sent events on the caid port.
The Studio host holds the session token.
A view calls caid only through the host.
dependency-cruiser fails the build on a forbidden import.

This proposal rejects a service split.
A service split needs a broker.
A service split adds a second writer.
This proposal rejects Nest.
This proposal rejects Express.
This proposal rejects a dependency injection container.
Node `http` already serves one listener.
The composition root wires the ports.
Add a tool only where it enforces a missing boundary.
dependency-cruiser is that tool.

| Level | Structure | Allowed coupling | Do not place |
| --- | --- | --- | --- |
| Context | One CAI system on one machine | The user, an agent, loopback, company reads | Accounts, a CAI cloud, a broker, a second writer |
| Container | caid, Studio, cai-mcp, CLI | HTTP operations, stdio, vault files | A database open outside the caid composition root |
| Component | Registry, pipeline, ports, host | In-process calls through a port or the registry | Inline Cypher, a skipped autonomy check, a view import of `engine/` |
| Code | TypeScript modules under each component | A port import, or a sibling module in the same component | Feature-number file names, a Ladybug import outside the store adapter |

## 3. C4 Level 1 — System context

CAI runs on one workstation.
The user and an agent are the actors.
Ollama, the OS keychain, Git, and company platforms sit outside CAI.
The vault is a folder in the workspace.

The user edits notes.
The user uses the Studio.
An agent calls cai-mcp.
CAI calls Ollama on `127.0.0.1:11434` for embeddings.
CAI reads credentials from the OS keychain.
CAI reads Git for vault changes.
A connector reads a company platform.
v1 writes nothing to a company platform.
Confluence, Jira, and the org chart are later connector extensions.
An automation is a later extension inside caid.
This document stops before those extension internals.

Allowed coupling is outbound.
Warning: only caid writes the graph.
Do not let a company platform write the graph.
Do not let Ollama write the graph.
Do not let Git write the graph.

Warning: this context has one writer.
Do not place a second graph writer in the context.
Do not place a broker in the context.
Do not place user accounts in the context.

```mermaid
flowchart LR
  user[User]
  agent[Agent]
  cai[CAI]
  ollama[Ollama]
  keychain[OS keychain]
  git[Git]
  platforms[Company platforms]
  user --> cai
  agent --> cai
  cai --> ollama
  cai --> keychain
  cai --> git
  cai --> platforms
```

| Actor or system | Relation to CAI | Data that moves |
| --- | --- | --- |
| User | Edits the vault and uses the Studio | Notes, review decisions, workspace model |
| Agent | Calls cai-mcp | Operation calls and operation results |
| Ollama | Embedder target on loopback | Text in, vectors out |
| OS keychain | Secret store | Credential reads |
| Git | Change source for the vault | File names for ingest |
| Company platforms | Read-only connector targets | Foreign records mapped before ingest |

## 4. C4 Level 2 — Containers

Four processes sit on the machine.
caid is the writer process.
The Studio host, cai-mcp, and the CLI are clients.
LadybugDB is a library inside caid.
LadybugDB shares the caid process.
Ollama stays a separate process on loopback.

caid binds to `127.0.0.1`.
The default port is `7421`.
caid serves one workspace at a time.
A workspace switch closes the database first.
Each workspace keeps its own state.

Allowed coupling is the operation registry over HTTP.
cai-mcp uses stdio toward the agent.
caid reads vault files.
caid calls Ollama.
Warning: the composition root owns the store import.
Do not import the store adapter from a client container.

Warning: the composition root is the only database opener.
Do not open the database in a client container.
The composition root takes the database lock.
The composition root writes `.state/caid.json`.
A second start finds the lock.
The second start stops.

```mermaid
flowchart TB
  user[User]
  agent[Agent]
  studio[Studio host]
  mcp[cai-mcp]
  cli[CLI]
  caid[caid]
  store[(Graph store)]
  ollama[Ollama]
  vault[Vault files]
  user --> studio
  user --> cli
  agent --> mcp
  studio -->|HTTP| caid
  mcp -->|HTTP| caid
  cli -->|HTTP or caid start| caid
  caid --> store
  caid --> ollama
  caid --> vault
```

| Container | Process | Talks to | Holds |
| --- | --- | --- | --- |
| caid | One loopback process | Store, embedder, vault, connectors | Database lock and session file |
| Studio | VS Code extension host | caid over HTTP | Session token for views |
| cai-mcp | One stdio process per agent session | caid over HTTP | No database handle |
| CLI | Operator process | caid over HTTP, or one caid start | No database handle |
| Graph store | Library in caid | Store adapter | `.state/db/` |
| Ollama | Loopback process | Embedder | No graph data |

## 5. C4 Level 3 — Components

A component is a unit inside one container.
Components in caid call each other in-process.
A call crosses a port or the operation registry.
A component reaches Ladybug only through the store port.

The composition root is a function.
It builds the ports, the registry, the pipeline, and the HTTP listener.
Production passes the Ladybug adapter, the Ollama adapter, the file vault, and the system clock.
A test passes a fake store, a fake embedder, a fake vault, and a fake clock.

| Component | Container | Role | Calls | Excluded |
| --- | --- | --- | --- | --- |
| Composition root | caid | Wires ports and starts the listener | Every caid component | A second HTTP stack |
| Operation registry | caid | Names each operation and its schema | Policy middleware, then one handler | Ladybug |
| Policy middleware | caid | Checks the token, `cai-actor`, and autonomy | The handler after the check | A bypass path |
| Ingest pipeline | caid | Runs ingest stages in order | Store port, catalog, embedder, review | Raw Cypher |
| Query catalog | caid | Runs a named query | Catalog runner | Agent-supplied Cypher |
| Search | caid | Fuses full-text hits and vector hits | Store port | Working layer in default search |
| Review | caid | Lists proposals and writes a decision | Store port | A private write path |
| Model loader | caid | Reads the workspace model | Vault source | Company facts in code |
| Schema gate | caid | Compares the model fingerprint | Store port | A fake in-place migration |
| Store port | caid | `GraphStore` and `VectorStore` | Ladybug adapter | Raw Cypher from other components |
| Embedder port | caid | Turns text into vectors | Ollama adapter | Ollama HTTP details |
| Vault source | caid | Reads and writes vault files | The file system | `node:fs` in the pipeline |
| Clock | caid | Supplies time | The system clock or a fake | A direct clock read in rank code |
| Connector host | caid | Runs connectors | Vault source, then the pipeline | A foreign field past the connector |
| Event stream | caid | Serves `GET /events` | Listeners on the caid port | A broker |
| Working layer | caid | Stores free-form items | Store port | Default search |
| Backup | caid | Copies and restores the graph | Store port through an operation | The CLI store |
| Extension host | Studio | Holds the token and the HTTP client | caid operations and `GET /events` | A view socket |
| React view | Studio | Renders one Studio view | Messages to the host | `engine/` |
| Stdio adapter | cai-mcp | Maps a tool to an operation | caid over HTTP | The database |
| CLI command | CLI | Calls one operation | caid over HTTP or the composition root | The store adapter |

A connector converts a foreign record before the pipeline sees it.
The pipeline sees a note, an entity, or an edge.
Jira fields stop at the connector.
Confluence fields stop at the connector.

Search runs three steps.

1. Find nodes with the full-text index and the vector index.
2. Find passages with the same two indexes.
3. Rank the fused score with the layer weight and the priority.

Default search excludes the working layer.

## 6. C4 Level 4 — Code

A module is a TypeScript file in one component.
A module imports a sibling in the same component.
A module imports a port when a port exists.
Warning: the adapter stays behind the port.
Do not import the adapter from that module.
The Ladybug adapter, the Ollama adapter, and the vault adapter implement three ports.
The caller passes the clock as a function.
Those adapters depend on the ports.
Warning: a port stays free of adapters.
Do not import Ladybug, Ollama, HTTP, or the file system from a port.

The workspace model is the domain language.
An entity is a graph node whose type lives in the workspace model.
The schema is the set of database tables for that model.
The engine declares no class for an entity type.
A handler is a function on the registry.
The handler is the only function for that operation.

| Folder | Component | Rule |
| --- | --- | --- |
| `engine/caid/` | Composition root and HTTP adapter | Dispatch by operation id |
| `engine/api/` | Operation registry and error body | One list of operations |
| `engine/autonomy/` | Policy middleware | Called only by the registry |
| `engine/ingest/` | One module per pipeline stage | No Cypher text |
| `engine/query/` | Query catalog | Cypher templates live here |
| `engine/store/` | Store port and Ladybug adapter | The only database open |
| `engine/embed/` | Embedder port and Ollama adapter | No graph writes |
| `engine/model/` | Model loader and schema gate | No company type names |
| `mcp/` | Stdio adapter | No `engine/store/` import |
| `cli/` | CLI commands | No `engine/store/` import |
| `studio/` | Host and React views | No `engine/` import from a view |

Warning: a feature-number file hides the owner.
Do not add a `ports/` folder for every module.
Do not add layer folders named domain, application, and infrastructure.
Do not name a file with a feature number.
A feature number hides the component that owns the file.

This proposal rejects a repository per entity type.
This proposal rejects a domain-event bus.
This proposal rejects a use-case class per operation.
Those shapes suit many writers.
This graph has one writer.
The registry already names each operation.

## 7. Frameworks and where they apply

Each place has one mechanism.
The mechanism is a library or a language feature.
The mechanism leaves the caid process model unchanged.

| Place | Framework or mechanism | Job | Why this one |
| --- | --- | --- | --- |
| Engine and Studio language | TypeScript | Types for operations, ports, and views | One language for caid and the extension. The code uses the Node 22 API. The extension host runs that API. |
| caid HTTP | Node `http` | Serves operations and `GET /events` on `127.0.0.1` | One listener. The composition root stays a function. |
| Tests | Vitest | Runs behavior tests | D45 selects Vitest. Behavior tests stay here. |
| Graph and vectors | LadybugDB behind the store port | Holds the graph, the vector index, and the full-text index | One file and one writer. Callers see `GraphStore` and `VectorStore`. |
| Studio views | React 19 | Renders a webview | The view draws state. Rules stay in caid. |
| Studio host | VS Code extension API | Webviews, the session token, CSP, and MCP registration | The first Studio target is VS Code. |
| Import boundaries | dependency-cruiser | Fails CI on a forbidden import | It checks the import graph. The tool runs in CI. A hand-written file list drifts after a new folder appears. |

## 8. Strategies

### Modular monolith

One caid process holds the modules.
A new operation is a new module in that process.
A new Studio view is a new client of the same operations.
The user journey is an agent ask, a vault edit, a review decision, or a model change.
Each journey hits the same lock.
This proposal rejects a second writer process for every journey.

### Ports and adapters at the edges

Four ports exist.
The store port hides LadybugDB.
The embedder port hides Ollama.
The vault source hides the file system.
The clock hides the system time.
Every other module uses a direct call.
An agent ask embeds text through the embedder port.
A vault edit is read through the vault source.
A test of rank uses the clock port.
A model change uses an existing port.

### Registry as contract

`OPERATIONS` lists every operation.
Each entry has an id, a method, a path, a request schema, and a response schema.
The HTTP adapter matches the method and the path to one operation.
cai-mcp exposes a tool only when the operation declares a tool.
A CLI command calls one operation.
An agent ask, a review decision, and a backup use this list.
This proposal rejects a second path map.
This proposal rejects an OpenAPI file beside the registry.
An OpenAPI file drifts from `OPERATIONS`.

A failed operation returns an error body.
The body has `error.code`, `error.message`, and optional `error.details`.
The HTTP status comes from `error.code`.
Warning: HTTP 200 means the operation succeeded.
Do not return HTTP 200 for a failed operation.
A client branches on `error.code`.
The message has no stack trace.

caid rejects an unknown request field.
A client ignores an unknown response field.
Studio, cai-mcp, and the CLI ship with caid.
They share `API_VERSION`.
An additive change keeps `API_VERSION`.
A breaking change raises `API_VERSION`.
The version travels in the `cai-api-version` header.
Warning: the path stays free of a version.
Do not put a version number in the path.
This proposal rejects a consumer-contract broker.
The clients live in this repository.

A repeated ingest batch id writes the graph once.
A cursor is opaque.
The client sends the cursor back.
Warning: a cursor comes from caid.
Do not build a cursor in the client.
An operation result uses an entity id.

### Policy middleware

The registry runs policy middleware before the handler.
The middleware reads the session token.
The middleware reads `cai-actor`.
A call with `cai-actor: agent` is an agent call.
A call without `cai-actor` is a user call.
caid trusts `cai-actor`.
Warning: `cai-actor` is only a label.
Do not treat `cai-actor` as a credential.
v1 has one OS user.
v1 has no accounts.
v1 accepts that limit.

The middleware loads the autonomy level for the action class.
Level `auto` and level `notify` run the handler.
Level `propose` queues the work for review.
Level `blocked` returns `blocked`.
The middleware writes the action log.
The registry runs the autonomy helper.
The registry keeps the raw handler private.

An agent ask writes only at the configured level.
A vault edit and a paste use the same middleware.
A review decision uses the same middleware.
A workspace model change uses the same middleware.
Backup uses the same middleware.

### Pipeline for ingest

Ingest is a pipeline of stages inside caid.
An automation is a later caller of operations.
Warning: the stages run in one function.
Do not add a workflow engine for these stages.
Warning: each stage has one outcome.
Do not skip a stage.

1. Detect the change.
2. Normalize the change into a note or a node.
3. Parse the front matter.
4. Classify the note when it has no entity link.
5. Reconcile the result with the graph.
6. Resolve the edges.
7. Embed the changed text.
8. Emit one event.

A note that already names an entity keeps that link.
An edge between the floor and the trust level waits in review.
Pasted text enters at the normalize stage.
This pipeline protects a vault edit.
The same stages protect a paste.
A model change uses the schema gate.

### Named-query catalog

Agents call a named query.
Warning: Cypher stays out of the agent call.
Do not accept Cypher from an agent.
The catalog stores parameterized read templates.
The catalog expands a vocabulary term for the workspace model.
The catalog maps a workspace relation name onto a vocabulary term.
The query text stays unchanged.
Search uses the generic projections.
Completeness and impact use the typed tables.
An agent ask uses this catalog.
A Studio view that shows a graph uses this catalog.
A Studio view sends a query name.

Keep Cypher text in `engine/store/` and in `engine/query/`.
The store port has no `readQuery` method.
The catalog is the only caller of the catalog runner.
A Vitest test fails when Cypher text appears in any other folder.

### Expand-contract for the model schema

The workspace model is the source of the schema.
The store records a fingerprint of the applied model.
An added table is an expansion.
An added optional column is an expansion.
A rename uses the expand-contract steps.
A retype uses the expand-contract steps.
A drop uses the expand-contract steps.
The store opens an expansion.
The store refuses any other fingerprint change.
Warning: describe only a migration the store runs.
Do not describe an in-place migration.

Warning: a rename is a later step.
Do not rename a column in one write.
Warning: a drop is a later step.
Do not drop a column in one write.

1. Add the new table or the new column.
2. Copy the old values into the new shape.
3. Point readers at the new shape.
4. Point writers at the new shape.
5. Remove the old shape after the readers move.

This strategy protects a change to the workspace model.
An agent ask runs during an expansion.
A review decision stays on the old shape until writers move.
A vault edit uses the shape the writers already use.

### Thin Studio host

The Studio is a VS Code extension plus React webviews.
The host reads the session token from `.state/caid.json`.
The host calls each operation.
The host opens `GET /events`.
A view sends a message to the host.
The host returns the operation result.
The host keeps the session token out of the view.
The webview CSP blocks a loopback fetch.

A review decision starts in a view.
The view asks the host to call the review operation.
caid writes the decision.
An agent ask from the Studio goes to the IDE agent.
The extension registers cai-mcp for that agent.

### Local trust boundary

caid accepts a connection on `127.0.0.1` only.
caid rejects a non-local origin.
Every call needs the session token.
The `Authorization` header carries the session token.
The token is a random value in `.state/caid.json`.
The file admits only the OS user.
Logs redact the token.

Default search excludes the working layer.
An agent ask sees the core.
Promotion into the core is a separate operation.
That operation passes policy middleware.

Credentials for a connector stay in the OS keychain.
`workspace.yaml` stores the keychain entry name.
Company facts stay in the workspace.
The engine source has no company name.
The engine source has no company type name.

## 9. Boundaries and enforcement

dependency-cruiser checks imports.
Vitest runs the behavior tests.
CI runs both tools.
The caid runtime stays free of a new framework.

Warning: these import rules protect the store boundary.
Do not import `engine/` from a Studio view.
Do not import `engine/store/` from `mcp/`.
Do not import `engine/store/` from `cli/`.
Do not import the Ladybug driver outside the Ladybug adapter.
Do not import the Ladybug driver from `engine/ingest/`.
Do not import the Ladybug driver from `engine/caid/`.
Do not call the catalog runner outside `engine/query/` and `engine/store/`.

Vitest enforces these behaviors.

- The Cypher scan fails on text outside `engine/store/` and `engine/query/`.
- Every write operation declares an action class.
- A write without a session token returns `unauthorized`.
- An agent write at level `blocked` returns `blocked`.
- The registry test loads handlers only through middleware.
- Default search excludes an item in the working layer.
- The schema gate applies an added table.
- The schema gate refuses a rename, a retype, and a drop.
- Studio tests use the Studio Vitest config.
- Engine tests use the engine Vitest config.

The HTTP adapter has one path table.
It iterates `OPERATIONS`.
The stdio adapter iterates the same list.
The HTTP adapter reaches a handler only from `OPERATIONS`.

## 10. Target rules

Warning: these prohibitions keep one writer and one contract.
A broken rule drops the target.

- Do not accept free-form Cypher from an agent.
- Do not open the database outside the caid composition root.
- Do not run a handler that skips autonomy.
- Do not import `engine/` from a Studio view.
- Do not add a broker for events or for ingest.
- Do not add a second HTTP framework.
- Do not put a company fact in the engine.

## 11. Decisions recorded

### Modular monolith, one writer, no service split

#### Context

CAI serves one person and one workspace on one machine.
The database has one lock.
The graph has one writer.
Modules need room for more notes, more connectors, and more operations.
More modules fit in one caid process.

#### Decision

CAI stays one modular monolith.
caid is the only graph writer.
The Studio, cai-mcp, and the CLI are clients.
This proposal rejects a service split.
A service split needs a broker.
A service split adds a second writer.

#### Consequences

New behavior is a module or an operation inside caid.
Scale is more data and more modules on one machine.
The lock blocks a second process while caid runs.
Multi-process platform tools stay out of the repository.

### Ports only at the edges

#### Context

Tests need a fake for the database, the embedder, the vault, and the clock.
A port on every module adds folders and indirection.
The product keeps those inner modules.

#### Decision

Ports exist only for the store, the embedder, the vault source, and the clock.
The composition root passes those ports into the handlers.
This proposal rejects a `ports/` folder for every module.
This proposal rejects a full ring layout.
That layout adds a domain project.
That layout adds an application project.
That layout adds an infrastructure project.

#### Consequences

Adapter tests use fakes at the four ports.
Warning: ingest and search stay on the ports.
Do not import Ladybug from ingest or from search.
Do not import Ollama from ingest or from search.
Inner calls stay direct function calls.
Any other seam uses a direct call.

### Operation registry remains the contract

#### Context

The Studio, agents, and the CLI share one behavior.
Today some HTTP handlers sit beside the registry.
Two contracts drift.

#### Decision

`OPERATIONS` remains the contract.
The HTTP adapter and the stdio adapter both read that list.
This proposal rejects a second path table.
This proposal rejects a standalone OpenAPI document.
This proposal rejects a path version such as `/v1`.
The version scheme is the `cai-api-version` header and `API_VERSION`.

#### Consequences

A new operation is one registry entry plus one handler.
MCP tools and HTTP paths come from that entry.
Clients that ship in this repository move together.
A breaking change raises `API_VERSION`.
caid rejects an unknown request field.
Add an optional response field at the same `API_VERSION`.

### Autonomy and auth are middleware on the registry

#### Context

Every write has an action class and an autonomy level.
The session token and `cai-actor` decide who calls.
Today some handlers skip the autonomy helper.
A skipped autonomy call lets an agent write past the level.

#### Decision

Policy middleware wraps every handler on the registry.
Auth and autonomy run in that middleware.
This proposal rejects a per-handler autonomy call.
Keep the raw handler private.

#### Consequences

Ingest, paste, revert, backup, review, and model apply share this middleware.
A new write operation declares an action class.
The registry test fails when the class is missing.
A Studio call has no `cai-actor` header.
That call is a user call.
An agent with the token file calls caid directly.
That call bypasses cai-mcp.
v1 accepts the direct call.
v1 has no accounts.

### CLI and MCP do not open the database

#### Context

caid publishes `.state/caid.json`.
caid holds the lock.
Today some CLI commands open the database.
A second opener races the writer.

#### Decision

Only the caid composition root opens the database.
cai-mcp calls HTTP.
Warning: cai-mcp is a proxy.
Do not start caid from cai-mcp.
When caid is up, a CLI command calls HTTP.
When caid is down, a CLI command starts the composition root in that process.
The command module imports the HTTP client or the composition root.
This proposal rejects a CLI module that opens Ladybug.

#### Consequences

One-shot backup, ingest, the check command, and restore run.
They run as caid.
The session file exists for that run.
MCP stays a stateless proxy.
A second composition root fails on the lock.

### Ingest is an explicit pipeline of stages

#### Context

A vault edit, a paste, and a connector result need the same outcomes.
Today ingest is one function.
The pipeline needs no job queue.

#### Decision

Ingest is eight stages in one function inside caid.
Each stage is a module under `engine/ingest/`.
The function calls the stages in order.
This proposal rejects a workflow engine.
Automations stay later callers of operations.

#### Consequences

A classify change leaves detect in place.
A classify change leaves embed in place.
A test runs one stage with fake ports.
Paste enters at the normalize stage.
A skipped stage fails the pipeline test.
The pipeline uses the caid process for every stage.

### Query catalog is the only Cypher outside the store adapter

#### Context

An agent sends a query name.
Named queries already carry the read contract.
Today some modules pass Cypher strings to the store.
Those strings skip the catalog.

#### Decision

Cypher text lives only in `engine/store/` and `engine/query/`.
The store port has no public `readQuery`.
The catalog alone calls the catalog runner.
A Vitest scan enforces the file rule.
This proposal rejects free-form Cypher from any client.

#### Consequences

An agent ask uses a query name and parameters.
A relation rename in the workspace leaves the query text in place.
Ingest uses store methods.
Warning: ingest has no query string.
Do not put a Cypher string in ingest.
A new read is a catalog template plus a test.
Writes stay on store methods inside a transaction.

### Schema change uses expand-contract

#### Context

The workspace model changes over years.
The typed tables follow the workspace model.
The store has no live migration.
The store refuses a new fingerprint.
`blueprint/04-architecture.md` describes an in-place migration.
The store runs no migration for that text.

#### Decision

A compatible change is an expansion.
The store applies an expansion.
The store refuses any other fingerprint change.
Expand-contract is the later path for a rename, a retype, or a drop.
This proposal rejects an in-place migration claim.
Make that claim only after the five steps exist.
The five steps in section 8 are the path.

#### Consequences

caid starts on an unchanged model and on an expansion.
caid refuses a breaking fingerprint.
Callers see a refusal.
The schema stays on the old fingerprint.
Readers read the old rows until step 5.
Backup restore stays on one graph file.

### Events are server-sent events on the caid port

#### Context

The Studio refreshes after ingest, review, or a health change.
caid has no event stream yet.
The interface contract already names `GET /events`.
A broker adds a second runtime for one process.

#### Decision

caid serves server-sent events at `GET /events` on port `7421`.
The stream reports ingest, health, review, and run status.
The Studio host subscribes.
The host messages the view.
This proposal rejects a message broker.

#### Consequences

The stream uses port `7421`.
The session token guards the stream.
The host holds the event socket.
Event delivery stops when caid stops.
The next operation read repairs a missed event.

### Studio stays a VS Code extension plus React webviews

#### Context

The Studio is the one front end for the user.
Views show the same operation results as an agent.
Today the webview CSP allows every loopback port.
A view that imports the engine copies rules into the UI.

#### Decision

The Studio remains a VS Code extension.
Views remain React 19 webviews.
The host is the only Studio process that holds the session token.
A view calls caid through the host.
This proposal rejects a view import of `engine/`.
This proposal rejects a webview CSP for every loopback port.
The CSP blocks loopback fetches from the view.

#### Consequences

Review and model apply use the same operations as cai-mcp.
caid calls Ollama.
The extension leaves embeddings to caid.
Cursor remains a later host for the same package.
Every view needs the host.
A view test stops at the host message.

### Boundary tests in CI

#### Context

The boundaries above fail if a new file imports the wrong module.
Today no import rule fails the build.
An application framework hides imports behind its loader.
The composition root is a plain function.

#### Decision

CI runs dependency-cruiser on the import graph.
CI runs the Vitest tests in section 9.
This proposal rejects a new application framework.
This proposal rejects Nest.
This proposal rejects Express.
This proposal rejects a dependency injection container.
This proposal rejects ESLint for the import boundary.
dependency-cruiser sees the folder edges.
This proposal rejects a Vitest import list as the main import rule.
A hand-written list misses a new folder.

#### Consequences

A forbidden import fails in CI.
The failure needs no application framework.
Behavior tests stay in Vitest.
The composition root stays a function.
Developers add an operation in the registry.
The registry needs no framework module system.
Update the dependency-cruiser config for a new allowed edge.
