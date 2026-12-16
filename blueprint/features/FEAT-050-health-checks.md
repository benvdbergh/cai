---
id: FEAT-050
title: Engine health checks
status: proposed
owner: Ben (product owner)
last_reviewed: 2026-12-09
docs: [00, 01, 05, 06]
source: Feature review, gap 1 (health checks have no engine code; `health.thresholds` is never read)
---

# FEAT-050 · Engine health checks

## Problem & outcome

00 lists health checks in v1 and counts on them for its success metrics (inbox age, resolved notes). 01 describes the checks, and the Phase 3 exit gate needs "no failed health check". No engine code ran a check, and `health.thresholds` in `workspace.yaml` was never read.

The user, an agent or the scheduler can now run the 21 built-in checks of 01 and get, for each check, a score from 0 to 100, a band (ok, warn, fail) and the offending nodes, plus a weighted overall score, scores by domain and by type, and a 30-day trend.

## Scope

**In:**

- The 21 checks 01 lists, one file each in `checks/`, run by caid.
- `health.thresholds` (workspace-wide and per check warn and fail scores, plus the day limits for staleness, inbox age and sync age) and `health.weights`.
- A cut to one domain.
- `GET /health`, the `get_health` MCP tool and `cai health` (through caid or one-shot).
- A dated snapshot per day in `.state/health/` for the trend.

**Out:**

- Workspace check additions in a workspace's `checks/` folder (04 allows them; their format is not decided).
- Network calls to test a web source link: only its form is checked (00 · Local first).
- Wiring the Studio Health overview (FEAT-042) to `GET /health`; that is the Studio routes task.
- Events on a new snapshot (`GET /events` does not exist).
- An Engine hygiene check (D47).

## Acceptance criteria

- AC-050.1: Given any workspace, when the checks run, then the 21 checks of 01 are listed and no Engine hygiene check; on an empty graph every check with something to measure scores 100.
- AC-050.2: Given a graph with problems, when the checks run, then each check returns a score from 0 to 100, its band, the number of offending subjects out of the measured ones, and each problem with the node or viewpoint to open.
- AC-050.3: Given `health.thresholds` and `health.weights`, when the checks run, then the bands follow the thresholds (per check before workspace-wide) and the overall score is the weighted mean; an invalid setting or an unknown check id is refused.
- AC-050.4: Given a domain, when the report is cut to it, then only that domain's subjects are measured; an unknown domain is refused.
- AC-050.5: Given runs on several days, when the report is read, then the trend lists one score per day for the last 30 days with a snapshot.
- AC-050.6: Given a check that cannot run, when the checks run, then that check fails with the reason and the others still run.
- AC-050.7: Given caid, when `GET /health` is called, then it answers the report, and agents can call it as `get_health` at any autonomy level.

## Decisions taken in the build

- A score is the share of measured subjects without a problem, rounded down, so any problem shows below 100. A check with nothing to measure scores 100.
- Default bands are ok from 90 and warn from 70. Some checks have stricter or looser defaults: Projection in sync fails on any mismatch, Inbox age warns on any late file and fails below 90 (00: no file waits longer than 7 days); Staleness, Expectations, Question readiness, Hierarchy drift, Low-confidence edges and Promotion backlog are looser.
- Expectations are read from `model/expectations.yaml` in the shape model proposals already write (`id`, `for`, `path`, `to`, `min`). Question readiness reads a saved viewpoint's `question` and `expectations`.

## Open questions

- The saved viewpoint format is not settled (FEAT-037). Viewpoint validity reads the keys `types`, `relations`, `domain`, `nodes`, `root` and `expectations`.
- Should caid also take the day's snapshot on a schedule, so the trend has a point on days nobody looks? Today a snapshot is written whenever the whole-workspace report runs.
- Source link integrity cannot tell a web page that was removed from one that still exists without a network call.

> **Changed by FEAT-070 (D60).** Expectations count every current, accepted edge by default; an expectation can set `min_confidence` next to `min` (line 51). The low-confidence check uses `minimum_confidence.health` and counts unrated edges.
