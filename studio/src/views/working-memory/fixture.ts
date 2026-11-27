/** Example workspace rows for the Working memory screen when caid is down. */

export interface WorkingItem {
  id: string;
  title: string;
  label: string;
  priority: number | null;
  useCount: number;
  lastSeen: string;
  evidence: string[];
  proposed: boolean;
}

export interface WorkingEdge {
  id: string;
  fromId: string;
  fromTitle: string;
  relation: string;
  toId: string;
  toTitle: string;
  evidence: string;
}

export interface RankedItem extends WorkingItem {
  rank: number;
}

export const FIXTURE_ITEMS: readonly WorkingItem[] = [
  {
    id: "MEM-a15f0c01-e5f6",
    title: "Settlement batch fails when FX rates are stale",
    label: "fact",
    priority: 0.92,
    useCount: 9,
    lastSeen: "2026-11-23",
    evidence: ["vault/processes/settlement-run.md", "session/2026-11-09", "confluence/OPS/runbook-settlement"],
    proposed: false,
  },
  {
    id: "MEM-b14a0200-e5f6",
    title: "Settlement runs nightly at 02:00",
    label: "fact",
    priority: 0.88,
    useCount: 7,
    lastSeen: "2026-11-25",
    evidence: ["session/2026-11-09", "confluence/OPS/runbook-settlement", "vault/processes/settlement-run.md"],
    proposed: false,
  },
  {
    id: "MEM-c1390002-e5f6",
    title: "Ledger team prefers gRPC for new internal APIs",
    label: "preference",
    priority: 0.74,
    useCount: 5,
    lastSeen: "2026-11-19",
    evidence: ["vault/meetings/ledger-team.md", "session/2026-11-12"],
    proposed: false,
  },
  {
    id: "MEM-d1330001-e5f6",
    title: "Vendor contract renewal for the card acquirer in Q2",
    label: "fact",
    priority: 0.61,
    useCount: 3,
    lastSeen: "2026-11-04",
    evidence: ["session/2026-11-12"],
    proposed: false,
  },
  {
    id: "MEM-e1270003-e5f6",
    title: "Idea: merge the Notifications service and the Alerts service",
    label: "idea",
    priority: 0.43,
    useCount: 2,
    lastSeen: "2026-10-21",
    evidence: ["session/2026-10-21"],
    proposed: false,
  },
  {
    id: "MEM-f1180004-e5f6",
    title: "Who owns the payments pager rotation?",
    label: "question",
    priority: 0.31,
    useCount: 1,
    lastSeen: "2026-09-23",
    evidence: [],
    proposed: false,
  },
  {
    id: "MEM-010200aa-e5f6",
    title: "Old Jenkins pipeline naming scheme",
    label: "preference",
    priority: 0.14,
    useCount: 0,
    lastSeen: "2026-06-25",
    evidence: [],
    proposed: false,
  },
];

export const FIXTURE_EDGES: readonly WorkingEdge[] = [
  {
    id: "EDG-aa11bb22-c3d4",
    fromId: "MEM-d1330001-e5f6",
    fromTitle: "Vendor contract renewal for the card acquirer in Q2",
    relation: "renews in",
    toId: "APP-a1b2c3d4-e5f6",
    toTitle: "Card acquirer",
    evidence: "session/2026-11-12",
  },
  {
    id: "EDG-bb22cc33-d4e5",
    fromId: "MEM-a15f0c01-e5f6",
    fromTitle: "Settlement batch fails when FX rates are stale",
    relation: "fails when",
    toId: "APP-c3d4e5f6-a7b8",
    toTitle: "FX rate feed",
    evidence: "vault/processes/settlement-run.md",
  },
  {
    id: "EDG-cc33dd44-e5f6",
    fromId: "MEM-c1390002-e5f6",
    fromTitle: "Ledger team prefers gRPC for new internal APIs",
    relation: "prefers",
    toId: "APP-b2c3d4e5-f6a7",
    toTitle: "Ledger service",
    evidence: "vault/meetings/ledger-team.md",
  },
];

export const UNUSED_PREFERENCE = "Old Jenkins pipeline naming scheme";

export function fixtureItems(): WorkingItem[] {
  return FIXTURE_ITEMS.map((item) => ({ ...item, evidence: [...item.evidence] }));
}

export function fixtureEdges(): WorkingEdge[] {
  return FIXTURE_EDGES.map((edge) => ({ ...edge }));
}

/** Highest priority is rank 1. A missing priority sorts last. */
export function rankItems(items: readonly WorkingItem[]): RankedItem[] {
  const sorted = [...items].sort((a, b) => {
    const ap = a.priority ?? -1;
    const bp = b.priority ?? -1;
    if (bp !== ap) return bp - ap;
    if (b.useCount !== a.useCount) return b.useCount - a.useCount;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
  return sorted.map((item, index) => ({ ...item, rank: index + 1 }));
}

export function localId(prefix: "MEM" | "EDG", seq: number): string {
  return `${prefix}-${seq.toString(16).padStart(8, "0")}-f100`;
}
