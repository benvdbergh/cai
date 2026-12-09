export type ReviewKind =
  | "edge"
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
  proposal: Record<string, unknown> | null;
}

export const FIXTURE_DOMAINS = ["markets", "organization", "portfolio", "processes", "systems"];

export const FIXTURE_ITEMS: ReviewItem[] = [
  {
    id: "edge:EDG-a1b2c3d4-e5f6",
    kind: "edge",
    target_id: "EDG-a1b2c3d4-e5f6",
    confidence: 0.58,
    evidence: ["vault/systems/payments-gateway.md: The gateway calls the ledger."],
    cross_domain: true,
    title: "XYZ-a1b2c3d4-e5f6 DEPENDS_ON SRV-b2c3d4e5-f6a7",
    path: null,
    proposal: {
      type: "DEPENDS_ON",
      from: "XYZ-a1b2c3d4-e5f6",
      to: "SRV-b2c3d4e5-f6a7",
      domain: "systems",
    },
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
    title: "Client portal matches APP-d0e1f2a3-b4c5",
    path: null,
    proposal: { into: "APP-d0e1f2a3-b4c5", similarity: 0.93, domain: "systems", by: "resolver" },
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
      relations: [{ action: "add", type: "WORKS_WITH", vocabulary: "association" }],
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
  },
];
