---
id: "00"
title: Product Core
status: approved
owner: Product owner
last_reviewed: 2026-12-15
---

# 00 — Product Core

## What CAI is

CAI (Corporate AI Infrastructure) is a corporate second brain: the working memory for a job that spans the company. It keeps everything the user knows, produces and touches in one knowledge graph, mapped in the company's own terms.

- The graph has a typed enterprise-architecture model (the *core*), organized into *domains*, and a free-form *working layer* for short-lived and unproven knowledge.
- The user's Markdown notes and the platforms where detail lives (wikis, ticketing tools, document stores) are linked into the graph, so there is one place to look instead of ten.
- Humans and AI agents work from the same graph, and routine upkeep is automated.

Everything runs on the user's own PC.

## Who it is for

- **The user:** a knowledge worker whose role spans the company (product and solution managers, architects, operations and program managers, strategy leads). v1 serves one person, who is also the only maintainer of the model. They know their company, not CAI's internals: they think in the company's entities, domains and relations, not in layers, IDs, edge records or scores, and they decide from what a screen shows them.
- **AI agents:** any agent that speaks MCP reads and writes the same graph as the user. They are first-class consumers of the model.
- **Stakeholders** see the company through viewpoints the user builds to answer their questions. They have no accounts.

## Jobs to be done

1. **Understand.** Agents answer questions grounded in the graph and notes, citing node IDs. This is the everyday job.
2. **Remember.** Agents and the user record free-form knowledge as working memory and promote it into the typed model once it proves itself.
3. **Connect.** Link every entity to its sources in the company's platforms.
4. **Model.** Describe the company's own domains, types, relations and expectations; agents propose, the user approves.
5. **Ingest.** Fit unsorted material into the model with assisted review: the existing pile first, then whatever keeps arriving.
6. **Keep quality visible.** Show validity, completeness, orphans, staleness and the review backlog, per domain.
7. **Move.** A job change is a repeatable operation: new workspace, connect, model, ingest, work.
8. **Browse and ask.** See the company's domains as dashboards and build viewpoints that answer a stakeholder question.

## Strategy

- **Portable engine, swappable workspace.** The engine holds mechanisms and methods and never contains a company fact, name or type. The workspace holds one company's model, graph, notes, connections and settings.
- **Map, don't replace.** CAI links to the platforms where detail lives. v1 makes no external writes.
- **The company's own terms.** Each company models itself. The engine supplies the method, not a model, and does not name an external framework.
- **Own the memory model.** CAI needs a typed core per workspace and a graph the user can restore, so it borrows ideas from agent-memory systems instead of building on one.
- **Question first.** Work starts from a stakeholder question; model and ingest just what answers it, and show what is still missing.
- **Local first.** No accounts, no cloud service, no sync. Network traffic goes only to the company's own systems and, if the user chooses, a hosted model provider.

## Principles

1. **The engine owns mechanism, the workspace owns the model.** The engine knows only entity, note and source nodes, a few engine relations, common columns, the state mechanism and two neutral vocabularies, one for relations and one for element kinds. Domains, types, relations, ID prefixes, templates, folders and expectations are workspace data.
2. **Domains organize the model.** Every type belongs to exactly one domain; every domain has one folder tree and at most one hierarchy. Anything that crosses domains is a relation in the graph, never a folder nesting or a copy.
3. **The graph is authoritative; notes hold the detail.** The graph never stores note bodies. Folders are a filing convenience; no automation depends on their shape.
4. **Entities have notes and sources.** Every note links to an entity or waits in the review queue. Nothing is silently dropped.
5. **Core is typed; working is free-form.** Core never depends on working, and the baseline never depends on the target state. The working layer can be removed without touching the core.
6. **Confidence over gates.** Classifications and edges carry a confidence score. For a classification it says how sure the classifier is; for an edge or entity it says how strong and established the item is in the organization. Weak items are kept and filtered, not refused; ambiguous ones and every suggested change go to review as proposals.
7. **Rank, don't delete.** Priority rises with use and falls with age. Core items are retired, not deleted; facts are superseded, not overwritten. A rejected proposal is kept as rejected, and the version an accepted change replaces is kept as superseded.
8. **Graduated agent autonomy** per action class, configurable by the user. The user's own actions need no autonomy level.
9. **Show the change before writing it.** Anything that writes the model, the vault or settings can be seen as a diff first and undone after. Accepting a proposal keeps the version it replaced, so it can be restored; rejecting one keeps it as rejected.

## Scope of v1

**In:** the engine (caid) and its CLI, one model per company workspace, connectors for the vault, Confluence (links only), Jira (read-only) and an org chart import, the Studio as a VS Code extension, agent access through MCP, local embeddings (hosted optional), health checks and automations.

**Out:** accounts, roles and permissions; cloud hosting and sync; any write to an external platform; Confluence sync or publishing; automatic expiry of working memory; built-in starter models; owner or steward fields on nodes.

## What success looks like

- A new company workspace reaches its first useful search in under a day.
- An existing vault is fully resolved without manual pre-cleaning: every in-scope note is linked, in the review queue, or ignored by decision.
- No file waits in an inbox longer than 7 days.
- Default search returns zero working-layer items (tested).
- Deleting the live graph and restoring it from a backup, with the vault intact, restores every node, edge, review decision and working item.
- Retrieval quality on the benchmark (30 questions with known answer nodes) is at least the recorded keyword baseline.

## The documents

Each document owns one concern. Read this one always; read the others only when the task touches them. Everything is normative except 07.

| Doc | Owns |
| --- | --- |
| 01 Product | What the product does: capabilities, workflows, business rules, agent behavior |
| 02 UX & Design | The Studio: navigation, views, interaction patterns |
| 03 Domain & Data | The model files, node and edge structure, layers, state, lifecycle, terminology |
| 04 Architecture | Components, technology, engine and workspace boundary, key mechanisms and decisions |
| 05 Interfaces | HTTP API, MCP tools, CLI, connectors, providers, agent adapters |
| 06 Deployment | Processes, storage locations, configuration, backup, operational security |
| 07 Roadmap | Phases, current status, open questions, decision log |
