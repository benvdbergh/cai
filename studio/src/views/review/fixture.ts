import type { ReviewBatch } from "./queue.ts";

export type ReviewKind =
  | "edge"
  | "node"
  | "unlinked_note"
  | "unclassified"
  | "ambiguous"
  | "promotion"
  | "merge"
  | "model_proposal"
  | "realization";

export interface ReviewItem {
  id: string;
  kind: ReviewKind;
  target_id: string;
  confidence: number | null;
  evidence: string[];
  cross_domain: boolean;
  title: string | null;
  path: string | null;
  /** An edge proposal can carry `retire: true` and, on a note link, `role` (FEAT-072). */
  proposal: Record<string, unknown> | null;
  /** FEAT-059 detail. Optional so an older caid still renders. */
  proposed_by?: string | null;
  recorded_at?: string | null;
  nodes?: ReviewNodeRef[];
  previous_confidence?: number | null;
  replaces?: { id: string; type: string; from: string; to: string } | null;
  follows?: { id: string; relation: string; direction: "out" | "in"; other: string }[];
  /** FEAT-060: the current item an edge or node proposal changes, with a note link's `role`. Null for a new item. */
  original?: Record<string, unknown> | null;
  /** FEAT-069: the review batch that holds the item, or null for a single change. Optional so an older caid still renders. */
  batch?: string | null;
}

/** A node a review item names (FEAT-059). */
export interface ReviewNodeRef {
  id: string;
  kind: string;
  layer: string;
  type: string;
  domain: string | null;
  state: string | null;
  title: string;
  /** A source's kind (FEAT-071). */
  source_kind?: string;
}

export const FIXTURE_DOMAINS = ["markets", "organization", "portfolio", "processes", "systems"];

export const FIXTURE_TYPE_DOMAINS: Record<string, string> = { ProcessStep: "processes", Application: "systems", Partner: "markets", Customer: "markets" };

/** Catalog relations for the Edit form in samples (FEAT-061). */
export const FIXTURE_RELATIONS: { type: string; from: string[]; to: string[] }[] = [
  { type: "DEPENDS_ON", from: ["Application", "Platform"], to: ["Application", "Platform"] },
  { type: "HOSTED_ON", from: ["Application"], to: ["Platform"] },
  { type: "OWNED_BY", from: ["Application", "Platform"], to: ["Team"] },
  { type: "SUPPORTS", from: ["Application"], to: ["ProcessStep"] },
];

const ref = (id: string, type: string, domain: string | null, title: string, extra: Partial<ReviewNodeRef> = {}): ReviewNodeRef => ({
  id,
  kind: "entity",
  layer: "core",
  type,
  domain,
  state: "baseline",
  title,
  ...extra,
});

export const FIXTURE_ITEMS: ReviewItem[] = [
  {
    id: "edge:EDG-a1b2c3d4-e5f6",
    kind: "edge",
    target_id: "EDG-a1b2c3d4-e5f6",
    confidence: 0.58,
    evidence: ["vault/systems/payments-gateway.md: The gateway calls the ledger."],
    cross_domain: false,
    title: "XYZ-a1b2c3d4-e5f6 DEPENDS_ON SRV-b2c3d4e5-f6a7",
    path: null,
    proposal: {
      type: "DEPENDS_ON",
      from: "XYZ-a1b2c3d4-e5f6",
      to: "SRV-b2c3d4e5-f6a7",
      domain: "systems",
    },
    proposed_by: "agent: vault scan",
    recorded_at: "2026-12-12T09:30:00Z",
    nodes: [ref("XYZ-a1b2c3d4-e5f6", "Application", "systems", "Payments Gateway"), ref("SRV-b2c3d4e5-f6a7", "Platform", "systems", "Ledger Service")],
    previous_confidence: null,
    replaces: null,
    follows: [],
  },
  {
    id: "edge:EDG-9b5380e1-a4c2",
    kind: "edge",
    target_id: "EDG-9b5380e1-a4c2",
    confidence: 0.58,
    evidence: [
      "orgchart/core-payments: Maintains ledger-service. New since the last sync.",
      "confluence/PAY/ledger-overview: Names Payments Platform as the owner.",
    ],
    cross_domain: true,
    title: "SRV-b2c3d4e5-f6a7 OWNED_BY TEA-2d3e4f5a-6b7c",
    path: null,
    proposal: { type: "OWNED_BY", from: "SRV-b2c3d4e5-f6a7", to: "TEA-2d3e4f5a-6b7c" },
    proposed_by: "connector: org chart",
    recorded_at: "2026-12-14T08:00:00Z",
    nodes: [ref("SRV-b2c3d4e5-f6a7", "Platform", "systems", "Ledger Service"), ref("TEA-2d3e4f5a-6b7c", "Team", "organization", "Core Payments")],
    previous_confidence: 0.45,
    replaces: null,
    follows: [],
  },
  {
    id: "edge:EDG-c3d4e5f6-a7b8",
    kind: "edge",
    target_id: "EDG-c3d4e5f6-a7b8",
    confidence: 0.66,
    evidence: ["vault/systems/billing-engine.md: The host is the new cluster."],
    cross_domain: false,
    title: "Billing engine HOSTED_ON APP-c3d4e5f6-a7b8",
    path: null,
    proposal: {
      type: "HOSTED_ON",
      from: "APP-d4e5f6a7-b8c9",
      to: "APP-c3d4e5f6-a7b8",
      supersedes: "EDG-d4e5f6a7-b8c9",
      domain: "systems",
    },
    proposed_by: "agent: vault scan",
    recorded_at: "2026-12-14T11:00:00Z",
    nodes: [
      ref("APP-d4e5f6a7-b8c9", "Application", "systems", "Billing engine"),
      ref("APP-c3d4e5f6-a7b8", "Platform", "systems", "Kubernetes Prod-EU"),
      ref("APP-0a1b2c3d-4e5f", "Platform", "systems", "VM Cluster A"),
    ],
    previous_confidence: null,
    replaces: { id: "EDG-d4e5f6a7-b8c9", type: "HOSTED_ON", from: "APP-d4e5f6a7-b8c9", to: "APP-0a1b2c3d-4e5f" },
    follows: [],
  },
  {
    id: "note:NOTE-e5f6a7b8-c9d0",
    kind: "unlinked_note",
    target_id: "NOTE-e5f6a7b8-c9d0",
    confidence: null,
    evidence: ["inbox/loose-note.md: The note names no entity."],
    cross_domain: false,
    title: "Loose note",
    path: "inbox/loose-note.md",
    proposal: { domain: "systems" },
  },
  {
    id: "unclassified:NOTE-f6a7b8c9-d0e1",
    kind: "unclassified",
    target_id: "NOTE-f6a7b8c9-d0e1",
    confidence: 0.35,
    evidence: ["inbox/q1-roadmap-ideas.md: The note has no domain above the floor."],
    cross_domain: false,
    title: "Roadmap ideas",
    path: "inbox/q1-roadmap-ideas.md",
    proposal: { domain: "strategy" },
  },
  {
    id: "ambiguous:NOTE-a7b8c9d0-e1f2",
    kind: "ambiguous",
    target_id: "NOTE-a7b8c9d0-e1f2",
    confidence: 0.62,
    evidence: ["inbox/chargeback.md: The text fits a process and a capability."],
    cross_domain: false,
    title: "Chargeback workflow",
    path: "inbox/chargeback.md",
    proposal: {
      domain: "processes",
      type: "Process",
      confidence: 0.62,
      candidates: [
        { domain: "processes", confidence: 0.62 },
        { domain: "portfolio", confidence: 0.38 },
      ],
    },
  },
  {
    id: "promotion:MEM-b8c9d0e1-f2a3",
    kind: "promotion",
    target_id: "MEM-b8c9d0e1-f2a3",
    confidence: 0.71,
    evidence: ["vault/processes/settlement-run.md: Settlement runs at 02:00."],
    cross_domain: false,
    title: "Settlement runs nightly",
    path: null,
    proposal: { type: "ProcessStep", confidence: 0.71, domain: "processes", by: "session recorder" },
  },
  {
    id: "merge:MEM-c9d0e1f2-a3b4",
    kind: "merge",
    target_id: "MEM-c9d0e1f2-a3b4",
    confidence: 0.93,
    evidence: ["APP-d0e1f2a3-b4c5: Customer portal already exists."],
    cross_domain: false,
    title: "Client portal",
    path: null,
    proposal: { into: "APP-d0e1f2a3-b4c5", similarity: 0.93, domain: "systems", by: "resolver" },
    nodes: [
      ref("MEM-c9d0e1f2-a3b4", "fact", null, "Client portal", { layer: "working", state: null }),
      ref("APP-d0e1f2a3-b4c5", "Application", "systems", "Customer Portal"),
      ref("SRV-b2c3d4e5-f6a7", "Platform", "systems", "Ledger Service"),
    ],
    follows: [{ id: "EDG-e1f2a3b4-c5d6", relation: "uses", direction: "out", other: "SRV-b2c3d4e5-f6a7" }],
  },
  {
    id: "model:MEM-e1f2a3b4-c5d6",
    kind: "model_proposal",
    target_id: "MEM-e1f2a3b4-c5d6",
    confidence: 0.72,
    evidence: ["vault/markets/acquirer-onboarding.md: Four notes fit no type."],
    cross_domain: false,
    title: "New type Partner",
    path: null,
    proposal: {
      id: "proposal-partner",
      domain: "markets",
      by: "classifier",
      types: [{ action: "add", name: "Partner", prefix: "PTN", domain: "markets", label: "Partner" }],
      relations: [{ action: "add", type: "WORKS_WITH", from: ["Customer"], to: ["Partner"], vocabulary: "association" }],
      version: 15,
    },
  },
  {
    id: "realization:APP-f2a3b4c5-d6e7",
    kind: "realization",
    target_id: "APP-f2a3b4c5-d6e7",
    confidence: 0.9,
    evidence: ["APP-f2a3b4c5-d6e7: The target element is live."],
    cross_domain: false,
    title: "Fraud scoring APP-f2a3b4c5-d6e7 is live",
    path: null,
    proposal: { domain: "systems", type: "Application", by: "connector" },
    nodes: [ref("APP-f2a3b4c5-d6e7", "Application", "systems", "Fraud scoring", { state: "target" })],
  },
];

/** One sample batch: the edges a meeting note proposed (FEAT-069). */
export const FIXTURE_BATCHES: ReviewBatch[] = [
  {
    id: "RUN-0f1e2d3c-4b5a",
    run_id: "RUN-0f1e2d3c-4b5a",
    part: 1,
    parts: 1,
    title: "Payments platform sync, 14 Dec",
    source_kind: "note",
    source: "systems/meetings/2026-12-14 payments-platform-sync.md",
    created_by: "user",
    created_at: "2026-12-14T08:00:00Z",
    items: ["edge:EDG-a1b2c3d4-e5f6", "edge:EDG-9b5380e1-a4c2"],
  },
];
for (const item of FIXTURE_ITEMS) item.batch = FIXTURE_BATCHES.find((b) => b.items.includes(item.id))?.id ?? null;
