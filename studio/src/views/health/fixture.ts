import type { HealthSnapshot } from "./types.ts";

// This fixture is an example.
// It is not a live health snapshot.
// It does not meet the Phase 3 exit gate.

const node = (id: string) => ({ kind: "node" as const, id });
const viewpoint = (id: string) => ({ kind: "viewpoint" as const, id });

export const healthFixture: HealthSnapshot = {
  lastCheck: "4 minutes ago",
  coreNodes: 576,
  confirmedEdges: 1204,
  workingItems: 41,
  byType: [
    { label: "Goal", score: 92, band: "ok" },
    { label: "Theme", score: 85, band: "ok" },
    { label: "Epic", score: 78, band: "warn" },
    { label: "Capability", score: 74, band: "warn" },
    { label: "Process", score: 70, band: "warn" },
    { label: "Team", score: 90, band: "ok" },
    { label: "BusinessObject", score: 68, band: "fail" },
    { label: "Application", score: 84, band: "ok" },
  ],
  byDomain: [
    { label: "Strategy and governance", score: 88, band: "ok" },
    { label: "Customers and markets", score: 81, band: "ok" },
    { label: "Portfolio", score: 79, band: "warn" },
    { label: "Processes", score: 72, band: "warn" },
    { label: "Organization", score: 90, band: "ok" },
    { label: "Data and information", score: 66, band: "fail" },
    { label: "Systems and applications", score: 84, band: "ok" },
  ],
  trend: [
    78, 79, 79, 80, 80, 81, 81, 80, 79, 79, 80, 81, 82, 82, 81, 81, 82, 83, 83, 82, 82, 83, 83, 84, 84,
    83, 84, 84, 82, 85,
  ],
  checks: [
    {
      id: "note-coverage",
      title: "Note coverage",
      detail: "Share of in-scope notes linked to an entity.",
      score: 88,
      band: "warn",
      count: 2,
      problems: [
        {
          text: "NOTE-c1d2e3f4-a5b1 is not linked, not queued, and not ignored.",
          target: node("NOTE-c1d2e3f4-a5b1"),
        },
        {
          text: "NOTE-c1d2e3f4-a5b2 is not linked, not queued, and not ignored.",
          target: node("NOTE-c1d2e3f4-a5b2"),
        },
      ],
    },
    {
      id: "front-matter-validity",
      title: "Front matter validity",
      detail: "Share of Tier 1 notes that pass validation.",
      score: 93,
      band: "warn",
      count: 2,
      problems: [
        {
          text: "NOTE-d1e2f3a4-b5c1 fails Tier 1 validation.",
          target: node("NOTE-d1e2f3a4-b5c1"),
        },
        {
          text: "NOTE-d1e2f3a4-b5c2 fails Tier 1 validation.",
          target: node("NOTE-d1e2f3a4-b5c2"),
        },
      ],
    },
    {
      id: "expectations",
      title: "Expectations",
      detail: "Share of nodes that satisfy one expectation.",
      score: 74,
      band: "ok",
      count: 0,
      problems: [],
    },
    {
      id: "question-readiness",
      title: "Question readiness",
      detail: "Share of in-scope nodes that satisfy the covering expectations.",
      score: 62,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "capability-heatmap is below the warn line.",
          target: viewpoint("capability-heatmap"),
        },
      ],
    },
    {
      id: "viewpoint-validity",
      title: "Viewpoint validity",
      detail: "Saved viewpoints that name a missing part.",
      score: 80,
      band: "warn",
      count: 2,
      problems: [
        {
          text: "orphan-processes names a missing domain.",
          target: viewpoint("orphan-processes"),
        },
        {
          text: "applications-without-capability names a missing measure.",
          target: viewpoint("applications-without-capability"),
        },
      ],
    },
    {
      id: "domain-placement",
      title: "Domain placement",
      detail: "Share of notes placed in the matching domain.",
      score: 91,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "NOTE-e1f2a3b4-c5d1 sits under the wrong domain root.",
          target: node("NOTE-e1f2a3b4-c5d1"),
        },
      ],
    },
    {
      id: "hierarchy-drift",
      title: "Hierarchy drift",
      detail: "Folders whose nesting differs from the hierarchy.",
      score: 96,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "TM-e1f2a3b4-c5d2 has a folder that differs from the hierarchy.",
          target: node("TM-e1f2a3b4-c5d2"),
        },
      ],
    },
    {
      id: "orphan-nodes",
      title: "Orphan nodes",
      detail: "Core entity nodes with no edge to another entity.",
      score: 96,
      band: "ok",
      count: 0,
      problems: [],
    },
    {
      id: "dangling-references",
      title: "Dangling references",
      detail: "References that point at nothing.",
      score: 70,
      band: "fail",
      count: 4,
      problems: [
        {
          text: "AP-a1b2c3d4-e5f1 points at a missing entity.",
          target: node("AP-a1b2c3d4-e5f1"),
        },
        {
          text: "AP-a1b2c3d4-e5f2 has a connector key that points at nothing.",
          target: node("AP-a1b2c3d4-e5f2"),
        },
        {
          text: "NOTE-a1b2c3d4-e5f3 has a related entity that points at nothing.",
          target: node("NOTE-a1b2c3d4-e5f3"),
        },
        {
          text: "AP-a1b2c3d4-e5f4 has an entity id that points at nothing.",
          target: node("AP-a1b2c3d4-e5f4"),
        },
      ],
    },
    {
      id: "edges-missing-evidence",
      title: "Edges missing evidence",
      detail: "Core edges with an empty evidence list.",
      score: 62,
      band: "fail",
      count: 4,
      problems: [
        {
          text: "AP-b1c2d3e4-f5a1 has an edge with an empty evidence list.",
          target: node("AP-b1c2d3e4-f5a1"),
        },
        {
          text: "AP-b1c2d3e4-f5a2 has an edge with an empty evidence list.",
          target: node("AP-b1c2d3e4-f5a2"),
        },
        {
          text: "CA-b1c2d3e4-f5a3 has an edge with an empty evidence list.",
          target: node("CA-b1c2d3e4-f5a3"),
        },
        {
          text: "PC-b1c2d3e4-f5a4 has an edge with an empty evidence list.",
          target: node("PC-b1c2d3e4-f5a4"),
        },
      ],
    },
    {
      id: "unmapped-relations",
      title: "Unmapped relations",
      detail: "Catalog relations with no vocabulary term.",
      score: 90,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "AP-a2b3c4d5-e6f4 has a relation with no vocabulary term.",
          target: node("AP-a2b3c4d5-e6f4"),
        },
      ],
    },
    {
      id: "low-confidence-edges",
      title: "Low-confidence edges",
      detail: "Share of core edges below the trusted score.",
      score: 82,
      band: "ok",
      count: 0,
      problems: [],
    },
    {
      id: "cardinality-conflicts",
      title: "Cardinality conflicts",
      detail: "Nodes with two current edges where cardinality is one.",
      score: 88,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "AP-a2b3c4d5-e6f3 has two current edges of a one-cardinality relation.",
          target: node("AP-a2b3c4d5-e6f3"),
        },
      ],
    },
    {
      id: "staleness",
      title: "Staleness",
      detail: "Core notes not modified within the limit.",
      score: 88,
      band: "warn",
      count: 2,
      label: "not modified",
      problems: [
        {
          text: "NOTE-f1a2b3c4-d5e1 not modified since 2026-08-01.",
          target: node("NOTE-f1a2b3c4-d5e1"),
        },
        {
          text: "NOTE-f1a2b3c4-d5e2 not modified since 2026-07-12.",
          target: node("NOTE-f1a2b3c4-d5e2"),
        },
      ],
    },
    {
      id: "source-freshness",
      title: "Source freshness",
      detail: "Time since the last successful sync.",
      score: 70,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "SRC-f1a2b3c4-d5e3 last synced 2 days ago.",
          target: node("SRC-f1a2b3c4-d5e3"),
        },
      ],
    },
    {
      id: "source-link-integrity",
      title: "Source link integrity",
      detail: "Linked sources that disappeared.",
      score: 94,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "SRC-a2b3c4d5-e6f1 disappeared.",
          target: node("SRC-a2b3c4d5-e6f1"),
        },
      ],
    },
    {
      id: "duplicate-detection",
      title: "Duplicate detection",
      detail: "Core entity pairs with high similarity.",
      score: 94,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "AP-a2b3c4d5-e6f2 matches another node of the same type.",
          target: node("AP-a2b3c4d5-e6f2"),
        },
      ],
    },
    {
      id: "working-duplicates",
      title: "Working duplicates",
      detail: "Working nodes that match a core node.",
      score: 92,
      band: "ok",
      count: 0,
      problems: [],
    },
    {
      id: "promotion-backlog",
      title: "Promotion backlog",
      detail: "Candidates that wait in the review queue.",
      score: 85,
      band: "ok",
      count: 0,
      problems: [],
    },
    {
      id: "inbox-age",
      title: "Inbox age",
      detail: "Files in a watched folder with no decision.",
      score: 80,
      band: "warn",
      count: 1,
      problems: [
        {
          text: "NOTE-a2b3c4d5-e6f5 has no decision and is older than 7 days.",
          target: node("NOTE-a2b3c4d5-e6f5"),
        },
      ],
    },
    {
      id: "projection-in-sync",
      title: "Projection in sync",
      detail: "Generic rows that match the typed tables.",
      score: 100,
      band: "ok",
      count: 0,
      problems: [],
    },
  ],
};
