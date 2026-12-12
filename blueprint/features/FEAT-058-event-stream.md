---
id: FEAT-058
title: Event stream for live Studio views
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-12
docs: [02, 05, 06]
source: Codebase optimization review, Dec 2026 (C2-3, thread 7); 05 and 02 ("live updates through server-sent events come later"); 07 · G5
---

# FEAT-058 · Event stream for live Studio views

## Problem & outcome

The Studio learns about changes by asking. It probes caid every few seconds, scans for a foreign caid when the probe fails, and each view refetches after its own writes. A change that an agent makes through cai-mcp, an ingest run or a health snapshot does not reach an open view until the user reloads it. Each new live view adds its own polling and refetch logic.

caid tells its clients when something changed. The Studio keeps one subscription and each open view refreshes the data it shows, whoever made the change.

## Scope

**In:**

- `GET /events` on the caid port: server-sent events, loopback only, with the session token like every other call.
- One event per committed change, with a kind that tells a view whether it cares: graph, review queue, working memory, ingest run or batch, health snapshot, model or workspace settings, viewpoints, and caid stopping.
- Each graph event carries the graph version after the write, so a client can tell whether it is behind.
- Events for every writer that goes through caid: the Studio, agents through cai-mcp, the CLI when it calls caid, ingest and automations.
- One subscription in the Studio extension host, shared by all views. Views get the events from the host; the token stays in the host.
- Reconnect: after a dropped stream or a caid restart, the host subscribes again and tells the views to refetch.
- The status bar uses the stream to know caid is reachable. Timed probing stays only while there is no stream.

**Out:**

- Event payloads that carry graph data or note text. An event says what changed, not the new content; the view reads it through the existing operations.
- An MCP tool or agent subscription (agents ask when they need to know).
- Replay of missed events. A client that reconnects refetches instead.
- Writes from a one-shot CLI run while caid is stopped. caid catches up on start, and clients refetch when they reconnect.
- A broker, a WebSocket, or any listener off the caid port.
- Building the views that use the stream. Each live view adopts it in its own task.

## Acceptance criteria

- AC-058.1: Given a running caid, when a client opens `GET /events` without a valid session token, then caid refuses it with the same error as any other call.
- AC-058.2: Given a connection that is not from loopback, when it asks for `GET /events`, then caid refuses it.
- AC-058.3: Given an open stream, when an agent creates an edge through cai-mcp, then the stream delivers a graph event with the new graph version.
- AC-058.4: Given an open stream, when a write fails or rolls back, then no event is sent for it.
- AC-058.5: Given an open stream, when a review item is added or decided, then the stream delivers a review queue event.
- AC-058.6: Given an open stream, when an ingest run starts, finishes or is reverted, then the stream delivers an ingest event.
- AC-058.7: Given an open stream, when a new health snapshot is written, then the stream delivers a health event.
- AC-058.8: Given any event, when it is read, then it holds no note body and no node or edge properties beyond identifiers.
- AC-058.9: Given two open Studio views, when one event arrives, then the extension host holds one connection to caid and both views receive the event.
- AC-058.10: Given an open review queue view, when an agent's write adds a review item, then the view shows the item without a reload.
- AC-058.11: Given an open stream, when caid stops, then the status bar says caid is unreachable within a few seconds.
- AC-058.12: Given a stream that dropped, when caid is reachable again, then the host subscribes again and the open views refetch their data.
- AC-058.13: Given an open stream and no changes, when the Studio is idle, then the extension host makes no timed status calls to caid.
- AC-058.14: Given a webview, when it runs, then it has no session token and opens no connection to caid itself.

## Open questions

Each default applies until the product owner decides.

- **Phase.** 07 · G5 lists the event stream with no phase. Default: Phase 3, before more views go live, since the review queue, ingest and health views need it.
- **Event granularity.** One graph event per transaction, or per node and edge? Default: per transaction, with the graph version and the affected domains, so a view can skip changes outside its scope.
- **Missed events.** Should caid support `Last-Event-ID` and keep a short buffer? Default: no; a reconnect refetches, which is simpler and always correct.
- **Foreign caid scan.** With the stream in place, does the Studio still scan for another running caid (Q14)? Default: only when no stream connects and Q14 is answered yes.
- **Notifications.** Should the Notifications list (FEAT-039) subscribe once it has a store? Default: yes, with its own event kind when `GET /notifications` exists.
- **Blueprint text.** 05 and 02 say live updates "come later", and 06 says the Studio polls caid's status. Once this is approved and built, those lines change to describe the stream.
