// Fixture report for the Front matter view. These notes are an example. The engine ships no starter model.

export type Band = "ok" | "warn" | "fail";

export interface TypeValidity {
  type: string;
  prefix: string;
  notes: number;
  valid: number;
}

export interface DiffLine {
  sign: "+" | "-";
  text: string;
}

/** Front matter fields the view may show. There is no domain field. */
export interface FixtureNote {
  title: string;
  note_kind: string;
  status: string;
  summary: string;
  entity_id: string;
  related_entity_ids: string[];
  source_refs: string[];
}

export interface FrontMatterProblem {
  id: string;
  level: "error" | "warning";
  path: string;
  field: string;
  rule: string;
  fixLabel?: "Add missing field" | "Fix prefix";
  diff?: DiffLine[];
  note: FixtureNote;
}

export interface FrontMatterReport {
  tier0Count: number;
  hubCount: number;
  /** Hub paths are not errors. The view does not list them as problems. */
  hubPaths: string[];
  enforcedFolders: string[];
  types: TypeValidity[];
  problems: FrontMatterProblem[];
}

/** Front matter validity bands (01 · Health checks). A share of 95 percent is ok. A share of 85 percent is warn. */
export function bandOf(valid: number, total: number): Band {
  if (total <= 0) return "ok";
  const share = valid / total;
  if (share < 0.85) return "fail";
  if (share < 0.95) return "warn";
  return "ok";
}

export function percentLabel(valid: number, total: number): string {
  if (total <= 0) return "0%";
  return `${Math.round((valid / total) * 100)}%`;
}

const cardAcquirer: FixtureNote = {
  title: "Card acquirer",
  note_kind: "application",
  status: "active",
  summary: "Card acquirer for checkout payments",
  entity_id: "XYZ-a1b2c3d4-e5f6",
  related_entity_ids: ["ABC-b2c3d4e5-f6a7"],
  source_refs: ["https://example.test/notes/card-acquirer"],
};

const billingEngine: FixtureNote = {
  title: "Billing engine",
  note_kind: "application",
  status: "active",
  summary: "Ledger for card and bank-transfer payments",
  entity_id: "BIL-0233a1b2-e5f6",
  related_entity_ids: [],
  source_refs: [],
};

const refundHandling: FixtureNote = {
  title: "Refund handling",
  note_kind: "capability",
  status: "active",
  summary: "",
  entity_id: "CA-abcdef01-2345",
  related_entity_ids: [],
  source_refs: [],
};

const epicNote: FixtureNote = {
  title: "Epic 0391",
  note_kind: "epic",
  status: "active",
  summary: "Planned checkout epic",
  entity_id: "EP-c3d4e5f6-a7b8",
  related_entity_ids: [],
  source_refs: [],
};

const settlement: FixtureNote = {
  title: "Settlement run",
  note_kind: "process",
  status: "active",
  summary: "Nightly settlement run",
  entity_id: "PC-d4e5f6a7-b8c9",
  related_entity_ids: [],
  source_refs: [],
};

const ledgerEntry: FixtureNote = {
  title: "Ledger entry",
  note_kind: "note",
  status: "active",
  summary: "One ledger posting",
  entity_id: "AP-11111111-2222",
  related_entity_ids: [],
  source_refs: [],
};

export const fixtureReport: FrontMatterReport = {
  tier0Count: 12,
  hubCount: 1,
  hubPaths: ["vault/systems/_systems.md"],
  enforcedFolders: ["systems"],
  types: [
    { type: "Record", prefix: "XYZ", notes: 20, valid: 19 },
    { type: "Capability", prefix: "CA", notes: 20, valid: 19 },
    { type: "Epic", prefix: "EP", notes: 8, valid: 7 },
    { type: "Process", prefix: "PC", notes: 2, valid: 1 },
  ],
  problems: [
    {
      id: "prefix",
      level: "error",
      path: "vault/systems/billing-engine.md",
      field: "entity_id",
      rule: "prefix must match the type: BIL-0233a1b2-e5f6 is not a Record id (XYZ)",
      fixLabel: "Fix prefix",
      diff: [
        { sign: "-", text: "entity_id: BIL-0233a1b2-e5f6" },
        { sign: "+", text: "entity_id: XYZ-f6e5d4c3-b2a1" },
        { sign: "+", text: "aliases: [BIL-0233a1b2-e5f6]" },
      ],
      note: billingEngine,
    },
    {
      id: "summary",
      level: "error",
      path: "vault/portfolio/refund-handling.md",
      field: "summary",
      rule: "required field missing",
      fixLabel: "Add missing field",
      diff: [{ sign: "+", text: "summary: Refunds for card and bank-transfer payments" }],
      note: refundHandling,
    },
    {
      id: "duplicate",
      level: "error",
      path: "vault/strategy/epic-0391.md",
      field: "entity_id",
      rule: "duplicate id: EP-c3d4e5f6-a7b8 is also declared by vault/strategy/epic-0391-copy.md",
      note: epicNote,
    },
    {
      id: "dangling",
      level: "error",
      path: "vault/processes/settlement-run.md",
      field: "entity_id",
      rule: "dangling entity_id: the id names no entity",
      note: settlement,
    },
    {
      id: "legacy",
      level: "warning",
      path: "vault/data/ledger-entry.md",
      field: "graph_table",
      rule: "legacy key: the next ingest apply reads it once and removes it",
      note: ledgerEntry,
    },
    {
      id: "unknown",
      level: "warning",
      path: "vault/markets/card-acquirer.md",
      field: "owner",
      rule: "unknown key: ownership is a graph relation, not a front matter field",
      note: cardAcquirer,
    },
  ],
};

export const emptyReport: FrontMatterReport = {
  tier0Count: 0,
  hubCount: 0,
  hubPaths: [],
  enforcedFolders: [],
  types: [],
  problems: [],
};

export const clearReport: FrontMatterReport = {
  tier0Count: 2,
  hubCount: 0,
  hubPaths: [],
  enforcedFolders: [],
  types: [{ type: "Record", prefix: "XYZ", notes: 4, valid: 4 }],
  problems: [],
};

export function loadFixture(): Promise<FrontMatterReport> {
  return Promise.resolve(fixtureReport);
}
